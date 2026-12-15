import test from "node:test";
import assert from "node:assert/strict";

import { installFakeFoundry } from "./helpers/fake-foundry.mjs";
import { AudioEngine } from "../src/audio/engine.mjs";
import { SFXManager } from "../src/audio/sfx.mjs";

function setup({ can = () => true, sessionState = null } = {}) {
  installFakeFoundry();
  const engine = new AudioEngine();
  const library = {
    getButton: (id) => (id === "b1" ? { id: "b1", assetId: "a1", label: "Hit" } : null),
    getAsset: (id) => (id === "a1" ? { id: "a1", name: "Hit", locator: "sounds/hit.ogg" } : null)
  };
  const permission = { can };
  const impulses = [];
  const soundstage = {
    sessionTransport: {
      broadcastImpulse: (impulse) => impulses.push(impulse)
    },
    sessionCoordinator: sessionState
      ? { getSessionState: () => sessionState }
      : null
  };
  const sfx = new SFXManager(engine, library, permission, soundstage);
  return { engine, sfx, impulses };
}

test("triggerButton plays locally, broadcasts an impulse and notifies change", async () => {
  const { engine, sfx, impulses } = setup();
  let changes = 0;
  sfx.onChange = () => changes++;

  const result = await sfx.triggerButton("b1");
  assert.equal(result.success, true);
  assert.equal(engine.getActiveVoices().length, 1);
  assert.equal(impulses.length, 1);
  assert.equal(impulses[0].type, "sfx");
  assert.equal(impulses[0].buttonId, "b1");
  assert.equal(impulses[0].senderId, "gm1");
  assert.ok(changes >= 1);
  assert.equal(sfx.getActiveVoices()[0].buttonId, "b1");
});

test("two clicks overlap as distinct instances and stopInstance stops only one", async () => {
  const { engine, sfx } = setup();
  const first = await sfx.triggerButton("b1");
  const second = await sfx.triggerButton("b1");

  assert.equal(engine.getActiveVoices().length, 2);
  assert.notEqual(first.instanceId, second.instanceId);

  await sfx.stopInstance(first.instanceId);
  assert.equal(engine.getActiveVoices().length, 1);
  assert.equal(sfx.getActiveVoices().length, 1);
});

test("handleImpulse ignores own sender, plays remote sender and rejects stale generation", async () => {
  const { engine, sfx } = setup();

  await sfx.handleImpulse({ assetId: "a1", locator: "sounds/hit.ogg", generation: engine.generation, senderId: "gm1" });
  assert.equal(engine.getActiveVoices().length, 0);

  await sfx.handleImpulse({ assetId: "a1", locator: "sounds/hit.ogg", generation: engine.generation, senderId: "player1" });
  assert.equal(engine.getActiveVoices().length, 1);

  engine.invalidateGeneration();
  await sfx.handleImpulse({ assetId: "a1", locator: "sounds/hit.ogg", generation: 0, senderId: "player1" });
  assert.equal(engine.getActiveVoices().length, 1);
});

test("unauthorized trigger is rejected (no local voice, no impulse) and preview is GM-only", async () => {
  const { engine, sfx, impulses } = setup({ can: () => false });
  const denied = await sfx.triggerButton("b1");
  assert.equal(denied.success, false);
  assert.equal(denied.error, "Permission denied");
  assert.equal(engine.getActiveVoices().length, 0);
  assert.equal(impulses.length, 0);

  globalThis.game.user = { id: "player1", isGM: false };
  const preview = await sfx.triggerButton("b1", { isPreview: true });
  assert.equal(preview.success, false);
  assert.equal(preview.error, "Permission denied");
  assert.equal(engine.getActiveVoices().length, 0);
});

test("handleImpulse validates attested sender permission and rejects stale stopEpoch", async () => {
  const sessionState = { stopEpoch: 2 };
  const { engine, sfx } = setup({
    can: (userId) => userId === "gm1",
    sessionState
  });
  globalThis.game.user = { id: "player1", isGM: false };

  // Unauthorized sender (even with a valid-looking payload) is rejected.
  await sfx.handleImpulse(
    { assetId: "a1", locator: "sounds/hit.ogg", buttonId: "b1", stopEpoch: 2 },
    "player1"
  );
  assert.equal(engine.getActiveVoices().length, 0);

  // Authorized sender but stale stop epoch (issued before Stop All) is discarded.
  await sfx.handleImpulse(
    { assetId: "a1", locator: "evil.ogg", buttonId: "b1", stopEpoch: 1 },
    "gm1"
  );
  assert.equal(engine.getActiveVoices().length, 0);

  // Current epoch plays using the local catalog locator, not the sender-supplied locator.
  await sfx.handleImpulse(
    { assetId: "a1", locator: "evil.ogg", buttonId: "b1", stopEpoch: 2 },
    "gm1"
  );
  const voices = engine.getActiveVoices();
  assert.equal(voices.length, 1);
  assert.equal(voices[0].sound.src, "sounds/hit.ogg");
});

test("GM preview plays a private voice without impulse and keeps only one preview voice", async () => {
  const { engine, sfx, impulses } = setup();
  globalThis.game.user = { id: "gm1", isGM: true };
  let changes = 0;
  sfx.onChange = () => changes++;

  const first = await sfx.previewAsset("a1");
  assert.equal(first.success, true);
  assert.equal(engine.getActiveVoices().length, 1);
  assert.equal(impulses.length, 0, "preview must not broadcast");
  assert.equal(sfx.getActiveVoices()[0].origin, "preview");
  assert.equal(engine.getActiveVoices()[0].origin, "preview");

  const second = await sfx.previewButton("b1");
  assert.equal(second.success, true);
  assert.equal(engine.getActiveVoices().length, 1, "previous preview voice must be replaced");
  assert.equal(sfx.getActiveVoices()[0].origin, "preview");
  assert.equal(impulses.length, 0);
  assert.ok(changes >= 1);

  // Preview does not consume or change collective stop state.
  globalThis.game.user = { id: "player1", isGM: false };
  const denied = await sfx.previewAsset("a1");
  assert.equal(denied.success, false);
  assert.equal(denied.error, "Permission denied");
});

test("stopButton stops collective instances locally, broadcasts sfxStop and rejects unauthorized", async () => {
  const { engine, sfx, impulses } = setup();
  globalThis.game.user = { id: "gm1", isGM: true };
  await sfx.triggerButton("b1");
  await sfx.triggerButton("b1");
  assert.equal(sfx.getCollectiveVoices?.().length ?? sfx.getActiveVoices().length, 2);
  impulses.length = 0;

  const stopped = await sfx.stopButton("b1");
  assert.equal(stopped.success, true);
  assert.equal(stopped.stopped, 2);
  assert.equal(engine.getActiveVoices().length, 0);
  assert.equal(impulses.length, 1);
  assert.equal(impulses[0].type, "sfxStop");
  assert.equal(impulses[0].buttonId, "b1");

  // Receiving a collective stop only stops matching local voices.
  const remote = setup({ can: () => true });
  globalThis.game.user = { id: "player1", isGM: false };
  const voice = await remote.engine.createVoice({ assetId: "a1", locator: "sounds/hit.ogg", origin: "collective", channel: "sfx" });
  remote.sfx._activeVoices.set(voice.instanceId, { buttonId: "b1", assetId: "a1", generation: voice.generation, origin: "collective" });
  await remote.engine.play(voice.instanceId);
  await remote.sfx.handleImpulse({ type: "sfxStop", buttonId: "b1", stopEpoch: 0 }, "gm1");
  assert.equal(remote.engine.getActiveVoices().length, 0);
  assert.equal(remote.impulses.length, 0, "receiver must not rebroadcast stop");

  const denied = await setup({ can: () => false }).sfx.stopButton("b1");
  assert.equal(denied.success, false);
  assert.equal(denied.error, "Permission denied");
});

test("stopAll stops every active SFX and notifies change", async () => {
  const { engine, sfx } = setup();
  let changes = 0;
  sfx.onChange = () => changes++;

  await sfx.triggerButton("b1");
  await sfx.triggerButton("b1");
  changes = 0;

  await sfx.stopAll();
  assert.equal(engine.getActiveVoices().length, 0);
  assert.equal(sfx.getActiveVoices().length, 0);
  assert.ok(changes >= 1);
});
