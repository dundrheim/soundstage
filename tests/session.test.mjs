import test from "node:test";
import assert from "node:assert/strict";

import { installFakeFoundry } from "./helpers/fake-foundry.mjs";
import { SessionCoordinator } from "../src/session/coordinator.mjs";
import { PermissionManager } from "../src/session/policy.mjs";

function makeDirector(calls = []) {
  const record = (name) => async (...args) => { calls.push([name, ...args]); return { success: true }; };
  return {
    ambienceManager: { setLayerGain: record("setLayerGain"), applyMix: record("applyMix") },
    musicManager: {
      play: record("play"), pause: record("pause"), stop: record("stop"),
      next: record("next"), previous: record("previous"), seek: record("seek"),
      loadPlaylist: record("loadPlaylist")
    },
    applySoundscape: async (id) => { calls.push(["applySoundscape", id]); return { success: true }; },
    setManualMusic: record("setManualMusic"),
    releaseMusicOverride: record("releaseMusicOverride"),
    stopAll: record("stopAll"),
    releaseSuspension: record("releaseSuspension")
  };
}

function makeTransport() {
  return {
    broadcasts: [],
    sent: [],
    handlers: {},
    on(type, handler) { this.handlers[type] = handler; },
    broadcastPortrait(portrait) { this.broadcasts.push(portrait); },
    async sendCommand(command) { this.sent.push(command); return { success: true, forwarded: true }; }
  };
}

function setup() {
  const { settingsStore } = installFakeFoundry();
  settingsStore.set("soundstage.permissionPolicy", { revision: 0, rules: {} });
  const calls = [];
  const transport = makeTransport();
  const worldStore = { getRevision: () => 0 };
  const policy = new PermissionManager(worldStore);
  const director = makeDirector(calls);
  const coordinator = new SessionCoordinator(transport, policy, worldStore, director);
  return { coordinator, transport, calls, settingsStore, director };
}

test("coordinator processes a GM command, updates state and broadcasts a portrait", async () => {
  const { coordinator, transport } = setup();
  await coordinator.initialize();

  const result = await coordinator.submitCommand({
    type: "setMixerState",
    gmMixerState: { master: 0.8, music: 0.4 }
  });

  assert.equal(result.success, true);
  const state = coordinator.getSessionState();
  assert.equal(state.gmMixerState.master, 0.8);
  assert.equal(state.gmMixerState.music, 0.4);
  assert.equal(state.gmMixerState.sfx, 1);
  assert.equal(transport.broadcasts.length, 1);
});

test("commands are checked against the author, not the coordinator", async () => {
  const { coordinator } = setup();
  await coordinator.initialize();

  const denied = await coordinator.submitCommand({ type: "stopAll", authorId: "player1" });
  assert.equal(denied.success, false);
  assert.equal(denied.error, "Permission denied");

  const allowed = await coordinator.submitCommand({ type: "stopAll", authorId: "gm1" });
  assert.equal(allowed.success, true);
});

test("duplicate commandId is deduplicated", async () => {
  const { coordinator, calls } = setup();
  await coordinator.initialize();

  const command = { type: "stopAll", commandId: "cmd-1" };
  const first = await coordinator.submitCommand(command);
  const second = await coordinator.submitCommand(command);

  assert.equal(first.success, true);
  assert.equal(second.deduplicated, true);
  assert.equal(calls.filter(([name]) => name === "stopAll").length, 1);
});

test("_applyCommand updates nested state safely for mixer, layer and transport commands", async () => {
  const { coordinator, calls } = setup();
  await coordinator.initialize();
  coordinator._sessionState.layerState = undefined;
  coordinator._sessionState.transportState = undefined;

  await coordinator.submitCommand({ type: "setLayerGain", layerId: "l1", gain: 0.5, fadeMs: 200 });
  await coordinator.submitCommand({ type: "applyMix", mixId: "m1" });
  await coordinator.submitCommand({ type: "setMute", channel: "music", muted: true });
  await coordinator.submitCommand({ type: "loadPlaylist", playlistId: "p1" });
  await coordinator.submitCommand({ type: "seekMusic", position: 83 });

  const state = coordinator.getSessionState();
  assert.equal(state.layerState.l1.gain, 0.5);
  assert.equal(state.layerState.activeMixId, "m1");
  assert.equal(state.gmMixerState.musicMute, true);
  assert.equal(state.transportState.playlistId, "p1");
  assert.ok(calls.some(([name, ...args]) => name === "seek" && args[0] === 83));
});

test("non-coordinator forwards commands through the transport", async () => {
  const { coordinator, transport } = setup();
  await coordinator.initialize();
  coordinator._isCoordinator = false;
  globalThis.game.user = { id: "player1", isGM: false };

  const result = await coordinator.submitCommand({ type: "playMusic" });
  assert.equal(result.forwarded, true);
  assert.equal(transport.sent.length, 1);
  assert.ok(transport.sent[0].commandId);
  assert.equal(transport.sent[0].authorId, "player1");
});

test("_handleCommand rejects unknown users and processes known senders", async () => {
  const { coordinator, transport } = setup();
  await coordinator.initialize();

  const emitted = [];
  globalThis.game.socket.emit = (channel, payload) => emitted.push({ channel, payload });

  await coordinator._handleCommand({ commandId: "c-1", userId: "ghost", payload: { type: "stopAll" } });
  assert.equal(emitted[0].payload.type, "response");
  assert.equal(emitted[0].payload.payload.error, "Invalid sender");

  await coordinator._handleCommand({
    commandId: "c-2",
    userId: "gm1",
    timestamp: 1,
    payload: { type: "setMixer", channel: "sfx", value: 0.3 }
  });
  assert.equal(emitted[1].payload.payload.success, true);
  assert.equal(coordinator.getSessionState().gmMixerState.sfx, 0.3);
  assert.ok(transport.handlers.command);
});

test("coordinator notifies local portrait subscribers after applying a command", async () => {
  const { coordinator } = setup();
  await coordinator.initialize();
  const seen = [];
  coordinator.subscribeToPortraits((state) => seen.push(state));

  await coordinator.submitCommand({ type: "setMixerState", gmMixerState: { music: 0.25 } });

  assert.equal(seen.length, 1);
  assert.equal(seen[0].gmMixerState.music, 0.25);
});

test("_handlePortrait deep-merges session state from the coordinator", async () => {
  const { coordinator } = setup();
  await coordinator.initialize();

  coordinator._sessionState = {
    ...coordinator._sessionState,
    gmMixerState: { master: 1, sfx: 1, ambience: 1, music: 1, mute: false }
  };
  coordinator._handlePortrait({
    coordinatorId: coordinator.getCoordinatorId(),
    payload: { gmMixerState: { music: 0.2 }, suspended: true }
  });

  const state = coordinator.getSessionState();
  assert.equal(state.gmMixerState.music, 0.2);
  assert.equal(state.gmMixerState.sfx, 1);
  assert.equal(state.suspended, true);
});
