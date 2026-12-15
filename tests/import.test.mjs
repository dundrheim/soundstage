import test from "node:test";
import assert from "node:assert/strict";

import { installFakeFoundry } from "./helpers/fake-foundry.mjs";
import { WorldStore } from "../src/world/store.mjs";
import { Library } from "../src/world/library.mjs";
import { ImportManager } from "../src/world/import.mjs";

async function setup() {
  const fake = installFakeFoundry();
  const store = new WorldStore();
  await store.loadCatalog();
  const library = new Library(store);
  const importer = new ImportManager(library, store);
  return { ...fake, store, library, importer };
}

test("importFiles uploads via FilePicker.implementation.upload and persists the catalog", async () => {
  const { importer, store, uploaded, createdDirs, settingsStore } = await setup();

  const files = [
    { name: "rain.ogg", size: 10, type: "audio/ogg" },
    { name: "thunder.ogg", size: 20, type: "audio/ogg" }
  ];
  const results = await importer.importFiles(files, "folder-1");

  assert.equal(results.length, 2);
  assert.ok(results.every(r => r.status === "registered"));
  assert.equal(uploaded.length, 2);
  assert.equal(uploaded[0].source, "data");
  assert.equal(uploaded[0].path, "worlds/test-world/soundstage");
  assert.deepEqual(createdDirs[0], { source: "data", path: "worlds/test-world/soundstage" });

  const catalog = store.getCatalog();
  assert.equal(Object.keys(catalog.assets).length, 2);
  assert.equal(catalog.revision, 1);
  const asset = Object.values(catalog.assets)[0];
  assert.equal(asset.folderId, "folder-1");
  assert.equal(asset.ownership, "managed");
  assert.ok(asset.locator.startsWith("worlds/test-world/soundstage/"));

  const persisted = settingsStore.get("soundstage.catalog");
  assert.equal(persisted.revision, 1);
  assert.equal(Object.keys(persisted.assets).length, 2);
});

test("a failed upload is reported per item and does not create an asset", async () => {
  const { importer, store } = await setup();
  foundry.applications.apps.FilePicker.implementation.upload = async () => false;

  const results = await importer.importFiles([{ name: "broken.ogg", size: 1, type: "audio/ogg" }]);
  assert.equal(results[0].status, "failed");
  assert.equal(Object.keys(store.getCatalog().assets).length, 0);
});

test("importUrl validates protocol, HTTP status and content type", async () => {
  const { importer, store } = await setup();
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async () => ({ ok: true, headers: new Map([["content-type", "audio/mpeg"]]) });
    const ok = await importer.importUrl("https://example.invalid/song.mp3", { name: "Song" });
    assert.equal(ok.status, "registered");
    const asset = store.getCatalog().assets[ok.assetId];
    assert.equal(asset.origin, "url");
    assert.equal(asset.ownership, "external");

    const badProtocol = await importer.importUrl("file:///etc/passwd");
    assert.equal(badProtocol.status, "failed");

    globalThis.fetch = async () => ({ ok: false, status: 404, headers: new Map() });
    const notFound = await importer.importUrl("https://example.invalid/missing.mp3");
    assert.equal(notFound.status, "failed");

    globalThis.fetch = async () => ({ ok: true, headers: new Map([["content-type", "text/html"]]) });
    const notAudio = await importer.importUrl("https://example.invalid/page");
    assert.equal(notAudio.status, "failed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("importNativePlaylist copies logical entries without touching the native playlist", async () => {
  const { importer, store } = await setup();

  const nativePlaylist = {
    id: "native-1",
    name: "Native Battle",
    sounds: [
      { _id: "s1", name: "Drums", path: "sounds/drums.ogg" },
      { _id: "s2", name: "Horns", path: "sounds/horns.ogg" }
    ]
  };
  globalThis.game.playlists = new Map([[nativePlaylist.id, nativePlaylist]]);

  const result = await importer.importNativePlaylist("native-1");
  assert.equal(result.status, "registered");
  assert.equal(result.entries.length, 2);

  const catalog = store.getCatalog();
  const playlist = catalog.playlists[result.assetId];
  assert.equal(playlist.name, "Native Battle");
  assert.equal(playlist.nativeSourceId, "native-1");
  assert.equal(playlist.entryOrder.length, 2);
  assert.equal(catalog.playlistEntries[playlist.entryOrder[0]].label, "Drums");

  const assets = Object.values(catalog.assets);
  assert.ok(assets.every(a => a.ownership === "native" && a.origin === "native"));
  assert.deepEqual(nativePlaylist.sounds.map(s => s._id), ["s1", "s2"]);
});

test("processBatch reports unknown operation types per item", async () => {
  const { importer } = await setup();
  const results = await importer.processBatch([{ type: "mystery" }]);
  assert.equal(results[0].status, "failed");
});

test("addAssetToSoundboard creates the default board and one SFX button per asset", async () => {
  const { importer, store } = await setup();

  const files = [{ name: "hit.ogg", size: 5, type: "audio/ogg" }];
  const [imported] = await importer.importFiles(files);
  assert.equal(imported.status, "registered");

  const added = await importer.addAssetToSoundboard(imported.assetId);
  assert.equal(added.success, true);
  assert.equal(added.boardId, "default");
  assert.equal(added.existing, false);

  const catalog = store.getCatalog();
  const board = catalog.soundboards.default;
  assert.deepEqual(board.buttonIds, [added.buttonId]);
  const button = catalog.sfxButtons[added.buttonId];
  assert.equal(button.assetId, imported.assetId);
  assert.equal(button.label, "hit");

  // Adding the same asset again reuses the existing button.
  const again = await importer.addAssetToSoundboard(imported.assetId);
  assert.equal(again.success, true);
  assert.equal(again.existing, true);
  assert.equal(again.buttonId, added.buttonId);
  assert.equal(store.getCatalog().soundboards.default.buttonIds.length, 1);

  const missing = await importer.addAssetToSoundboard("nope");
  assert.equal(missing.success, false);
});
