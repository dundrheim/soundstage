import test from "node:test";
import assert from "node:assert/strict";

import { installFakeFoundry } from "./helpers/fake-foundry.mjs";
import { AudioEngine } from "../src/audio/engine.mjs";
import { SFXManager } from "../src/audio/sfx.mjs";

function setup() {
  installFakeFoundry();
  const engine = new AudioEngine();
  const library = {
    getButton: (id) => (id === "b1" ? { id: "b1", assetId: "a1", label: "Hit" } : null),
    getAsset: (id) => (id === "a1" ? { id: "a1", name: "Hit", locator: "sounds/hit.ogg" } : null)
  };
  const permission = { can: () => true };
  const impulses = [];
  const soundstage = {
    sessionTransport: {
      broadcastImpulse: (impulse) => impulses.push(impulse)
    }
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
