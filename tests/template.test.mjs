import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

// Optional check against the Handlebars build shipped with the local Foundry installation.
const foundryHandlebars = "/home/crw/Downloads/FoundryVTT-Linux-14.371/resources/app/node_modules/handlebars";
const hasHandlebars = existsSync(foundryHandlebars);

const PARTIALS = ["brandbar", "director", "sfx-panel", "sfx-inspector", "ambience-panel", "music-panel"];

function registerPartials(Handlebars) {
  for (const name of PARTIALS) {
    const source = readFileSync(new URL(`../templates/partials/${name}.hbs`, import.meta.url), "utf8");
    const id = `modules/soundstage/templates/partials/${name}.hbs`;
    Handlebars.registerPartial(id, Handlebars.compile(source, { preventIndent: true }));
  }
}

function renderTemplate(file, context) {
  const require = createRequire(`${foundryHandlebars}/`);
  const Handlebars = require(foundryHandlebars);
  Handlebars.registerHelper("localize", (key) => key);
  registerPartials(Handlebars);
  const source = readFileSync(new URL(file, import.meta.url), "utf8");
  return Handlebars.compile(source, { preventIndent: true })(context);
}

function renderConsole(context) {
  return renderTemplate("../templates/console.hbs", context);
}

function renderStudio(context) {
  return renderTemplate("../templates/studio.hbs", context);
}

function baseContext() {
  return {
    tabs: [
      { id: "sfx", label: "SFX", icon: "fa-solid fa-bolt", active: true },
      { id: "ambience", label: "Ambience", icon: "fa-solid fa-cloud", active: false },
      { id: "music", label: "Music", icon: "fa-solid fa-music", active: false }
    ],
    activeTab: "sfx",
    activeSfx: true,
    activeAmbience: false,
    activeMusic: false,
    mode: "soundstage",
    isNative: false,
    suspended: false,
    musicOverride: false,
    activeSoundscapeId: null,
    soundscapes: [],
    gmMixer: { master: 1, sfx: 1, ambience: 1, music: 1, mute: false },
    mixerChannels: [
      { id: "master", label: "Master", value: 1, percent: 100, muted: false },
      { id: "sfx", label: "SFX", value: 1, percent: 100, muted: false },
      { id: "ambience", label: "Ambience", value: 1, percent: 100, muted: false },
      { id: "music", label: "Music", value: 1, percent: 100, muted: false }
    ],
    boardId: "default",
    libraryAssets: [{ id: "a1", name: "Rain", category: "sfx", tags: [] }],
    sfxButtons: [{ id: "b1", label: "Rain", playing: true, instances: 1 }],
    searchQuery: "",
    monitors: [{ id: "ambience", label: "Ambience" }, { id: "music", label: "Music" }],
    editUnlocked: false,
    userIsGM: true
  };
}

test("console.hbs renders the three tabs, library and soundboard controls", { skip: !hasHandlebars }, () => {
  const html = renderConsole(baseContext());

  assert.equal((html.match(/class="ss-tab-btn/g) || []).length, 3);
  assert.ok(html.includes('data-tab="sfx"'));
  assert.ok(html.includes('data-tab="ambience"'));
  assert.ok(html.includes('data-tab="music"'));
  assert.ok(html.includes('data-action="sfxTrigger"'));
  assert.ok(html.includes('data-action="sfxStop"'));
  assert.ok(html.includes('data-action="sfxAdd"'));
  assert.ok(html.includes("data-ss-import"));
  assert.ok(html.includes("Rain"));
  assert.equal(html.includes("{{"), false);
  // Root part: the template root is discarded by Foundry; the layout wrapper must be its single child.
  assert.ok(html.startsWith("<section class=\"ss-part-root\">"));
  assert.equal((html.match(/class="soundstage soundstage-console"/g) || []).length, 1);
  // No duplicate native window controls (close / minimize) in the console header.
  assert.equal(html.includes("data-action=\"minimize\""), false);
  assert.equal(html.includes("data-ss-console-close"), false);
});

test("console.hbs renders SFX inspector, personalization, favorites and filters when edit is unlocked", { skip: !hasHandlebars }, () => {
  const context = {
    ...baseContext(),
    showGridEdit: true,
    showInspector: true,
    buttonSearch: "hit",
    buttonGroups: [{ id: "g1", name: "Combat", selected: false }],
    buttonGroupOptions: [
      { id: "", name: "All groups", selected: true },
      { id: "__none__", name: "No group", selected: false },
      { id: "g1", name: "Combat", selected: false }
    ],
    buttonFavoritesOnly: false,
    iconOptions: [{ id: "", label: "Default", selected: false }, { id: "fa-burst", label: "burst", selected: true }],
    inspectorGroupOptions: [{ id: "", name: "No group", selected: false }, { id: "g1", name: "Combat", selected: true }],
    selectedButton: {
      id: "b1", label: "Dramatic Hit", assetName: "Rain", icon: "fa-burst",
      image: "worlds/w/soundstage/hit.png", color: "#12ab34", groupId: "g1",
      tagsText: "combat, impact", favorite: true, isPreviewActive: false,
      canMoveUp: false, canMoveDown: true
    },
    libraryTagOptions: [{ id: "combat", name: "combat", selected: false }],
    assetFavoritesOnly: false,
    hasAnyButtons: true,
    libraryAssets: [{ id: "a1", name: "Rain", category: "sfx", tags: ["combat"], tagsText: "combat", favorite: true, referenceCount: 1 }],
    sfxButtons: [{
      id: "b1", label: "Dramatic Hit", glyph: "fa-burst", image: "worlds/w/soundstage/hit.png",
      color: "#12ab34", accent: "#12ab34", favorite: true, playing: true, instances: 2,
      multiple: true, selected: true, canMoveUp: true, canMoveDown: false
    }]
  };
  const html = renderConsole(context);

  assert.ok(html.includes("data-inspector"));
  assert.ok(html.includes("data-ss-inspector-label"));
  assert.ok(html.includes("data-ss-inspector-image"));
  assert.ok(html.includes("data-ss-inspector-color"));
  assert.ok(html.includes("data-action=\"sfxSave\""));
  assert.ok(html.includes("data-action=\"sfxDelete\""));
  assert.ok(html.includes("data-action=\"sfxPreview\""));
  assert.ok(html.includes("data-action=\"sfxFavorite\""));
  assert.ok(html.includes("data-action=\"sfxMove\""));
  assert.ok(html.includes("data-action=\"groupCreate\""));
  assert.ok(html.includes("data-action=\"groupRename\""));
  assert.ok(html.includes("data-action=\"groupDelete\""));
  assert.ok(html.includes("data-ss-group-rename-input"));
  assert.ok(html.includes("data-ss-inspector-image-upload"));
  assert.ok(html.includes("data-ss-button-search"));
  assert.ok(html.includes("data-ss-group-filter"));
  assert.ok(html.includes("draggable=\"true\""));
  assert.ok(html.includes("--ss-btn-color: #12ab34"));
  assert.ok(html.includes("class=\"ss-sfx-image\""));
  assert.ok(html.includes("2×"));
  assert.ok(html.includes("data-action=\"assetFavorite\""));
  assert.ok(html.includes("data-ss-tag-filter"));
  assert.ok(html.includes("ss-asset-tag"));
  assert.ok(html.includes("data-action=\"assetDelete\""));
});

test("console.hbs keeps structural edit affordances hidden while Live edit is locked", { skip: !hasHandlebars }, () => {
  const context = { ...baseContext(), showGridEdit: false, showInspector: false, editUnlocked: false };
  const html = renderConsole(context);
  assert.equal(html.includes("data-inspector"), false);
  assert.equal(html.includes("data-action=\"sfxSave\""), false);
  assert.equal(html.includes("draggable=\"true\""), false);
  assert.equal(html.includes("data-action=\"sfxDelete\""), false);
  assert.equal(html.includes("data-action=\"assetDelete\""), false);
});

test("console.hbs renders ambience controls and protects structural mix editing by Edit Mode", { skip: !hasHandlebars }, () => {
  const context = {
    ...baseContext(),
    activeTab: "ambience",
    activeSfx: false,
    activeAmbience: true,
    showGridEdit: true,
    activeAmbientMixId: "m1",
    ambientMixes: [{ id: "m1", name: "Storm", selected: true }, { id: "m2", name: "Camp", selected: false }],
    selectedAmbientMix: { id: "m1", name: "Storm" },
    ambientTransitionSeconds: "1.2",
    ambientTransitionPercent: 12,
    ambientActiveLabel: "1 active",
    ambientStatusText: "1 active",
    ambientLayers: [
      {
        id: "l1", name: "Rain", assetName: "Rain Audio", active: true, gain: 0.8, percent: 80,
        state: "playing", playing: true, inMix: true, mixActive: true, previewing: false
      },
      {
        id: "l2", name: "Wind", assetName: "Wind Audio", active: false, gain: 0.3, percent: 30,
        state: "error", error: true, errorMessage: "Asset not found", inMix: false
      }
    ],
    monitors: [{
      id: "ambience", label: "Ambience", icon: "fa-solid fa-water",
      items: [{ id: "l1", layerId: "l1", label: "Rain" }]
    }]
  };
  const html = renderConsole(context);
  assert.ok(html.includes('data-tab-panel="ambience"'));
  assert.ok(html.includes('data-action="ambienceMixChange"'));
  assert.ok(html.includes("data-ss-amb-transition"));
  assert.ok(html.includes('data-action="ambienceGain"'));
  assert.ok(html.includes('data-action="ambienceToggle"'));
  assert.ok(html.includes('data-action="ambiencePreview"'));
  assert.ok(html.includes('data-action="ambienceMixCreate"'));
  assert.ok(html.includes('data-action="ambienceMixRename"'));
  assert.ok(html.includes('data-action="ambienceMixSave"'));
  assert.ok(html.includes('data-action="ambienceMixDelete"'));
  assert.ok(html.includes('data-action="ambienceLinkAdd"'));
  assert.ok(html.includes('data-action="ambienceLinkRemove"'));
  assert.ok(html.includes('data-action="ambienceLayerDelete"'));
  assert.ok(html.includes('data-action="ambienceLayerAdd"'));
  assert.ok(html.includes('data-action="ambienceToggle" data-layer-id="l1" data-active="false"'));
  assert.ok(html.includes("state-playing"));
  assert.ok(html.includes("Asset not found"));
  assert.equal(html.includes("<!--AMB_ROWS-->"), false);

  const locked = renderConsole({ ...context, showGridEdit: false });
  assert.ok(locked.includes('data-action="ambienceGain"'));
  assert.ok(locked.includes('data-action="ambienceToggle"'));
  assert.ok(locked.includes('data-action="ambienceMixChange"'));
  assert.equal(locked.includes('data-action="ambienceMixCreate"'), false);
  assert.equal(locked.includes('data-action="ambienceMixRename"'), false);
  assert.equal(locked.includes('data-action="ambienceMixSave"'), false);
  assert.equal(locked.includes('data-action="ambienceMixDelete"'), false);
  assert.equal(locked.includes('data-action="ambienceLinkAdd"'), false);
  assert.equal(locked.includes('data-action="ambienceLinkRemove"'), false);
  assert.equal(locked.includes('data-action="ambienceLayerDelete"'), false);
  assert.equal(locked.includes('data-action="ambienceLayerAdd"'), false);
});

test("console.hbs renders empty hints without assets or buttons", { skip: !hasHandlebars }, () => {
  const context = { ...baseContext(), libraryAssets: [], sfxButtons: [], userIsGM: false };
  const html = renderConsole(context);

  assert.ok(html.includes("SOUNDSTAGE.LibraryEmpty"));
  assert.ok(html.includes("SOUNDSTAGE.NoSfxButtons"));
  assert.equal(html.includes("data-ss-import"), false);
  assert.equal((html.match(/class="ss-tab-btn/g) || []).length, 3);
});

test("console.hbs renders music controls, tracks, queue and protects structural editing by Edit Mode", { skip: !hasHandlebars }, () => {
  const context = {
    ...baseContext(),
    activeTab: "music",
    activeSfx: false,
    activeMusic: true,
    showGridEdit: true,
    musicPlaylistId: "p1",
    musicPlaylists: [
      { id: "p1", name: "Main", entryCount: 2, selected: true },
      { id: "p2", name: "Battle", entryCount: 0, selected: false }
    ],
    selectedMusicPlaylist: { id: "p1", name: "Main" },
    musicNativePlaylists: [{ id: "native-1", name: "Native Themes" }],
    musicEntries: [{
      id: "e1", playlistId: "p1", label: "Intro", assetName: "Intro Audio",
      durationText: "2:05", current: true, canMoveUp: false, canMoveDown: true
    }, {
      id: "e2", playlistId: "p1", label: "Chase", assetName: "Chase Audio",
      durationText: "1:30", current: false, canMoveUp: true, canMoveDown: false
    }],
    musicQueue: [{ occurrenceId: "q1", entryId: "e2", label: "Chase", assetName: "Chase Audio" }],
    musicSearch: "",
    musicState: "playing",
    musicPlaying: true,
    musicPaused: false,
    musicStopped: false,
    musicShuffle: true,
    musicRepeat: "all",
    musicRepeatLabel: "Repeat all",
    musicPosition: 15,
    musicDuration: 125,
    musicProgress: 12,
    musicTimeText: "0:15",
    musicDurationText: "2:05",
    musicCurrentLabel: "Intro"
  };
  const html = renderConsole(context);
  assert.ok(html.includes('data-action="musicPlaylistChange"'));
  assert.ok(html.includes('data-action="pause"'));
  const pausedHtml = renderConsole({ ...context, musicPlaying: false, musicPaused: true, musicState: "paused" });
  assert.ok(pausedHtml.includes('data-action="play"'));
  assert.ok(html.includes('data-action="stop"'));
  assert.ok(html.includes('data-action="next"'));
  assert.ok(html.includes('data-action="previous"'));
  assert.ok(html.includes('data-action="shuffle"'));
  assert.ok(html.includes('data-action="repeat"'));
  assert.ok(html.includes('data-action="seek"'));
  assert.ok(html.includes('data-action="musicPlayEntry"'));
  assert.ok(html.includes('data-action="musicEntryQueue"'));
  assert.ok(html.includes('data-action="musicEntryMove"'));
  assert.ok(html.includes('data-action="musicEntryRemove"'));
  assert.ok(html.includes('data-action="musicQueueRemove"'));
  assert.ok(html.includes('data-action="musicQueueClear"'));
  assert.ok(html.includes('data-action="musicPlaylistCreate"'));
  assert.ok(html.includes('data-action="musicPlaylistRename"'));
  assert.ok(html.includes('data-action="musicPlaylistDelete"'));
  assert.ok(html.includes('data-action="musicImportNative"'));
  assert.ok(html.includes("data-ss-music-search"));
  assert.ok(html.includes("data-ss-music-new"));
  assert.ok(html.includes("data-ss-music-name"));
  assert.ok(html.includes("data-ss-music-native"));
  assert.ok(html.includes('draggable="true"'));
  assert.ok(html.includes("Repeat all"));
  assert.ok(html.includes("Intro"));
  assert.ok(html.includes("Chase"));

  const locked = renderConsole({ ...context, showGridEdit: false, showMusicAdd: false });
  assert.ok(locked.includes('data-action="musicPlayEntry"'));
  assert.ok(locked.includes('data-action="musicEntryQueue"'));
  assert.equal(locked.includes('data-action="musicPlaylistCreate"'), false);
  assert.equal(locked.includes('data-action="musicPlaylistRename"'), false);
  assert.equal(locked.includes('data-action="musicPlaylistDelete"'), false);
  assert.equal(locked.includes('data-action="musicImportNative"'), false);
  assert.equal(locked.includes('data-action="musicEntryRemove"'), false);
  assert.equal(locked.includes('data-action="musicEntryMove"'), false);
  assert.equal(locked.includes('draggable="true"'), false);

  const monitorHtml = renderConsole({
    ...baseContext(),
    monitors: [{
      id: "music", label: "Music", isMusic: true, musicTrackLabel: "Intro",
      musicPlaylistName: "Main", musicPlaying: true, musicTimeText: "0:15 / 2:05", items: []
    }]
  });
  assert.ok(monitorHtml.includes("ss-monitor-transport"));
  assert.ok(monitorHtml.includes("Intro"));
  assert.ok(monitorHtml.includes("Main"));
  assert.ok(monitorHtml.includes('data-action="previous"'));
  assert.ok(monitorHtml.includes('data-action="pause"'));
  assert.ok(monitorHtml.includes('data-action="next"'));
  assert.ok(monitorHtml.includes('data-action="stop"'));
});

function studioContext() {
  return {
    ...baseContext(),
    uiMode: "studio",
    isStudio: true,
    isLive: false,
    showGridEdit: true,
    folders: [{
      id: "f1", name: "Combat", depth: 0, selected: false, count: 2,
      parentOptions: [{ id: "", name: "(Root)", selected: true }, { id: "f2", name: "Ambience", selected: false }]
    }],
    folderFilter: "",
    categoryOptions: [{ id: "", name: "All channels", selected: true }],
    selectedAsset: {
      id: "a1", name: "Rain", tagsText: "storm", folderId: "f1", origin: "upload",
      ownership: "managed", locator: "worlds/test/soundstage/rain.ogg", favorite: true,
      referenceCount: 1, hasReferences: true, references: ["button:Rain (b1)"],
      categoryOptions: [{ id: "sfx", name: "SFX", checked: true }]
    },
    assetFolderOptions: [{ id: "", name: "No folder", selected: false }, { id: "f1", name: "Combat", selected: true }],
    importResults: [{ itemId: "rain.ogg", status: "registered", ok: true, failed: false, message: "" },
      { itemId: "broken.ogg", status: "failed", ok: false, failed: true, message: "Upload failed" }],
    libraryAssets: [{
      id: "a1", name: "Rain", categoryText: "sfx", folderName: "Combat", tagsText: "storm",
      favorite: true, selected: true, referenceCount: 1
    }],
    libraryTagOptions: [{ id: "storm", name: "storm", selected: false }]
  };
}

test("studio.hbs renders tree, library import surfaces, reused editors and Inspector", { skip: !hasHandlebars }, () => {
  const html = renderStudio(studioContext());
  assert.ok(html.includes('data-ui-mode="studio"'));
  assert.ok(html.includes('data-action="uiModeChange"'));
  assert.ok(html.includes('data-mode="studio"'));
  assert.ok(html.includes('data-mode="live"'));
  // Left: folder tree/navigation.
  assert.ok(html.includes("data-studio-tree"));
  assert.ok(html.includes('data-action="folderSelect"'));
  assert.ok(html.includes('data-action="folderCreate"'));
  assert.ok(html.includes('data-action="folderRename"'));
  assert.ok(html.includes("data-ss-folder-parent"));
  assert.ok(html.includes("data-ss-folder-rename-input"));
  assert.ok(html.includes("Combat"));
  // Center: library + import + per-item feedback + reused channel editors.
  assert.ok(html.includes("data-ss-library-drop"));
  assert.ok(html.includes("data-ss-import"));
  assert.ok(html.includes("data-ss-import-folder"));
  assert.ok(html.includes("webkitdirectory"));
  assert.ok(html.includes("data-ss-import-url"));
  assert.ok(html.includes('data-action="importUrl"'));
  assert.ok(html.includes("data-import-results"));
  assert.ok(html.includes("broken.ogg"));
  assert.ok(html.includes("Upload failed"));
  assert.ok(html.includes('data-action="sfxAdd"'));
  assert.ok(html.includes('data-action="ambienceLayerAdd"'));
  assert.ok(html.includes('data-action="musicEntryAdd"'));
  assert.ok(html.includes('data-action="assetDelete"'));
  assert.ok(html.includes("data-tab-panel=\"sfx\""));
  assert.ok(html.includes("data-tab-panel=\"ambience\""));
  assert.ok(html.includes("data-tab-panel=\"music\""));
  assert.ok(html.includes('data-action="musicPlaylistCreate"'));
  assert.ok(html.includes('data-action="ambienceMixCreate"'));
  assert.ok(html.includes('data-action="groupCreate"'));
  // Right: Inspector of the selected asset + reused SFX inspector capability.
  assert.ok(html.includes("data-studio-inspector"));
  assert.ok(html.includes("data-asset-inspector"));
  assert.ok(html.includes("data-ss-asset-name"));
  assert.ok(html.includes("data-ss-asset-tags"));
  assert.ok(html.includes("data-ss-asset-folder"));
  assert.ok(html.includes("data-ss-asset-category"));
  assert.ok(html.includes("button:Rain (b1)"));
  assert.ok(html.includes('data-action="assetSave"'));
  assert.ok(html.includes('data-action="sfxPreview"'));
  assert.ok(html.includes('data-action="assetFavorite"'));
  assert.equal(html.includes("{{"), false);
  assert.ok(html.startsWith("<section class=\"ss-part-root\">"));
  // No fake Soundscape/Automation studio editors were introduced in RF09.
  assert.equal(html.includes('data-action="soundscapeCreate"'), false);
  assert.equal(html.includes('data-action="automationCreate"'), false);
});

test("studio.hbs protects structural editing for non-GM and disables deletion of referenced assets", { skip: !hasHandlebars }, () => {
  const context = studioContext();
  const player = renderStudio({
    ...context,
    userIsGM: false,
    showGridEdit: false,
    libraryAssets: [{ ...context.libraryAssets[0], referenceCount: 2 }]
  });
  assert.equal(player.includes('data-action="folderCreate"'), false);
  assert.equal(player.includes('data-action="folderRename"'), false);
  assert.equal(player.includes('data-ss-import-folder'), false);
  assert.equal(player.includes('data-action="importUrl"'), false);
  assert.equal(player.includes('data-action="assetSave"'), false);
  assert.equal(player.includes('data-action="sfxPreview"'), false);

  const gm = renderStudio(context);
  const deleteButtons = gm.match(/data-action="assetDelete"[^>]*/g) || [];
  assert.ok(deleteButtons.length >= 1);
  assert.ok(deleteButtons.some((tag) => tag.includes("disabled")), "referenced asset delete must be disabled");
});
