import test from "node:test";
import assert from "node:assert/strict";

import { installFakeFoundry } from "./helpers/fake-foundry.mjs";

const { settingsStore } = installFakeFoundry();
globalThis.CONST = { AUDIO_FILE_EXTENSIONS: { ogg: "audio/ogg" } };
settingsStore.set("soundstage.userLayout", {
  consoleWidth: 900,
  consoleHeight: 600,
  consoleX: null,
  consoleY: null,
  activeTab: "sfx"
});

const { ConsoleUI } = await import("../src/ui/console.mjs");

test("opening the collection keeps one console and never submits a transport command", async () => {
  game.user = { id: "gm1", isGM: true };
  const app = new ConsoleUI(collectionSoundstage());
  app.soundstage.sessionCoordinator.submitCommand = () => assert.fail("unexpected command");
  assert.equal((await app._prepareContext({})).libraryOpen, false);
  await app._onLibraryToggle();
  assert.equal((await app._prepareContext({})).libraryOpen, true);
  assert.ok(app._configureRenderParts({}).root.template.endsWith("console.hbs"));
  assert.equal(app._canEdit(), true);
  game.user = { id: "player1", isGM: false };
  assert.equal((await app._prepareContext({})).libraryOpen, false);
  game.user = { id: "gm1", isGM: true };
});

function collectionSoundstage(overrides = {}) {
  globalThis.game.user = { id: "gm1", isGM: true };
  const sessionState = {
    mode: "soundstage",
    suspended: false,
    gmMixerState: { master: 1, sfx: 1, ambience: 1, music: 1, mute: false },
    boardState: { activeBoardId: "default" }
  };
  const catalog = {
    soundscapes: {},
    folders: {
      f1: { id: "f1", name: "Combat", parentId: null, sortOrder: 1 },
      f2: { id: "f2", name: "Weather", parentId: "f1", sortOrder: 1 },
      f3: { id: "f3", name: "Camp", parentId: null, sortOrder: 2 }
    },
    assets: {
      a1: { id: "a1", name: "Sword Hit", folderId: "f1", categories: ["sfx"], tags: ["combat"], origin: "upload", ownership: "managed", locator: "worlds/test-world/soundstage/sword.ogg" },
      a2: { id: "a2", name: "Wind Loop", folderId: null, categories: ["ambience"], tags: ["calm"], origin: "upload", ownership: "managed", locator: "worlds/test-world/soundstage/wind.ogg" },
      a3: { id: "a3", name: "Battle Theme", folderId: "f1", categories: ["music"], tags: ["combat"], origin: "native", ownership: "native", locator: "sounds/battle.ogg" }
    },
    sfxButtons: {},
    ambientLayers: {},
    ambientMixes: {},
    playlists: {},
    playlistEntries: {}
  };
  const filtersSeen = [];
  const calls = {
    createFolder: [], renameFolder: [], moveFolder: [], moveAsset: [],
    updateAsset: [], removeAsset: [], importFiles: [], importUrl: []
  };
  const library = {
    getFolderTree: () => [{
      id: "f1", name: "Combat", parentId: null, sortOrder: 1,
      children: [{ id: "f2", name: "Weather", parentId: "f1", sortOrder: 1, children: [] }]
    }, { id: "f3", name: "Camp", parentId: null, sortOrder: 2, children: [] }],
    getFolderDescendantIds: (folderId) => new Set(folderId === "f1" ? ["f2"] : []),
    getAssets: (filters = {}) => {
      filtersSeen.push(filters);
      return Object.values(catalog.assets).filter((asset) => {
        if (filters.folderId && asset.folderId !== filters.folderId) return false;
        if (filters.categories?.length && !filters.categories.some((category) => asset.categories?.includes(category))) return false;
        if (filters.query) {
          const query = filters.query.toLowerCase();
          if (!asset.name.toLowerCase().includes(query) && !asset.tags.some((tag) => tag.includes(query))) return false;
        }
        return true;
      });
    },
    getAsset: (id) => catalog.assets[id] ?? null,
    getAllTags: () => ["calm", "combat"],
    getFavorites: () => ["a1"],
    getButtonFavorites: () => [],
    getAssetReferences: (id) => (id === "a1" ? ["button:b1"] : []),
    getAssetReferenceLabels: (id) => (id === "a1" ? ["button:Sword (b1)"] : []),
    getSoundboard: () => null,
    getGroupsForBoard: () => [],
    getButtonsForBoard: () => [],
    getButton: () => null,
    getMix: () => null
  };
  const soundstage = {
    sessionCoordinator: {
      getSessionState: () => sessionState,
      subscribeToPortraits: () => () => {},
      submitCommand: async (command) => ({ success: true, command })
    },
    worldStore: { getCatalog: () => catalog },
    library,
    sfxManager: { getActiveVoices: () => [] },
    ambienceManager: { getLayerStates: () => ({}), isPreviewing: () => false },
    importManager: {
      createFolder: async (...args) => { calls.createFolder.push(args); return { success: true, folderId: "f9", folder: { id: "f9", name: args[0] } }; },
      renameFolder: async (...args) => { calls.renameFolder.push(args); return { success: true, folder: { id: args[0], name: args[1] } }; },
      moveFolder: async (...args) => { calls.moveFolder.push(args); return { success: true }; },
      moveAsset: async (...args) => { calls.moveAsset.push(args); return { success: true, fileMoved: false }; },
      updateAsset: async (...args) => { calls.updateAsset.push(args); return { success: true }; },
      removeAsset: async (...args) => { calls.removeAsset.push(args); return { success: true, fileDeleted: false }; },
      batch: fn => fn(soundstage.importManager, catalog),
      addAssetToSoundboard: async () => ({ success: true }),
      importFiles: async (...args) => {
        catalog.assets.a9 = { id: "a9" };
        calls.importFiles.push(args);
        return [
          { itemId: "ok.ogg", status: "registered", assetId: "a9" },
          { itemId: "bad.ogg", status: "failed", error: "Upload failed" }
        ];
      },
      importUrl: async (...args) => { catalog.assets.a10 = { id: "a10" }; calls.importUrl.push(args); return { itemId: args[0], status: "registered", assetId: "a10" }; }
    },
    filtersSeen,
    calls,
    catalog,
    ...overrides
  };
  return soundstage;
}

test("Collection context projects folders, folder/category filters, global search, Inspector details and import feedback", async () => {
  const soundstage = collectionSoundstage();
  const app = new ConsoleUI(soundstage);
  await app.initialize();
  await app._onLibraryToggle();

  app._folderFilter = "f1";
  app._selectedAssetId = "a1";
  app._importResults = [
    { itemId: "ok.ogg", status: "registered", error: "" },
    { itemId: "bad.ogg", status: "failed", error: "Upload failed" }
  ];

  let context = await app._prepareContext({});
  assert.equal(context.libraryOpen, true);
  assert.equal(context.showGridEdit, true);
  assert.deepEqual(context.folders.map((folder) => [folder.id, folder.depth]), [["f1", 0], ["f2", 1], ["f3", 0]]);
  assert.equal(context.folders.find((folder) => folder.id === "f1").selected, true);
  const f1Parents = context.folders.find((folder) => folder.id === "f1").parentOptions.map((option) => option.id);
  assert.deepEqual(f1Parents, ["", "f3"], "self and descendants are excluded as folder parents");
  assert.equal(context.folderFilter, "f1");
  assert.equal(context.folderFilterName, "Combat");
  assert.deepEqual(context.libraryAssets.map((asset) => asset.id), ["a1", "a3"]);
  assert.equal(context.libraryAssets[0].folderName, "Combat");
  assert.equal(context.libraryAssets[0].selected, true);
  assert.equal(context.selectedAsset.name, "Sword Hit");
  assert.equal(context.selectedAsset.hasReferences, true);
  assert.deepEqual(context.selectedAsset.references, ["button:Sword (b1)"]);
  assert.deepEqual(context.selectedAsset.categoryOptions.map((category) => [category.id, category.checked]), [["sfx", true], ["ambience", false], ["music", false]]);
  assert.equal(context.assetFolderOptions.find((option) => option.id === "f1").selected, true);
  assert.equal(context.importResults[0].ok, true);
  assert.equal(context.importResults[1].failed, true);
  assert.equal(context.importResults[1].message, "Upload failed");

  // Category filter narrows while browsing.
  app._folderFilter = null;
  app._assetCategoryFilter = "music";
  context = await app._prepareContext({});
  assert.deepEqual(context.libraryAssets.map((asset) => asset.id), ["a3"]);

  // Global search ignores folder and channel filters (searches SFX, Ambience and Music together).
  app._folderFilter = "f1";
  app._assetCategoryFilter = "sfx";
  app._searchQuery = "wind";
  context = await app._prepareContext({});
  assert.deepEqual(context.libraryAssets.map((asset) => asset.id), ["a2"]);
  const searchFilters = soundstage.filtersSeen.at(-1);
  assert.equal(searchFilters.folderId, undefined);
  assert.equal(searchFilters.categories, undefined);
});

test("Collection actions prepare SFX/Ambience/Music, organize folders/assets and report per-item imports", async () => {
  const soundstage = collectionSoundstage();
  const app = new ConsoleUI(soundstage);
  await app.initialize();
  await app._onLibraryToggle();

  // Folder create selects the new folder; rename and parent move use ImportManager.
  app.element = { querySelector: (selector) => (selector === "[data-ss-folder-new]" ? { value: "Boss" } : null), querySelectorAll: () => [] };
  await app._onFolderCreate();
  assert.deepEqual(soundstage.calls.createFolder, [["Boss", null]]);
  assert.equal(app._folderFilter, "f9");

  app.element = { querySelector: (selector) => (selector.includes("rename-input") ? { value: "Battle" } : null), querySelectorAll: () => [] };
  await app._onFolderRename({}, "f1");
  assert.deepEqual(soundstage.calls.renameFolder[0], ["f1", "Battle"]);

  await app._onFolderParentChange({ dataset: { folderId: "f2" }, value: "f3" });
  assert.deepEqual(soundstage.calls.moveFolder[0], ["f2", "f3"]);

  await app._onFolderSelect({}, "f1");
  assert.equal(app._folderFilter, "f1");

  // Asset selection opens the Inspector; save updates name/tags/folder/categories logically.
  await app._onAssetSelect({}, "a1");
  assert.equal(app._selectedAssetId, "a1");
  app.element = {
    querySelector: (selector) => ({
      "[data-ss-asset-name]": { value: "Sword Slash" },
      "[data-ss-asset-tags]": { value: "combat, metal" },
      "[data-ss-asset-folder]": { value: "f2" }
    })[selector] ?? null,
    querySelectorAll: () => [{ value: "sfx", checked: true }, { value: "ambience", checked: false }, { value: "music", checked: true }]
  };
  await app._onAssetSave();
  assert.deepEqual(soundstage.calls.updateAsset[0], ["a1", {
    name: "Sword Slash", tags: ["combat", "metal"], folderId: "f2", categories: ["sfx", "music"]
  }]);

  // File import targets the selected folder and records individual success/failure feedback.
  app._folderFilter = "f1";
  app._importResults = [];
  const importInput = { files: [{ name: "ok.ogg" }, { name: "bad.ogg" }], value: "x" };
  await app._onImportFiles({}, importInput);
  assert.equal(soundstage.calls.importFiles[0][1], "f1");
  assert.equal(importInput.value, "");
  assert.equal(app._importResults.length, 2);
  assert.equal(app._importResults[1].status, "failed");

  // Recursive folder input keeps the relative paths supplied by the browser.
  const folderInput = { files: [{ name: "rain.ogg", webkitRelativePath: "Weather/rain.ogg" }], value: "y" };
  await app._onImportFolder({}, folderInput);
  assert.equal(soundstage.calls.importFiles.at(-1)[0][0].webkitRelativePath, "Weather/rain.ogg");

  // URL import records its result and clears the field on success.
  const urlInput = { value: "https://example.invalid/song.mp3" };
  app.element = { querySelector: (selector) => (selector === "[data-ss-import-url]" ? urlInput : null), querySelectorAll: () => [] };
  const urlResult = await app._onImportUrl();
  assert.equal(urlResult.status, "registered");
  assert.equal(soundstage.calls.importUrl[0][1].folderId, "f1");
  assert.equal(urlInput.value, "");

  // Dragging an asset onto a folder moves it logically (never moves/copies a file).
  await app._moveAssetToFolder("a1", "f2");
  assert.deepEqual(soundstage.calls.moveAsset[0], ["a1", "f2"]);

  // Removing a free asset clears the selection.
  app._selectedAssetId = "a2";
  await app._onAssetDelete({}, "a2");
  assert.equal(app._selectedAssetId, null);
  assert.deepEqual(soundstage.calls.removeAsset, [["a2"]]);
});

test("Collection structural actions are denied for non-GM, even in Collection Mode", async () => {
  const soundstage = collectionSoundstage();
  const app = new ConsoleUI(soundstage);
  await app.initialize();
  await app._onLibraryToggle();
  globalThis.game.user = { id: "player1", isGM: false };

  app._folderFilter = "f1";
  app._selectedAssetId = "a1";
  app.element = { querySelector: () => ({ value: "Hack" }), querySelectorAll: () => [] };
  assert.equal((await app._onFolderCreate()).error, "Permission denied");
  await app._onFolderRename({}, "f1");
  await app._onFolderParentChange({ dataset: { folderId: "f1" }, value: "f3" });
  await app._onAssetSelect({}, "a1");
  assert.equal(app._selectedAssetId, "a1", "player selection ignored");
  assert.equal((await app._onAssetSave()).error, "Permission denied");
  await app._onAssetDelete({}, "a1");
  assert.equal((await app._moveAssetToFolder("a1", "f2")).error, "Permission denied");
  assert.deepEqual(soundstage.calls.createFolder, []);
  assert.deepEqual(soundstage.calls.renameFolder, []);
  assert.deepEqual(soundstage.calls.moveFolder, []);
  assert.deepEqual(soundstage.calls.updateAsset, []);
  assert.deepEqual(soundstage.calls.removeAsset, []);
  assert.deepEqual(soundstage.calls.moveAsset, []);

  globalThis.game.user = { id: "gm1", isGM: true };
});

test("Drag & drop collects recursive folder entries and routes drops to import or folder move", async () => {
  const soundstage = collectionSoundstage();
  const app = new ConsoleUI(soundstage);
  await app.initialize();
  await app._onLibraryToggle();

  const fileEntry = (name) => ({
    isFile: true,
    isDirectory: false,
    name,
    file: (resolve) => resolve({ name, size: 1, type: "audio/ogg" })
  });
  const dirEntry = (name, batches) => ({
    isFile: false,
    isDirectory: true,
    name,
    createReader() {
      let index = 0;
      return { readEntries: (resolve) => resolve(batches[index++] ?? []) };
    }
  });
  const weather = dirEntry("Weather", [[dirEntry("Storm", [[fileEntry("rain.ogg")]])], [fileEntry("wind.ogg")]]);
  const files = await app._collectDroppedFiles({
    items: [{ webkitGetAsEntry: () => weather }]
  });
  assert.deepEqual(files.map((file) => file.relativePath), ["Weather/Storm/rain.ogg", "Weather/wind.ogg"]);

  const zone = {
    dataset: {},
    classList: { add() {}, remove() {} },
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
    async dispatch(type, event) {
      for (const fn of this.listeners[type] ?? []) await fn(event);
    }
  };
  app._importResults = [];
  app._bindAudioDropZone(zone, { folderId: "f2" });
  await zone.dispatch("drop", {
    preventDefault() {},
    stopPropagation() {},
    dataTransfer: { types: ["Files"], files: [{ name: "drop.ogg" }], items: [] }
  });
  assert.equal(soundstage.calls.importFiles[0][1], "f2");
  assert.equal(app._importResults.length, 2);

  await zone.dispatch("drop", {
    preventDefault() {},
    stopPropagation() {},
    dataTransfer: { types: ["application/x-soundstage-asset"], getData: () => "a1", files: [], items: [] }
  });
  assert.deepEqual(soundstage.calls.moveAsset[0], ["a1", "f2"]);
});

test("channel drops reuse assets, pin the playlist and skip failed or unsupported files", async (t) => {
  const previous = globalThis.CONST;
  globalThis.CONST = { AUDIO_FILE_EXTENSIONS: { ogg: "audio/ogg" } };
  t.after(() => { globalThis.CONST = previous; });
  const soundstage = collectionSoundstage();
  const app = new ConsoleUI(soundstage);
  const added = [];
  soundstage.importManager.batch = fn => fn(soundstage.importManager, soundstage.catalog);
  soundstage.catalog.assets.a9 = { id: "a9" };
  soundstage.importManager.createAmbientLayer = async id => {
    added.push(["layer", id]);
    return { success: true };
  };
  soundstage.importManager.addPlaylistEntry = async (playlist, id) => {
    added.push([playlist, id]);
    return { success: true };
  };
  function target(channel) {
    const listeners = {};
    app._bindAudioDropZone({
      classList: { add() {}, remove() {} },
      addEventListener(type, fn) { listeners[type] = fn; }
    }, { channel });
    return dataTransfer => listeners.drop({ dataTransfer, preventDefault() {}, stopPropagation() {} });
  }
  const music = target("music");
  const ambience = target("ambience");
  const asset = { types: ["application/x-soundstage-asset"], getData: () => "a1" };
  const files = { types: ["Files"], files: [{ name: "ok.OGG" }, { name: "bad.ogg" }, { name: "notes.txt" }] };
  const state = soundstage.sessionCoordinator.getSessionState();
  state.transportState = { playlistId: "p1" };
  await music(files);
  assert.equal(soundstage.calls.importFiles.length, 0);
  soundstage.catalog.playlists.p1 = { id: "p1" };
  soundstage.catalog.playlists.p2 = { id: "p2" };
  const importing = music(files);
  state.transportState.playlistId = "p2";
  await importing;
  assert.deepEqual(soundstage.calls.importFiles[0][0], files.files.slice(0, 2));
  assert.deepEqual(soundstage.calls.importFiles[0][2].categories, ["music"]);
  assert.equal(app._importResults.filter(r => r.status === "failed").length, 2);
  await ambience(files);
  assert.deepEqual(soundstage.calls.importFiles[1][2].categories, ["ambience"]);
  await ambience(asset);
  await music(asset);
  await music({ types: ["text/plain"], getData: () => "entry" });
  game.user.isGM = false;
  await ambience(files);
  await music(asset);
  game.user.isGM = true;
  assert.equal(soundstage.calls.importFiles.length, 2);
  assert.deepEqual(soundstage.calls.moveAsset, []);
  assert.deepEqual(added, [["p1", "a9"], ["layer", "a9"], ["layer", "a1"], ["p1", "a1"]]);
});
