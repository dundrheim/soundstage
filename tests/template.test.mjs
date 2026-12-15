import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

// Optional check against the Handlebars build shipped with the local Foundry installation.
const foundryHandlebars = "/home/crw/Downloads/FoundryVTT-Linux-14.371/resources/app/node_modules/handlebars";
const hasHandlebars = existsSync(foundryHandlebars);

function renderConsole(context) {
  const require = createRequire(`${foundryHandlebars}/`);
  const Handlebars = require(foundryHandlebars);
  Handlebars.registerHelper("localize", (key) => key);
  const source = readFileSync(new URL("../templates/console.hbs", import.meta.url), "utf8");
  return Handlebars.compile(source, { preventIndent: true })(context);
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

test("console.hbs renders empty hints without assets or buttons", { skip: !hasHandlebars }, () => {
  const context = { ...baseContext(), libraryAssets: [], sfxButtons: [], userIsGM: false };
  const html = renderConsole(context);

  assert.ok(html.includes("SOUNDSTAGE.LibraryEmpty"));
  assert.ok(html.includes("SOUNDSTAGE.NoSfxButtons"));
  assert.equal(html.includes("data-ss-import"), false);
  assert.equal((html.match(/class="ss-tab-btn/g) || []).length, 3);
});
