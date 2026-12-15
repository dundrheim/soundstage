import test from "node:test";
import assert from "node:assert/strict";

import { installFakeFoundry } from "./helpers/fake-foundry.mjs";

// ConsoleUI reads foundry.applications.api at module evaluation time; the fake must be installed first.
const { settingsStore } = installFakeFoundry();
settingsStore.set("soundstage.userLayout", {
  consoleWidth: 900,
  consoleHeight: 600,
  consoleX: null,
  consoleY: null,
  activeTab: "music"
});

const { ConsoleUI } = await import("../src/ui/console.mjs");

function fakeSoundstage(overrides = {}) {
  const sessionState = {
    mode: "soundstage",
    suspended: false,
    musicOverride: true,
    activeSoundscapeId: "s1",
    gmMixerState: { master: 1, sfx: 1, ambience: 1, music: 0.4, mute: false, sfxMute: true }
  };
  return {
    sessionCoordinator: {
      getSessionState: () => sessionState,
      subscribeToPortraits: () => () => {},
      submitCommand: async (command) => ({ success: true, command })
    },
    worldStore: {
      getCatalog: () => ({
        soundscapes: { s1: { id: "s1", name: "Rain" }, s2: { id: "s2", name: "Forest" } }
      })
    },
    library: { getSoundscape: (id) => ({ id, name: "Rain" }) },
    ...overrides
  };
}

test("ConsoleUI uses ApplicationV2 parts and declared actions", () => {
  assert.ok(ConsoleUI.PARTS.root.template.endsWith("modules/soundstage/templates/console.hbs"));
  assert.equal(ConsoleUI.PARTS.root.root, true);
  for (const action of ["tabChange", "stopAll", "mixerMute", "play", "pause", "repeat", "minimize"]) {
    assert.equal(typeof ConsoleUI.DEFAULT_OPTIONS.actions[action], "function", `missing action ${action}`);
  }
});

test("_prepareContext computes mixer percentages, mute flags, tabs and soundscape selection", async () => {
  const app = new ConsoleUI(fakeSoundstage());
  await app.initialize();
  assert.equal(app.activeTab, "music");

  const context = await app._prepareContext({});
  assert.equal(context.mode, "soundstage");
  assert.equal(context.isNative, false);
  assert.equal(context.suspended, false);
  assert.equal(context.musicOverride, true);

  const music = context.mixerChannels.find(c => c.id === "music");
  assert.equal(music.value, 0.4);
  assert.equal(music.percent, 40);
  assert.equal(music.muted, false);

  const sfx = context.mixerChannels.find(c => c.id === "sfx");
  assert.equal(sfx.muted, true);

  const selected = context.soundscapes.filter(s => s.selected).map(s => s.id);
  assert.deepEqual(selected, ["s1"]);
  assert.equal(context.tabs.find(t => t.id === "music").active, true);
  assert.equal(context.activeMusic, true);
  assert.equal(context.activeSfx, false);
});

test("activeTab setter validates tab ids and saves layout", async () => {
  const app = new ConsoleUI(fakeSoundstage());
  await app.initialize();
  app.rendered = true;

  app.activeTab = "sfx";
  assert.equal(app.activeTab, "sfx");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(settingsStore.get("soundstage.userLayout").activeTab, "sfx");

  app.activeTab = "unknown";
  assert.equal(app.activeTab, "sfx");
});

test("mute toggle submits a collective command with a flipped mute flag", async () => {
  let submitted = null;
  const app = new ConsoleUI(fakeSoundstage({
    sessionCoordinator: {
      getSessionState: () => ({ gmMixerState: { master: 1, sfx: 1, ambience: 1, music: 1, mute: false } }),
      subscribeToPortraits: () => () => {},
      submitCommand: async (command) => { submitted = command; return { success: true }; }
    }
  }));
  await app.initialize();

  await app._onMuteToggle({}, "music");
  assert.equal(submitted.type, "setMixerState");
  assert.equal(submitted.gmMixerState.musicMute, true);
});

test("Soundstage registration helpers exist for scene controls", async () => {
  const { default: Soundstage } = await import("../src/main.mjs");
  const tools = {};
  globalThis.game.user = { id: "gm1", isGM: true };
  Soundstage.registerSceneControls({ tokens: { tools } });

  assert.ok(tools.soundstageOpen);
  assert.equal(tools.soundstageOpen.button, true);
  assert.equal(typeof tools.soundstageOpen.onChange, "function");

  const playerTools = {};
  globalThis.game.user = { id: "player1", isGM: false };
  Soundstage.registerSceneControls({ tokens: { tools: playerTools } });
  assert.equal(playerTools.soundstageOpen, undefined);
});

test("mixer drag defers console re-render and mixer-only portraits avoid full render", async () => {
  const app = new ConsoleUI(fakeSoundstage());
  await app.initialize();
  app.rendered = true;
  app._renderedSessionSignature = app._sessionUiSignature();
  const rendersBefore = app._renders;

  app._onPortraitUpdate({ gmMixerState: { master: 1, sfx: 0.7, ambience: 1, music: 1, mute: false } });
  assert.equal(app._renders, rendersBefore, "mixer-only portrait must not replace the console DOM");

  app._mixerDragChannel = "sfx";
  app.render();
  assert.equal(app._renders, rendersBefore, "render during active drag must be deferred");
  assert.equal(app._renderDeferred, true);
});

test("_prepareContext exposes library assets and soundboard buttons with playing state", async () => {
  globalThis.game.user = { id: "gm1", isGM: true };
  const app = new ConsoleUI({
    sessionCoordinator: {
      getSessionState: () => ({ mode: "soundstage", gmMixerState: {}, boardState: {} }),
      subscribeToPortraits: () => () => {}
    },
    worldStore: { getCatalog: () => ({ soundscapes: {} }) },
    library: {
      getAssets: ({ query }) => [{ id: "a1", name: query ? `Hit ${query}` : "Hit", categories: ["sfx"], tags: [] }],
      getButtonsForBoard: (boardId) => (boardId === "default"
        ? [{ id: "b1", label: "Hit", assetId: "a1" }, { id: "b2", label: "Miss", assetId: "a2" }]
        : [])
    },
    sfxManager: {
      getActiveVoices: () => [{ instanceId: "v1", buttonId: "b1" }]
    }
  });
  await app.initialize();

  const context = await app._prepareContext({});
  assert.equal(context.boardId, "default");
  assert.equal(context.libraryAssets.length, 1);
  assert.equal(context.libraryAssets[0].id, "a1");

  const playing = context.sfxButtons.find((b) => b.id === "b1");
  const idle = context.sfxButtons.find((b) => b.id === "b2");
  assert.equal(playing.playing, true);
  assert.equal(playing.instances, 1);
  assert.equal(idle.playing, false);
  assert.equal(idle.instances, 0);
});
