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

test("_prepareContext computes mixer percentages, mute flags, tabs without Soundscape selection", async () => {
  const app = new ConsoleUI(fakeSoundstage());
  await app.initialize();
  assert.equal(app.activeTab, "music");

  const context = await app._prepareContext({});
  assert.equal(context.mode, "soundstage");
  assert.equal(context.isNative, false);
  assert.equal(context.suspended, false);

  const music = context.mixerChannels.find(c => c.id === "music");
  assert.equal(music.value, 0.4);
  assert.equal(music.percent, 40);
  assert.equal(music.muted, false);

  const sfx = context.mixerChannels.find(c => c.id === "sfx");
  assert.equal(sfx.muted, true);

  assert.equal(context.soundscapes, undefined);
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

function richSoundstage(overrides = {}) {
  const sessionState = { mode: "soundstage", suspended: false, gmMixerState: { master: 1, sfx: 1, ambience: 1, music: 1, mute: false }, boardState: { activeBoardId: "default" } };
  const calls = { updateButton: [], updateAsset: [], removeButton: [], moveButton: [], reorder: [], createGroup: [], removeAsset: [], previewButton: [], previewAsset: [], favoriteButton: null, favoriteAsset: null };
  const buttons = {
    b1: { id: "b1", assetId: "a1", label: "Hit", groupId: "g1", presentation: { icon: "fa-burst", image: "worlds/x/hit.png", color: "#ff0000" } },
    b2: { id: "b2", assetId: "a2", label: "Miss", groupId: null, presentation: null }
  };
  const assets = {
    a1: { id: "a1", name: "Hit Audio", categories: ["sfx"], tags: ["combat", "impact"] },
    a2: { id: "a2", name: "Miss Audio", categories: ["sfx"], tags: ["wind"] }
  };
  return {
    sessionCoordinator: {
      getSessionState: () => sessionState,
      subscribeToPortraits: () => () => {},
      submitCommand: async (command) => ({ success: true, command })
    },
    worldStore: { getCatalog: () => ({ soundscapes: {}, assets, sfxButtons: buttons }) },
    library: {
      getAssets: ({ query = "", tags = [], favoritesOnly = false } = {}) => Object.values(assets).filter((asset) => {
        if (tags?.length && !tags.every((tag) => asset.tags.includes(tag))) return false;
        if (favoritesOnly && asset.id !== "a1") return false;
        return asset.name.toLowerCase().includes(query.toLowerCase()) || asset.tags.some((tag) => tag.includes(query.toLowerCase()));
      }),
      getAllTags: () => ["combat", "impact", "wind"],
      getFavorites: () => ["a1"],
      getAssetReferences: (id) => (id === "a1" ? ["button:b1"] : []),
      getAssetReferenceLabels: () => ["button:Hit (b1)"],
      getButtonFavorites: () => ["b1"],
      toggleButtonFavorite: async (id) => { calls.favoriteButton = id; return true; },
      toggleFavorite: async (id) => { calls.favoriteAsset = id; return true; },
      getSoundboard: () => ({ id: "default", name: "Default", buttonIds: ["b1", "b2"], groups: { g1: { id: "g1", name: "Combat" } } }),
      getGroupsForBoard: () => [{ id: "g1", name: "Combat" }],
      getButtonsForBoard: () => [buttons.b1, buttons.b2],
      getButton: (id) => buttons[id] ?? null,
      getAsset: (id) => assets[id] ?? null
    },
    sfxManager: {
      getActiveVoices: () => [
        { instanceId: "v1", buttonId: "b1", origin: "collective" },
        { instanceId: "v2", buttonId: "b1", origin: "collective" },
        { instanceId: "v3", buttonId: null, assetId: "a2", origin: "preview" }
      ],
      previewButton: async (id) => { calls.previewButton.push(id); return { success: true }; },
      previewAsset: async (id) => { calls.previewAsset.push(id); return { success: true }; },
      stopButton: async () => ({ success: true, stopped: 2 })
    },
    importManager: {
      async batch(edit) { return edit(this,{soundboards:{default:{buttonIds:["b1","b2"]}}}); },
      updateButton: async (id, patch) => { calls.updateButton.push([id, patch]); return { success: true, button: { ...buttons[id], ...patch } }; },
      updateAsset: async (id, patch) => { calls.updateAsset.push([id, patch]); return { success: true }; },
      removeButton: async (id) => { calls.removeButton.push(id); return { success: true }; },
      moveButton: async (...args) => { calls.moveButton.push(args); return { success: true }; },
      reorderButtons: async (...args) => { calls.reorder.push(args); return { success: true }; },
      createGroup: async (...args) => { calls.createGroup.push(args); return { success: true, groupId: "g2", group: { id: "g2", name: args[1] } }; },
      removeAsset: async (id) => { calls.removeAsset.push(id); return { success: true }; }
    },
    calls,
    ...overrides
  };
}

test("_prepareContext exposes presentation, favorites, groups, overlap counts and inspector for GM", async () => {
  globalThis.game.user = { id: "gm1", isGM: true };
  const app = new ConsoleUI(richSoundstage());
  await app.initialize();
  await app._onLibraryToggle();
  app._selectedButtonId = "b1";

  const context = await app._prepareContext({});
  const hit = context.sfxButtons.find((b) => b.id === "b1");
  assert.equal(hit.label, "Hit");
  assert.equal(hit.glyph, "fa-burst");
  assert.equal(hit.image, "worlds/x/hit.png");
  assert.equal(hit.color, "#ff0000");
  assert.equal(hit.accent, "#ff0000");
  assert.equal(hit.favorite, true);
  assert.equal(hit.groupId, "g1");
  assert.equal(hit.playing, true);
  assert.equal(hit.instances, 2);
  assert.equal(hit.multiple, true);
  assert.equal(hit.selected, true);
  assert.ok(context.activeVoicesLabel);
  assert.equal(context.showInspector, true);
  assert.equal(context.showGridEdit, true);
  assert.equal(context.selectedButton.label, "Hit");
  assert.equal(context.selectedButton.assetName, "Hit Audio");
  assert.equal(context.selectedButton.tagsText, "combat, impact");
  assert.deepEqual(context.sfxSections.map(g => g.id), ["g1", ""]);
  assert.equal(context.libraryAssets[0].favorite, true);
  assert.equal(context.libraryAssets[0].tagsText, "combat, impact");
  assert.equal(context.libraryAssets[0].referenceCount, 1);
});

test("SFX filters and collapsible groups narrow the soundboard while server data stays intact", async () => {
  globalThis.game.user = { id: "gm1", isGM: true };
  const app = new ConsoleUI(richSoundstage());
  await app.initialize();
  await app._onLibraryToggle();

  app._buttonSearch = "miss";
  let context = await app._prepareContext({});
  assert.deepEqual(context.sfxButtons.map((b) => b.id), ["b2"]);

  app._buttonSearch = "";
  app._buttonFavoritesOnly = true;
  context = await app._prepareContext({});
  assert.deepEqual(context.sfxButtons.map((b) => b.id), ["b1"]);

  app._buttonFavoritesOnly = false;
  app._collapsedGroups.add("");
  context = await app._prepareContext({});
  assert.deepEqual(context.sfxSections.filter(g=>g.expanded).flatMap(g=>g.items.map(b=>b.id)), ["b1"]);

  app._assetTagFilter = "wind";
  context = await app._prepareContext({});
  assert.deepEqual(context.libraryAssets.map((a) => a.id), ["a2"]);
});

test("edit actions require GM role", async () => {
  globalThis.game.user = { id: "player1", isGM: false };
  const soundstage = richSoundstage();
  const app = new ConsoleUI(soundstage);
  await app.initialize();
  app._selectedButtonId = "b1";

  assert.equal((await app._onSfxSave()).error, "Permission denied");
  await app._onSfxDelete({}, "b1");
  await app._onSfxMove({}, "b1", "up");
  await app._onGroupCreate();
  await app._onAssetDelete({}, "a1");
  assert.equal(soundstage.calls.removeButton.length, 0);
  assert.equal(soundstage.calls.moveButton.length, 0);
  assert.equal(soundstage.calls.removeAsset.length, 0);

  globalThis.game.user = { id: "player1", isGM: false };
  assert.equal((await app._onSfxSave()).error, "Permission denied");
  await app._onSfxDelete({}, "b1");
  assert.equal(soundstage.calls.removeButton.length, 0);
  globalThis.game.user = { id: "gm1", isGM: true };
});

test("Inspector save updates button presentation/tags; preview and favorites call managers", async () => {
  globalThis.game.user = { id: "gm1", isGM: true };
  const soundstage = richSoundstage();
  const app = new ConsoleUI(soundstage);
  await app.initialize();
  app._selectedButtonId = "b1";
  const values = {
    "[data-ss-inspector-label]": { value: "Big Hit" },
    "[data-ss-inspector-icon]": { value: "fa-burst" },
    "[data-ss-inspector-image]": { value: "worlds/x/hit2.png" },
    "[data-ss-inspector-color]": { value: "#00ff00" },
    "[data-ss-inspector-group]": { value: "g1" },
    "[data-ss-inspector-tags]": { value: "combat, impact, boss" }
  };
  app.element = { querySelector: (selector) => values[selector] ?? null, querySelectorAll: () => [] };

  const saved = await app._onSfxSave();
  assert.equal(saved.success, true);
  assert.equal(soundstage.calls.updateButton.length, 1);
  const [buttonId, patch] = soundstage.calls.updateButton[0];
  assert.equal(buttonId, "b1");
  assert.equal(patch.label, "Big Hit");
  assert.deepEqual(patch.presentation, { icon: "fa-burst", image: "worlds/x/hit2.png", color: "#00ff00" });
  assert.deepEqual(soundstage.calls.updateAsset[0], ["a1", { tags: ["combat", "impact", "boss"] }]);

  await app._onSfxPreview({}, { dataset: { buttonId: "b1" } });
  await app._onSfxPreview({}, { dataset: { assetId: "a1" } });
  assert.deepEqual(soundstage.calls.previewButton, ["b1"]);
  assert.deepEqual(soundstage.calls.previewAsset, ["a1"]);

  await app._onSfxFavorite({}, "b1");
  await app._onAssetFavorite({}, "a1");
  assert.equal(soundstage.calls.favoriteButton, "b1");
  assert.equal(soundstage.calls.favoriteAsset, "a1");

  globalThis.game.user = { id: "player1", isGM: false };
  await app._onSfxPreview({}, { dataset: { assetId: "a1" } });
  assert.deepEqual(soundstage.calls.previewAsset, ["a1"], "non-GM preview must be ignored");
});

test("reorder drop, move, delete and group creation persist through ImportManager", async () => {
  globalThis.game.user = { id: "gm1", isGM: true };
  const soundstage = richSoundstage();
  const app = new ConsoleUI(soundstage);
  await app.initialize();

  await app._reorderDroppedButton("b2", "b1", false);
  assert.deepEqual(soundstage.calls.reorder.at(-1), ["default", ["b2", "b1"]]);
  await app._onSfxMove({}, "b1", "up");
  assert.deepEqual(soundstage.calls.moveButton[0], ["b1", "up", "default"]);
  await app._onSfxDelete({}, "b1");
  assert.deepEqual(soundstage.calls.removeButton, ["b1"]);
  assert.equal(app._selectedButtonId, null);

  app.element = { ownerDocument:{defaultView:{prompt:()=>"Boss"}}, querySelector: () => ({ value: "Boss" }), querySelectorAll: () => [] };
  await app._onGroupCreate();
  assert.deepEqual(soundstage.calls.createGroup, [["default", "Boss"]]);

});

test("group rename/delete and image upload require GM role and call ImportManager", async () => {
  globalThis.game.user = { id: "gm1", isGM: true };
  const soundstage = richSoundstage();
  const calls = {
    renameGroup: [], deleteGroup: [], uploadButtonImage: []
  };
  soundstage.importManager = {
    ...soundstage.importManager,
    renameGroup: async (...args) => { calls.renameGroup.push(args); return { success: true, group: { id: args[1], name: args[2] } }; },
    deleteGroup: async (...args) => { calls.deleteGroup.push(args); return { success: true }; },
    uploadButtonImage: async (id, file) => { calls.uploadButtonImage.push([id, file.name]); return { success: true, imagePath: "worlds/w/soundstage/icon.png" }; }
  };
  const app = new ConsoleUI(soundstage);
  await app.initialize();
  app._selectedButtonId = "b1";
  app.element = {
    ownerDocument:{defaultView:{prompt:()=>"Renamed",confirm:()=>true}},
    querySelectorAll: () => []
  };

  game.user = game.users.get("player1");
  await app._onGroupRename({}, "g1");
  await app._onGroupDelete({}, "g1");
  const imageResult = await app._onSfxImageUpload({}, { files: [{ name: "icon.png", type: "image/png" }], value: "x" });
  assert.equal(calls.renameGroup.length, 0);
  assert.equal(calls.deleteGroup.length, 0);
  assert.equal(imageResult.success, false, "player must not upload");

  game.user = game.users.get("gm1");
  await app._onGroupRename({}, "g1");
  await app._onGroupDelete({}, "g1");
  const uploaded = await app._onSfxImageUpload({}, { files: [{ name: "icon.png", type: "image/png" }], value: "x" });
  assert.deepEqual(calls.renameGroup[0], ["default", "g1", "Renamed"]);
  assert.deepEqual(calls.deleteGroup[0], ["default", "g1"]);
  assert.deepEqual(calls.uploadButtonImage, [["b1", "icon.png"]]);
  assert.equal(uploaded.success, true);

  app._collapsedGroups.add("");
  await app._onGroupDelete({}, "g1");
  assert.equal(app._collapsedGroups.has(""), false);
});

test("_prepareContext projects ambience mixes, layers, transition and no monitors", async () => {
  globalThis.game.user = { id: "gm1", isGM: true };
  const sessionState = {
    mode: "soundstage",
    suspended: false,
    gmMixerState: { master: 1, sfx: 1, ambience: 1, music: 1, mute: false },
    boardState: { activeBoardId: "default" },
    layerState: {
      activeMixId: "m1",
      transitionMs: 1200,
      l1: { layerId: "l1", active: true, gain: 0.8, fadeIn: 1200, fadeOut: 1200 },
      l2: { layerId: "l2", active: false, gain: 0.3, fadeIn: 1200, fadeOut: 1200 }
    }
  };
  const catalog = {
    soundscapes: {},
    assets: {
      a1: { id: "a1", name: "Rain Audio", categories: ["ambience"], tags: [] },
      a2: { id: "a2", name: "Wind Audio", categories: ["ambience"], tags: [] }
    },
    ambientLayers: {
      l1: { id: "l1", assetId: "a1", name: "Rain", loopParams: { loop: true } },
      l2: { id: "l2", assetId: "a2", name: "Wind", loopParams: { loop: true } }
    },
    ambientMixes: {
      m1: { id: "m1", name: "Storm", links: { l1: { layerId: "l1", active: true, gain: 0.8 }, l2: { layerId: "l2", active: false, gain: 0.3 } } },
      m2: { id: "m2", name: "Camp", links: {} }
    }
  };
  const app = new ConsoleUI({
    sessionCoordinator: {
      getSessionState: () => sessionState,
      subscribeToPortraits: () => () => {},
      submitCommand: async (command) => ({ success: true, command })
    },
    worldStore: { getCatalog: () => catalog },
    library: {
      getAssets: () => Object.values(catalog.assets),
      getAllTags: () => [],
      getFavorites: () => [],
      getButtonFavorites: () => [],
      getAssetReferences: () => [],
      getSoundboard: () => null,
      getGroupsForBoard: () => [],
      getButtonsForBoard: () => [],
      getAsset: (id) => catalog.assets[id] ?? null,
      getMix: (id) => catalog.ambientMixes[id] ?? null
    },
    sfxManager: { getActiveVoices: () => [] },
    ambienceManager: {
      getLayerStates: () => ({
        l1: { state: "playing", error: null },
        l2: { state: "error", error: "Asset not found" }
      }),
      isPreviewing: (id) => id === "l1"
    }
  });
  await app.initialize();
  app._activeTab = "ambience";

  const context = await app._prepareContext({});
  assert.equal(context.activeAmbientMixId, "m1");
  assert.equal(context.selectedAmbientMix.name, "Storm");
  assert.deepEqual(context.ambientMixes.map((m) => m.id), ["m1", "m2"]);
  assert.equal(context.ambientMixes.find((m) => m.id === "m1").selected, true);
  assert.equal(context.ambientTransitionSeconds, "1.2");
  assert.equal(context.ambientTransitionPercent, 12);
  assert.equal(context.ambientDirty,false);
  assert.deepEqual(context.fadeOptions.map(o=>o.seconds),[0,1,1.2,3,5,10]);

  const rain = context.ambientLayers.find((l) => l.id === "l1");
  assert.equal(rain.active, true);
  assert.equal(rain.playing, true);
  assert.equal(rain.percent, 80);
  assert.equal(rain.inMix, true);
  assert.equal(rain.mixActive, true);
  assert.equal(rain.previewing, true);
  assert.equal(rain.assetName, "Rain Audio");

  const wind = context.ambientLayers.find((l) => l.id === "l2");
  assert.equal(wind.active, false);
  assert.equal(wind.error, true);
  assert.equal(wind.errorMessage, "Asset not found");
  assert.equal(wind.inMix, true);
  assert.equal(wind.mixActive, false);
  assert.equal(wind.percent, 30);

  app._activeTab = "sfx";
  assert.equal((await app._prepareContext({})).monitors, undefined);
});

test("ambience operational and structural actions enforce GM permissions and submit/persist correctly", async (t) => {
  globalThis.game.user = { id: "gm1", isGM: true };
  const submitted = [];
  const calls = { createAmbientLayer: [], removeAmbientLayer: [], createAmbientMix: [], updateAmbientMix: [], deleteAmbientMix: [], saveAmbientMix: [], preview: [] };
  const layerState = { activeMixId: "m1", transitionMs: 800, l1: { layerId: "l1", active: true, gain: 0.6 } };
  const soundstage = {
    sessionCoordinator: {
      getSessionState: () => ({ layerState }),
      subscribeToPortraits: () => () => {},
      submitCommand: async (command) => { submitted.push(command); return { success: true }; }
    },
    worldStore: { getCatalog: () => ({ soundscapes: {},ambientLayers:{l1:{id:"l1"}} }) },
    library: {
      getAssets: () => [], getAllTags: () => [], getFavorites: () => [], getButtonFavorites: () => [],
      getAssetReferences: () => [], getSoundboard: () => null, getGroupsForBoard: () => [], getButtonsForBoard: () => [],
      getMix: () => ({ id: "m1", name: "Storm", links: { l1: { layerId: "l1", active: true, gain: 0.6, fadeIn: 100, fadeOut: 100 } } })
    },
    sfxManager: { getActiveVoices: () => [] },
    ambienceManager: {
      getLayerStates: () => ({}),
      previewLayer: async (id) => { calls.preview.push(id); return { success: true }; }
    },
    importManager: {
      async batch(fn) { return fn(this); },
      createAmbientLayer: async (...args) => { calls.createAmbientLayer.push(args); return { success: true, layerId: "l9", layer: { id: "l9", name: "L9" } }; },
      removeAmbientLayer: async (id) => { calls.removeAmbientLayer.push(id); return { success: true }; },
      createAmbientMix: async (...args) => { calls.createAmbientMix.push(args); return { success: true, mixId: "m9", mix: { id: "m9", name: args[0] } }; },
      updateAmbientMix: async (...args) => { calls.updateAmbientMix.push(args); return { success: true }; },
      deleteAmbientMix: async (id) => { calls.deleteAmbientMix.push(id); return { success: true }; },
      saveAmbientMix: async (...args) => { calls.saveAmbientMix.push(args); return { success: true }; }
    }
  };
  const app = new ConsoleUI(soundstage);
  await app.initialize();
  app.element = {
    ownerDocument: {defaultView:{confirm:()=>true,prompt:key=>key.includes("NewMix")?"New Mix":"Renamed"}},
    querySelector:()=>null,
    querySelectorAll: () => []
  };

  await app._onAmbienceToggle({}, "l1", "false");
  await app._onAmbienceMixChange("m1");
  await app._onAmbienceTransitionChange("2.5");
  assert.deepEqual(submitted.map((c) => c.type), ["setLayerActive", "applyMix", "setAmbienceTransition"]);
  assert.equal(submitted[0].active, false);
  assert.equal(submitted[2].transitionMs, 2500);
  game.user = game.users.get("player1");
  assert.equal((await app._onAmbienceMixSave()).error, "Permission denied");
  await app._onAmbienceLayerAdd({}, "a1");
  await app._onAmbienceLayerDelete({}, "l1");
  await app._onAmbienceMixCreate();
  await app._onAmbienceMixRename();
  await app._onAmbienceMixDelete();
  await app._onAmbienceLinkToggle({}, "l1", false);
  assert.equal(calls.createAmbientLayer.length, 0);
  assert.equal(calls.saveAmbientMix.length, 0);

  game.user = game.users.get("gm1");
  const input = { value: "0.25", dataset: { layerId: "l1" }, style: { setProperty() {} }, closest: () => null, ownerDocument: { activeElement: null } };
  app._onAmbienceGainInput(input, "l1");
  assert.equal(app._layerDragId, "l1");
  await app._onAmbienceGainCommit(input, "l1");
  assert.equal(app._layerDragId, null);
  assert.equal(submitted.at(-1).type, "setLayerGain");
  assert.equal(submitted.at(-1).gain, 0.25);

  const save = await app._onAmbienceMixSave();
  assert.equal(save.success, true);
  assert.equal(calls.saveAmbientMix[0][0], "m1");
  assert.equal(calls.saveAmbientMix[0][1].l1.gain, 0.6);

  await app._onAmbienceLayerAdd({}, "a1");
  await app._onAmbienceLayerDelete({}, "l1");
  const api = foundry.applications.api;
  const previousDialog = api.DialogV2;
  t.after(() => { api.DialogV2 = previousDialog; });
  api.DialogV2 = { prompt: async () => null };
  await app._onAmbienceMixCreate();
  assert.equal(calls.createAmbientMix.length, 0);
  api.DialogV2.prompt = async ({ ok }) => ok.callback(null, {
    form: { elements: { ambientMixName: { value: " New Mix " } } }
  });
  await app._onAmbienceMixCreate();
  await app._onAmbienceMixRename();
  await app._onAmbienceLinkToggle({}, "l1", false);
  await app._onAmbienceLinkToggle({}, "l1", true);
  await app._onAmbienceMixDelete();
  await app._onAmbiencePreview({}, "l1");
  assert.deepEqual(calls.createAmbientLayer, [["a1"]]);
  assert.deepEqual(calls.removeAmbientLayer, ["l1"]);
  assert.deepEqual(calls.createAmbientMix, [["New Mix"]]);
  assert.equal(calls.updateAmbientMix.length, 1);
  assert.equal(calls.updateAmbientMix[0][1].name, "Renamed");
  assert.deepEqual(submitted.filter(c=>c.type==="editAmbience").map(c=>c.operation),["add","remove","remove","add","free"]);
  assert.equal(calls.saveAmbientMix.length, 1);
  await app._onAmbienceMixCreate("snapshot");
  assert.equal(calls.saveAmbientMix[1][0],"m9");
  assert.equal(calls.saveAmbientMix[1][1].l1.gain, 0.6);
  assert.deepEqual(calls.deleteAmbientMix, ["m1"]);
  assert.deepEqual(calls.preview, ["l1"]);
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
  await app._onLibraryToggle();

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

test("Music context projects playlists/tracks/queue and music actions submit session commands", async () => {
  globalThis.game.user = { id: "gm1", isGM: true };
  const submitted = [];
  const calls = {
    addPlaylistEntry: [], removePlaylistEntry: [], movePlaylistEntry: [],
    createPlaylist: [], updatePlaylist: [], deletePlaylist: [], importNativePlaylist: []
  };
  const assets = {
    a1: { id: "a1", name: "Intro", duration: null, categories: ["music"], tags: [] },
    a2: { id: "a2", name: "Chase", duration: null, categories: ["music"], tags: [] },
    a3: { id: "a3", name: "Boss", duration: 60, categories: ["music"], tags: [] }
  };
  const catalog = {
    soundscapes: {},
    assets,
    playlists: {
      p1: { id: "p1", name: "Main", entryOrder: ["e1", "e2"], nativeSourceId: null },
      p2: { id: "p2", name: "Battle", entryOrder: [], nativeSourceId: null }
    },
    playlistEntries: {
      e1: { id: "e1", assetId: "a1", label: "Intro" },
      e2: { id: "e2", assetId: "a2", label: "Chase" }
    }
  };
  const sessionState = {
    mode: "soundstage",
    suspended: false,
    gmMixerState: { master: 1, sfx: 1, ambience: 1, music: 1, mute: false },
    boardState: { activeBoardId: "default" },
    transportState: {
      playlistId: "p1",
      entryId: "e1",
      assetId: "a1",
      occurrenceId: "occ-1",
      state: "playing",
      position: 15,
      duration: 125,
      shuffle: false,
      repeat: "all",
      override: false,
      explicitQueue: [{ entryId: "e2", assetId: "a2", occurrenceId: "q1" }]
    }
  };
  const app = new ConsoleUI({
    sessionCoordinator: {
      getSessionState: () => sessionState,
      subscribeToPortraits: () => () => {},
      submitCommand: async (command) => { submitted.push(command); return { success: true }; }
    },
    worldStore: { getCatalog: () => catalog },
    library: {
      getAssets: () => [],
      getPlaylistEntries: (id) => (catalog.playlists[id]?.entryOrder ?? [])
        .map((entryId) => catalog.playlistEntries[entryId]).filter(Boolean),
      getAsset: (id) => assets[id] ?? null,
      getSoundboard: () => null,
      getButtonsForBoard: () => [],
      getGroupsForBoard: () => [],
      getButton: () => null
    },
    sfxManager: { getActiveVoices: () => [] },
    musicManager: { getState: () => ({}) },
    importManager: {
      addPlaylistEntry: async (...args) => { calls.addPlaylistEntry.push(args); return { success: true }; },
      removePlaylistEntry: async (...args) => { calls.removePlaylistEntry.push(args); return { success: true }; },
      movePlaylistEntry: async (...args) => { calls.movePlaylistEntry.push(args); return { success: true }; },
      async batch(edit) { return edit(this); },
      createPlaylist: async (...args) => {
        calls.createPlaylist.push(args);
        return { success: true, playlistId: "p3", playlist: { id: "p3", name: args[0] } };
      },
      updatePlaylist: async (...args) => { calls.updatePlaylist.push(args); return { success: true, playlist: { ...catalog.playlists.p1, name: args[1].name } }; },
      deletePlaylist: async (...args) => { calls.deletePlaylist.push(args); return { success: true }; },
      importNativePlaylist: async (...args) => {
        calls.importNativePlaylist.push(args);
        return { status: "registered", assetId: "p3" };
      }
    }
  });
  await app.initialize();
  app._activeTab = "music";

  let context = await app._prepareContext({});
  assert.deepEqual(context.musicPlaylists.map((p) => p.id), ["p2", "p1"]);
  assert.equal(context.selectedMusicPlaylist.id, "p1");
  assert.deepEqual(context.musicEntries.map((entry) => entry.id), ["e1", "e2"]);
  assert.equal(context.musicEntries[0].current, true);
  assert.deepEqual(context.musicEntries.map(entry => entry.index), [1, 2]);
  assert.equal(context.musicQueue.length, 1);
  assert.equal(context.musicQueue[0].label, "Chase");
  assert.equal(context.musicTimeText, "0:15");
  assert.equal(context.musicDurationText, "2:05");
  assert.deepEqual(context.musicEntries.map(e => e.durationText), ["2:05", "--:--"]);
  assert.equal(context.musicProgress, 12);
  assert.equal(context.musicPlaying, true);
  assert.equal(context.musicRepeat, "all");
  assert.equal(context.musicRepeatLabel, "SOUNDSTAGE.RepeatAll");

  app._musicSearch = "chase";
  context = await app._prepareContext({});
  assert.deepEqual(context.musicEntries.filter(entry => !entry.hidden).map(entry => entry.id), ["e2"]);
  app._musicSearch = "";

  await app._onPlayMusic();
  await app._onShuffleMusic();
  await app._onRepeatMusic();
  await app._onMusicPlayEntry({}, "e2", "p1");
  await app._onMusicEntryQueue({}, "e2");
  await app._onMusicQueueRemove({}, "q1");
  await app._onMusicPlaylistChange("p2");
  assert.deepEqual(submitted.map((c) => c.type), [
    "playMusic", "setMusicShuffle", "setMusicRepeat", "playMusicEntry",
    "enqueueMusicEntry", "removeQueuedMusic"
  ]);
  assert.equal(submitted[1].enabled, true);
  assert.equal(submitted[2].mode, "none", "repeat cycles all -> none");
  assert.equal(submitted[3].playlistId, "p1");
  assert.equal(submitted[3].entryId, "e2");
  assert.equal(app._editPlaylist, "p2");

  game.user = game.users.get("player1");
  assert.equal((await app._onMusicEntryAdd({}, "a1")).error, "Permission denied");
  assert.equal(calls.addPlaylistEntry.length, 0);

  game.user = game.users.get("gm1");
  app.element = {
    querySelector: (selector) => {
      if (selector === "[data-ss-music-new]") return { value: "New List" };
      if (selector === "[data-ss-music-name]") return { value: "Renamed" };
      if (selector === "[data-ss-music-native]") return { value: "native-1" };
      return null;
    }
  };
  app._musicSearch = "";
  await app._onMusicEntryAdd({}, "a1");
  await app._onMusicEntryRemove({}, "e2");
  await app._onMusicEntryMove({}, "e1", "down");
  app._musicSearch = "old";
  app.rendered = true;
  const renders = [];
  app.render = options => renders.push(options);
  await app._onMusicPlaylistCreate();
  assert.equal(app._musicSearch, "");
  assert.equal(settingsStore.get("soundstage.userLayout").musicPlaylistId, "p3");
  assert.equal(renders.at(-1).force, true);
  await app._onMusicPlaylistRename();
  app.element.ownerDocument = { defaultView: { confirm: () => false } };
  await app._onMusicPlaylistDelete();
  assert.equal(calls.deletePlaylist.length, 0);
  app.element.ownerDocument.defaultView.confirm = () => true;
  await app._onMusicPlaylistDelete();
  assert.equal(app._editPlaylist, "p1");
  assert.equal(settingsStore.get("soundstage.userLayout").musicPlaylistId, "p1");
  await app._onMusicImportNative();
  assert.deepEqual(calls.addPlaylistEntry, [["p2", "a1"]]);
  assert.deepEqual(calls.removePlaylistEntry, [["p2", "e2"]]);
  assert.deepEqual(calls.movePlaylistEntry, [["p2", "e1", "down"]]);
  assert.deepEqual(calls.createPlaylist, [["New List"]]);
  assert.deepEqual(calls.updatePlaylist, [["p3", { name: "Renamed" }]]);
  assert.deepEqual(calls.deletePlaylist, [["p3"]]);
  assert.deepEqual(calls.importNativePlaylist, [["native-1"]]);
});
