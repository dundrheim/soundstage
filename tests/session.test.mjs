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
  const broadcastsBefore = transport.broadcasts.length;

  const result = await coordinator.submitCommand({
    type: "setMixerState",
    gmMixerState: { master: 0.8, music: 0.4 }
  });

  assert.equal(result.success, true);
  const state = coordinator.getSessionState();
  assert.equal(state.gmMixerState.master, 0.8);
  assert.equal(state.gmMixerState.music, 0.4);
  assert.equal(state.gmMixerState.sfx, 1);
  assert.equal(transport.broadcasts.length, broadcastsBefore + 1);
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

  await coordinator._handleCommand(
    { commandId: "c-1", userId: "ghost", payload: { type: "stopAll" } },
    "ghost"
  );
  assert.equal(emitted[0].payload.type, "response");
  assert.equal(emitted[0].payload.payload.error, "Invalid sender");

  await coordinator._handleCommand({
    commandId: "c-2",
    userId: "gm1",
    timestamp: 1,
    payload: { type: "setMixer", channel: "sfx", value: 0.3 }
  }, "gm1");
  assert.equal(emitted[1].payload.payload.success, true);
  assert.equal(coordinator.getSessionState().gmMixerState.sfx, 0.3);
  assert.ok(transport.handlers.command);
});

test("attested sender overrides forged payload authorship (spoofing rejected)", async () => {
  const { coordinator } = setup();
  await coordinator.initialize();
  const emitted = [];
  globalThis.game.socket.emit = (channel, payload) => emitted.push({ channel, payload });
  const before = coordinator.getSessionState().gmMixerState.master;

  // Player claims GM authorship in both the envelope and the payload.
  await coordinator._handleCommand({
    commandId: "forged-1",
    userId: "gm1",
    payload: {
      type: "setMixerState",
      authorId: "gm1",
      gmMixerState: { master: 0.1, sfx: 0.1, ambience: 1, music: 1, mute: false }
    }
  }, "player1");

  assert.equal(emitted[0].payload.payload.success, false);
  assert.equal(emitted[0].payload.payload.error, "Author mismatch");
  assert.equal(coordinator.getSessionState().gmMixerState.master, before);

  // Without claiming another author, the player is still denied by policy.
  await coordinator._handleCommand({
    commandId: "forged-2",
    userId: "gm1",
    payload: { type: "setMixerState", gmMixerState: { master: 0.2, sfx: 1, ambience: 1, music: 1, mute: false } }
  }, "player1");
  assert.equal(emitted[1].payload.payload.success, false);
  assert.equal(emitted[1].payload.payload.error, "Permission denied");
  assert.equal(coordinator.getSessionState().gmMixerState.master, before);
});

test("concurrent duplicate commandIds are processed once", async () => {
  const { coordinator, calls } = setup();
  await coordinator.initialize();
  const command = { type: "stopAll", commandId: "dup-concurrent", authorId: "gm1" };

  const [first, second] = await Promise.all([
    coordinator.submitCommand(command),
    coordinator.submitCommand(command)
  ]);

  assert.equal(calls.filter(([name]) => name === "stopAll").length, 1);
  assert.ok(first.success && second.success);
  assert.ok(first.deduplicated === true || second.deduplicated === true);
  assert.equal(coordinator.getSessionState().stopEpoch, 1);
});

test("stopAll increments the session stopEpoch", async () => {
  const { coordinator, director } = setup();
  await coordinator.initialize();
  // Mirror SoundscapeDirector.stopAll, which calls updateSessionState and replaces the object.
  director.stopAll = async () => {
    const state = coordinator.getSessionState();
    state.suspended = true;
    coordinator.updateSessionState(state);
    return { success: true };
  };
  const before = coordinator.getSessionState().stopEpoch;
  await coordinator.submitCommand({ type: "stopAll", authorId: "gm1" });
  assert.equal(coordinator.getSessionState().stopEpoch, before + 1);
  assert.equal(coordinator.getSessionState().suspended, true);
});

test("impulses from unknown or unauthorized senders are ignored and deduplicated", async () => {
  const { coordinator } = setup();
  await coordinator.initialize();
  const seen = [];
  coordinator.subscribeToPortraits((state) => { if (state?.type === "impulse") seen.push(state); });
  const payload = { type: "sfx", buttonId: "b1", assetId: "a1" };

  coordinator._handleImpulse({ impulseId: "i-unknown", payload }, "ghost");
  coordinator._handleImpulse({ impulseId: "i-player", payload }, "player1");
  assert.equal(seen.length, 0);

  coordinator._handleImpulse({ impulseId: "i-gm", payload }, "gm1");
  coordinator._handleImpulse({ impulseId: "i-gm", payload }, "gm1");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].senderId, "gm1");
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
  const coordinatorId = coordinator.getCoordinatorId();
  coordinator._handlePortrait({
    coordinatorId,
    payload: { gmMixerState: { music: 0.2 }, suspended: true }
  }, coordinatorId);

  const state = coordinator.getSessionState();
  assert.equal(state.gmMixerState.music, 0.2);
  assert.equal(state.gmMixerState.sfx, 1);
  assert.equal(state.suspended, true);
});

test("portrait from a non-coordinator sender is ignored", async () => {
  const { coordinator } = setup();
  await coordinator.initialize();
  const coordinatorId = coordinator.getCoordinatorId();
  const before = coordinator.getSessionState().gmMixerState.music;

  coordinator._handlePortrait({
    coordinatorId,
    payload: { gmMixerState: { music: 0.1 } }
  }, "player1");

  assert.equal(coordinator.getSessionState().gmMixerState.music, before);
});

test("mixer state sanitizes unknown keys and clamps values", async () => {
  const { coordinator } = setup();
  await coordinator.initialize();
  const result = await coordinator.submitCommand({
    type: "setMixerState",
    authorId: "gm1",
    gmMixerState: { master: 9, sfx: -3, bogus: 1, mute: "yes" }
  });
  assert.equal(result.success, true);
  const mixer = coordinator.getSessionState().gmMixerState;
  assert.equal(mixer.master, 1);
  assert.equal(mixer.sfx, 0);
  assert.equal(mixer.mute, true);
  assert.equal(mixer.bogus, undefined);
});

test("ambience commands update operational state, preserve saved mixes and reject unauthorized senders", async () => {
  const { settingsStore } = installFakeFoundry();
  settingsStore.set("soundstage.permissionPolicy", { revision: 0, rules: {} });
  const layers = {
    l1: { id: "l1", assetId: "a1", name: "Rain" },
    l2: { id: "l2", assetId: "a2", name: "Wind" }
  };
  const mixes = {
    m1: {
      id: "m1",
      name: "Storm",
      links: {
        l1: { layerId: "l1", active: true, gain: 0.8, fadeIn: 200, fadeOut: 150 },
        l2: { layerId: "l2", active: true, gain: 0.5, fadeIn: 200, fadeOut: 150 }
      }
    },
    m2: {
      id: "m2",
      name: "Camp",
      links: { l1: { layerId: "l1", active: true, gain: 0.4, fadeIn: 0, fadeOut: 0 } }
    }
  };
  const applied = [];
  const manager = {
    applyDesiredState: async (layerState, options) => { applied.push({ layerState: JSON.parse(JSON.stringify(layerState)), options }); }
  };
  const director = {
    library: { getMix: (id) => mixes[id] ?? null, getLayer: (id) => layers[id] ?? null },
    ambienceManager: manager,
    stopAll: async () => ({ success: true })
  };
  const transport = makeTransport();
  const policy = new PermissionManager({ getRevision: () => 0 });
  const coordinator = new SessionCoordinator(transport, policy, { getRevision: () => 0, getCatalog:()=>({ambientLayers:layers}) }, director);
  await coordinator.initialize();
  const savedMixesBefore = JSON.stringify(mixes);

  const appliedMix = await coordinator.submitCommand({ type: "applyMix", mixId: "m1", transitionMs: 500 });
  assert.equal(appliedMix.success, true);
  let state = coordinator.getSessionState();
  assert.equal(state.layerState.activeMixId, "m1");
  assert.equal(state.layerState.transitionMs, 500);
  assert.equal(state.layerState.l1.active, true);
  assert.equal(state.layerState.l1.gain, 0.8);
  assert.equal(state.layerState.l1.fadeIn, 200);
  assert.equal(state.layerState.l2.fadeOut, 150);
  assert.equal(applied.at(-1).options.transitionMs, 500);

  await coordinator.submitCommand({ type: "setLayerGain", layerId: "l1", gain: 0.3, fadeMs: 0 });
  state = coordinator.getSessionState();
  assert.equal(state.layerState.l1.gain, 0.3);
  assert.equal(state.layerState.l1.active, true);

  await coordinator.submitCommand({ type: "setLayerActive", layerId: "l2", active: false, fadeMs: 250 });
  state = coordinator.getSessionState();
  assert.equal(state.layerState.l2.active, false);
  assert.equal(state.layerState.l2.fadeOut, 250);

  await coordinator.submitCommand({ type: "setAmbienceTransition", transitionMs: 1500 });
  assert.equal(coordinator.getSessionState().layerState.transitionMs, 1500);

  const denied = await coordinator.submitCommand({ type: "setLayerActive", layerId: "l1", active: false, authorId: "player1" });
  assert.equal(denied.success, false);
  assert.equal(denied.error, "Permission denied");
  assert.equal(coordinator.getSessionState().layerState.l1.active, true);

  const missing = await coordinator.submitCommand({ type: "applyMix", mixId: "nope" });
  assert.equal(missing.success, false);
  assert.equal(missing.error, "Mix not found");

  const [rapidA, rapidB] = await Promise.all([
    coordinator.submitCommand({ type: "applyMix", mixId: "m1" }),
    coordinator.submitCommand({ type: "applyMix", mixId: "m2" })
  ]);
  assert.equal(rapidA.success, true);
  assert.equal(rapidB.success, true);
  state = coordinator.getSessionState();
  assert.equal(state.layerState.activeMixId, "m2");
  assert.equal(state.layerState.l2, undefined, "layers absent from the new mix leave operational state");
  assert.equal(state.layerState.l1.gain, 0.4);

  const edit = {type:"editAmbience",mixId:"m2",ids:["l1","l2"],operation:"play"};
  assert.equal((await coordinator.submitCommand({...edit,authorId:"player1"})).success,false);
  assert.equal((await coordinator.submitCommand({...edit,ids:["__proto__"]})).success,false);
  assert.equal((await coordinator.submitCommand(edit)).success,true);
  assert.equal(state.layerState.l2.active,true);
  assert.equal(state.layerState.l1.gain,0.4);
  await coordinator.submitCommand({...edit,operation:"stop"});
  assert.equal(state.layerState.l1.active,false);
  await coordinator.submitCommand({...edit,operation:"remove",ids:["l2"]});
  assert.equal(state.layerState.l2,undefined);
  assert.equal(JSON.stringify(mixes), savedMixesBefore, "saved ambient mixes are never modified by commands");
});

test("mandate change increments revision and broadcasts; losing mandate requests portrait", async () => {
  const { coordinator, transport } = setup();
  await coordinator.initialize();
  const initialRevision = coordinator.getSessionState().mandateRevision;
  const broadcastsBefore = transport.broadcasts.length;

  // Another GM becomes activeGM -> this client loses the mandate.
  globalThis.game.users.activeGM = globalThis.game.users.get("player1");
  coordinator._determineCoordinator();
  assert.equal(coordinator.isCoordinator(), false);

  // Restore mandate -> becomes coordinator, bumps revision and broadcasts.
  globalThis.game.users.activeGM = globalThis.game.users.get("gm1");
  coordinator._determineCoordinator();
  assert.equal(coordinator.isCoordinator(), true);
  assert.equal(coordinator.getSessionState().mandateRevision, initialRevision + 1);
  assert.equal(transport.broadcasts.length, broadcastsBefore + 1);
});

test("music transport commands update session snapshot, override and queue", async () => {
  const { coordinator } = setup();
  const calls = [];
  const musicManager = {
    enableOverride: () => { calls.push("enableOverride"); },
    play: async () => { calls.push("play"); return { success: true }; },
    setShuffle: (enabled) => { calls.push(["shuffle", enabled]); },
    setRepeat: (mode) => { calls.push(["repeat", mode]); },
    enqueueEntry: (entryId, playlistId) => {
      calls.push(["enqueue", entryId, playlistId]);
      return { success: true, occurrenceId: "q1" };
    },
    removeQueued: (occurrenceId) => { calls.push(["remove", occurrenceId]); return { success: true }; },
    clearQueue: () => { calls.push("clear"); },
    unload: () => { calls.push("unload"); },
    getTransportSnapshot: () => ({
      playlistId: "p1", entryIndex: 0, entryId: "e1", assetId: "a1", occurrenceId: "occ-1",
      state: "playing", position: 0, duration: 10, shuffle: false, repeat: "none",
      override: true, explicitQueue: []
    })
  };
  coordinator.soundscapeDirector.musicManager = musicManager;
  await coordinator.initialize();

  assert.equal((await coordinator.submitCommand({ type: "playMusic" })).success, true);
  let state = coordinator.getSessionState();
  assert.equal(state.musicOverride, true);
  assert.equal(state.transportState.entryId, "e1");
  assert.equal(state.transportState.occurrenceId, "occ-1");

  assert.equal((await coordinator.submitCommand({ type: "setMusicShuffle", enabled: true })).success, true);
  assert.equal((await coordinator.submitCommand({ type: "setMusicRepeat", mode: "all" })).success, true);
  assert.equal((await coordinator.submitCommand({ type: "setMusicRepeat", mode: "invalid" })).success, false);
  assert.equal((await coordinator.submitCommand({ type: "enqueueMusicEntry", entryId: "e2", playlistId: "p1" })).occurrenceId, "q1");
  assert.equal((await coordinator.submitCommand({ type: "removeQueuedMusic", occurrenceId: "q1" })).success, true);
  assert.equal((await coordinator.submitCommand({ type: "clearMusicQueue" })).success, true);
  assert.equal((await coordinator.submitCommand({ type: "unloadMusic" })).success, true);
  state = coordinator.getSessionState();
  assert.equal(state.transportState.state, "stopped");
  assert.equal(state.transportState.playlistId, null);
  assert.ok(calls.includes("enableOverride"));
  assert.ok(calls.some((call) => Array.isArray(call) && call[0] === "shuffle" && call[1] === true));
  assert.ok(calls.some((call) => Array.isArray(call) && call[0] === "repeat" && call[1] === "all"));
  assert.ok(calls.some((call) => Array.isArray(call) && call[0] === "enqueue" && call[1] === "e2"));
  assert.ok(calls.some((call) => Array.isArray(call) && call[0] === "remove" && call[1] === "q1"));
  assert.ok(calls.includes("clear"));
  assert.ok(calls.includes("unload"));
});

test("only the elected sender can answer and payload permission labels do not grant commands", async () => {
  const { SessionTransport } = await import("../src/session/transport.mjs");
  const { coordinator, settingsStore } = setup();
  settingsStore.set("soundstage.permissionPolicy", { revision: 1, rules: { player1: { play: { sfx: ["*"] } } } });
  await coordinator.initialize();
  const result = await coordinator.submitCommand({ authorId: "player1", type: "stopAll", action: "play", targetType: "sfx" });
  assert.equal(result.success, false);
  const transport = new SessionTransport();
  const pending = transport.sendCommand({ commandId: "test" }, { expectSenderId: "gm1" });
  transport._handleMessage({ responseTo: "test", payload: "missing" });
  transport._handleMessage({ responseTo: "test", payload: "authorized" }, "gm1");
  assert.equal(await pending, "authorized");
  coordinator.dispose();
});
