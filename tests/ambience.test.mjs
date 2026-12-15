import test from "node:test";
import assert from "node:assert/strict";

import { installFakeFoundry } from "./helpers/fake-foundry.mjs";
import { AudioEngine } from "../src/audio/engine.mjs";
import { AmbienceManager } from "../src/audio/ambience.mjs";

function setup() {
  installFakeFoundry();
  const engine = new AudioEngine();
  const layers = {
    l1: { id: "l1", assetId: "a1", name: "Rain" },
    l2: { id: "l2", assetId: "a2", name: "Wind" },
    l3: { id: "l3", assetId: "a3", name: "Fire" }
  };
  const assets = {
    a1: { id: "a1", name: "Rain", locator: "sounds/rain.ogg" },
    a2: { id: "a2", name: "Wind", locator: "sounds/wind.ogg" },
    a3: { id: "a3", name: "Fire", locator: "sounds/fire.ogg" }
  };
  const mixes = {
    m1: {
      id: "m1",
      name: "Storm",
      links: {
        l1: { layerId: "l1", active: true, gain: 0.8, fadeIn: 200, fadeOut: 300 },
        l2: { layerId: "l2", active: true, gain: 0.5, fadeIn: 100, fadeOut: 100 }
      }
    },
    m2: {
      id: "m2",
      name: "Camp",
      links: {
        l1: { layerId: "l1", active: true, gain: 0.6, fadeIn: 200, fadeOut: 300 },
        l3: { layerId: "l3", active: true, gain: 1, fadeIn: 150, fadeOut: 150 }
      }
    }
  };
  const library = {
    getLayer: (id) => layers[id] ?? null,
    getAsset: (id) => assets[id] ?? null,
    getMix: (id) => mixes[id] ?? null,
    getAllLayers: () => Object.values(layers),
    getAllMixes: () => Object.values(mixes)
  };
  const manager = new AmbienceManager(engine, library);
  return { engine, manager, layers, assets, mixes };
}

const activeIds = (manager) => manager.getActiveLayers().map((l) => l.layerId).sort();

test("applyMix starts multiple ambient loops simultaneously with fade in", async () => {
  const { engine, manager } = setup();
  await manager.applyMix("m1");

  const active = manager.getActiveLayers();
  assert.equal(active.length, 2);
  assert.deepEqual(activeIds(manager), ["l1", "l2"]);

  for (const item of active) {
    const voice = engine.getVoice(item.instanceId);
    assert.equal(voice.state, "playing");
    assert.equal(voice.channel, "ambience");
    assert.equal(voice.loop, true);
    assert.equal(voice.sound.loop, true);
  }
  const l1 = engine.getVoice(active.find((l) => l.layerId === "l1").instanceId);
  assert.equal(l1.sound._played[0].fade, 200);
  assert.ok(Math.abs(l1.baseGain - 0.8) < 1e-9);
});

test("changing mixes preserves shared layers without restarting and stops removed ones", async () => {
  const { engine, manager } = setup();
  await manager.applyMix("m1");
  const rainBefore = manager.getActiveLayers().find((l) => l.layerId === "l1").instanceId;
  const rainSound = engine.getVoice(rainBefore).sound;
  const playsBefore = rainSound._played.length;

  await manager.applyMix("m2");

  const rainAfter = manager.getActiveLayers().find((l) => l.layerId === "l1");
  assert.equal(rainAfter.instanceId, rainBefore, "shared layer must keep the same voice");
  assert.equal(rainSound._played.length, playsBefore, "shared layer must not restart playback");
  const rainVoice = engine.getVoice(rainBefore);
  assert.equal(rainVoice.state, "playing");
  assert.ok(Math.abs(rainVoice.baseGain - 0.6) < 1e-9);

  assert.deepEqual(activeIds(manager), ["l1", "l3"]);
  assert.equal(engine.getActiveVoices().some((v) => v.assetId === "a2"), false, "removed layer stops");
  assert.ok(engine.getActiveVoices().some((v) => v.assetId === "a3"), "new layer enters");
});

test("re-applying the same desired state is idempotent and does not restart loops", async () => {
  const { engine, manager } = setup();
  await manager.applyMix("m1");
  const before = manager.getActiveLayers().map((l) => [l.layerId, l.instanceId]);
  const plays = engine.getActiveVoices().map((v) => v.sound._played.length);

  await manager.applyMix("m1");

  assert.deepEqual(manager.getActiveLayers().map((l) => [l.layerId, l.instanceId]), before);
  assert.deepEqual(engine.getActiveVoices().map((v) => v.sound._played.length), plays);
});

test("rapid mix switches cancel pending starts and leave no orphan voices", async () => {
  const { engine, manager } = setup();
  const originalLoad = engine.loadVoice.bind(engine);
  engine.loadVoice = async (id) => {
    await new Promise((resolve) => setTimeout(resolve, 15));
    return originalLoad(id);
  };

  const first = manager.applyMix("m1");
  const second = manager.applyMix("m2");
  await Promise.all([first, second]);

  assert.deepEqual(activeIds(manager), ["l1", "l3"]);
  const ambienceVoices = engine.getActiveVoices().filter((v) => v.channel === "ambience");
  assert.equal(ambienceVoices.length, 2);
  assert.equal(ambienceVoices.some((v) => v.assetId === "a2"), false);

  await new Promise((resolve) => setTimeout(resolve, 25));
  const settled = engine.getActiveVoices().filter((v) => v.channel === "ambience");
  assert.equal(settled.length, 2, "late loads must not start stale layers");
});

test("volume changes during a fade update gain without restarting the layer", async () => {
  const { engine, manager } = setup();
  await manager.applyMix("m1");
  const instanceId = manager.getActiveLayers().find((l) => l.layerId === "l1").instanceId;
  const voice = engine.getVoice(instanceId);
  manager._active.get("l1").fading = true;

  await manager.setLayerGain("l1", 0.3, 0);

  assert.equal(manager.getActiveLayers().find((l) => l.layerId === "l1").instanceId, instanceId);
  assert.ok(Math.abs(voice.baseGain - 0.3) < 1e-9);
  assert.equal(manager.getLayerStates().l1.state, "playing");

  await manager.setLayerGain("l1", 0.7, 150);
  assert.equal(voice.sound._fades.at(-1).duration, 150);
  assert.ok(Math.abs(voice.baseGain - 0.7) < 1e-9);
  assert.equal(manager.getActiveLayers().find((l) => l.layerId === "l1").instanceId, instanceId);
});

test("Stop All during a pending load stops voices and prevents late playback", async () => {
  const { engine, manager } = setup();
  const originalLoad = engine.loadVoice.bind(engine);
  engine.loadVoice = async (id) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return originalLoad(id);
  };

  const start = manager.applyMix("m1");
  await new Promise((resolve) => setTimeout(resolve, 5));
  await manager.stopAll(0);
  await start;

  assert.equal(manager.getActiveLayers().length, 0);
  assert.equal(engine.getActiveVoices().length, 0);
  assert.equal(manager.getLayerStates().l1, undefined);
  assert.equal(engine._voices.size, 0);
});

test("individual activation and deactivation update only the target layer", async () => {
  const { manager } = setup();
  await manager.applyDesiredState({
    l1: { layerId: "l1", active: true, gain: 0.4, fadeIn: 50, fadeOut: 50 }
  });
  assert.deepEqual(activeIds(manager), ["l1"]);

  await manager.applyDesiredState({
    l1: { layerId: "l1", active: true, gain: 0.4, fadeIn: 50, fadeOut: 50 },
    l2: { layerId: "l2", active: true, gain: 0.9, fadeIn: 50, fadeOut: 50 }
  });
  assert.deepEqual(activeIds(manager), ["l1", "l2"]);

  await manager.applyDesiredState({
    l1: { layerId: "l1", active: true, gain: 0.4, fadeIn: 50, fadeOut: 50 },
    l2: { layerId: "l2", active: false, gain: 0.9, fadeOut: 50 }
  });
  assert.deepEqual(activeIds(manager), ["l1"]);
});

test("GM preview is exclusive, isolated and rejected for players", async () => {
  const { engine, manager } = setup();
  await manager.applyMix("m1");
  const collectiveCount = engine.getActiveVoices().filter((v) => v.origin === "collective").length;
  assert.equal(collectiveCount, 2);

  globalThis.game.user = { id: "gm1", isGM: true };
  const preview = await manager.previewLayer("l2");
  assert.equal(preview.success, true);
  const previewVoices = engine.getActiveVoices().filter((v) => v.origin === "preview");
  assert.equal(previewVoices.length, 1);
  assert.equal(previewVoices[0].isPreview, true);
  assert.equal(previewVoices[0].sound.loop, true);
  assert.equal(engine.getActiveVoices().filter((v) => v.origin === "collective").length, collectiveCount);
  assert.equal(manager.getActiveLayers().length, 2, "preview must not touch collective layers");

  const second = await manager.previewAsset("a1");
  assert.equal(second.success, true);
  assert.equal(engine.getActiveVoices().filter((v) => v.origin === "preview").length, 1, "preview is exclusive");

  globalThis.game.user = { id: "player1", isGM: false };
  const denied = await manager.previewLayer("l1");
  assert.equal(denied.success, false);
  assert.equal(denied.error, "Permission denied");
  assert.equal(engine.getActiveVoices().filter((v) => v.origin === "preview").length, 1);

  globalThis.game.user = { id: "gm1", isGM: true };
  await manager.stopPreview();
  assert.equal(engine.getActiveVoices().filter((v) => v.origin === "preview").length, 0);
  assert.equal(engine.getActiveVoices().filter((v) => v.origin === "collective").length, 2);
});

test("missing layers/assets surface error state without leaking voices", async () => {
  const { engine, manager } = setup();
  await manager.applyDesiredState({
    ghost: { layerId: "ghost", active: true, gain: 1 },
    l1: { layerId: "l1", active: true, gain: 0.5 }
  });
  const states = manager.getLayerStates();
  assert.equal(states.ghost.state, "error");
  assert.match(states.ghost.error, /Layer not found/);
  assert.equal(manager.getActiveLayers().length, 1);

  const { engine: e2, manager: m2 } = setup();
  m2.library.getAsset = () => null;
  await m2.applyMix("m1");
  const states2 = m2.getLayerStates();
  assert.equal(states2.l1.state, "error");
  assert.match(states2.l1.error, /Asset not found/);
  assert.equal(e2.getActiveVoices().length, 0);
  assert.equal(engine.getActiveVoices().length, 1);
});

test("natural end and stopAll clean up voices; stopAll also clears local preview", async () => {
  const { engine, manager } = setup();
  await manager.applyMix("m1");
  const l1 = manager.getActiveLayers().find((l) => l.layerId === "l1");
  engine.getVoice(l1.instanceId).sound.emit("end");
  assert.deepEqual(activeIds(manager), ["l2"]);

  globalThis.game.user = { id: "gm1", isGM: true };
  await manager.previewLayer("l1");
  assert.equal(engine.getActiveVoices().filter((v) => v.origin === "preview").length, 1);

  await manager.stopAll(0);
  assert.equal(manager.getActiveLayers().length, 0);
  assert.equal(engine.getActiveVoices().length, 0);
  assert.equal(manager.isPreviewing(), false);
});
