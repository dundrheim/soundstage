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

test("updateButton personalizes label/icon/image/color/group without duplicating assets", async () => {
  const { importer, store, library, uploaded } = await setup();
  const [imported] = await importer.importFiles([{ name: "hit.ogg", size: 5, type: "audio/ogg" }]);
  const added = await importer.addAssetToSoundboard(imported.assetId);
  assert.equal(added.success, true);
  const group = await importer.createGroup("default", "Combat");
  assert.equal(group.success, true);

  const updated = await importer.updateButton(added.buttonId, {
    label: "Dramatic Hit",
    groupId: group.groupId,
    presentation: { icon: "fa-burst", image: "worlds/test-world/soundstage/hit.png", color: "#12AB34" }
  });
  assert.equal(updated.success, true);
  const button = store.getCatalog().sfxButtons[added.buttonId];
  assert.equal(button.label, "Dramatic Hit");
  assert.equal(button.groupId, group.groupId);
  assert.deepEqual(button.presentation, {
    icon: "fa-burst",
    image: "worlds/test-world/soundstage/hit.png",
    color: "#12ab34"
  });
  assert.equal(Object.keys(store.getCatalog().assets).length, 1);
  assert.equal(Object.keys(store.getCatalog().sfxButtons).length, 1);
  assert.equal(uploaded.length, 1);
  assert.equal(library.getGroupsForBoard("default")[0].name, "Combat");

  // Adding the same asset again must not duplicate the button or upload a file.
  const again = await importer.addAssetToSoundboard(imported.assetId);
  assert.equal(again.existing, true);
  assert.equal(again.buttonId, added.buttonId);
  assert.equal(uploaded.length, 1);

  const badColor = await importer.updateButton(added.buttonId, { presentation: { color: "red" } });
  assert.equal(badColor.success, false);
  const badIcon = await importer.updateButton(added.buttonId, { presentation: { icon: "not-an-icon" } });
  assert.equal(badIcon.success, false);
  const badGroup = await importer.updateButton(added.buttonId, { groupId: "missing" });
  assert.equal(badGroup.success, false);
  const badLabel = await importer.updateButton(added.buttonId, { label: "   " });
  assert.equal(badLabel.success, false);
  assert.equal(store.getCatalog().sfxButtons[added.buttonId].label, "Dramatic Hit");
});

test("updateAsset edits tags logically and library exposes tags", async () => {
  const { importer, library, store } = await setup();
  const [imported] = await importer.importFiles([{ name: "wind.ogg", size: 5, type: "audio/ogg" }]);
  const updated = await importer.updateAsset(imported.assetId, { name: "Forest Wind", tags: ["weather", " calm ", "weather"] });
  assert.equal(updated.success, true);
  const asset = store.getCatalog().assets[imported.assetId];
  assert.equal(asset.name, "Forest Wind");
  assert.deepEqual(asset.tags, ["weather", "calm"]);
  assert.deepEqual(library.getAllTags(), ["calm", "weather"]);
  assert.equal(library.getAssets({ tags: ["calm"] }).length, 1);
});

test("reorderButtons and moveButton preserve the exact board button set and order", async () => {
  const { importer, store, library } = await setup();
  const [a] = await importer.importFiles([{ name: "a.ogg", size: 1, type: "audio/ogg" }]);
  const [b] = await importer.importFiles([{ name: "b.ogg", size: 1, type: "audio/ogg" }]);
  const [c] = await importer.importFiles([{ name: "c.ogg", size: 1, type: "audio/ogg" }]);
  const ba = await importer.addAssetToSoundboard(a.assetId);
  const bb = await importer.addAssetToSoundboard(b.assetId);
  const bc = await importer.addAssetToSoundboard(c.assetId);
  const original = [ba.buttonId, bb.buttonId, bc.buttonId];
  assert.deepEqual(store.getCatalog().soundboards.default.buttonIds, original);

  const reordered = await importer.reorderButtons("default", [bc.buttonId, ba.buttonId, bb.buttonId]);
  assert.equal(reordered.success, true);
  assert.deepEqual(library.getButtonsForBoard("default").map((btn) => btn.id), [bc.buttonId, ba.buttonId, bb.buttonId]);

  const moved = await importer.moveButton(bb.buttonId, "up", "default");
  assert.equal(moved.success, true);
  assert.deepEqual(store.getCatalog().soundboards.default.buttonIds, [bc.buttonId, bb.buttonId, ba.buttonId]);

  const invalid = await importer.reorderButtons("default", [bc.buttonId, ba.buttonId]);
  assert.equal(invalid.success, false);
  const duplicate = await importer.reorderButtons("default", [bc.buttonId, bc.buttonId, ba.buttonId]);
  assert.equal(duplicate.success, false);
  assert.deepEqual(store.getCatalog().soundboards.default.buttonIds, [bc.buttonId, bb.buttonId, ba.buttonId]);
});

test("removeButton removes only the logical button; removeAsset blocks references and never deletes files", async () => {
  const { importer, store, uploaded } = await setup();
  const [imported] = await importer.importFiles([{ name: "hit.ogg", size: 5, type: "audio/ogg" }]);
  const added = await importer.addAssetToSoundboard(imported.assetId);
  const uploadsBefore = uploaded.length;

  const blocked = await importer.removeAsset(imported.assetId);
  assert.equal(blocked.success, false);
  assert.equal(blocked.error, "Asset in use");
  assert.ok(blocked.references.includes(`button:${added.buttonId}`));
  assert.ok(store.getCatalog().assets[imported.assetId], "referenced asset must stay");

  const removed = await importer.removeButton(added.buttonId);
  assert.equal(removed.success, true);
  assert.equal(removed.fileDeleted, false);
  assert.equal(removed.assetId, imported.assetId);
  assert.equal(store.getCatalog().sfxButtons[added.buttonId], undefined);
  assert.ok(store.getCatalog().assets[imported.assetId], "asset/file must remain after button removal");
  assert.deepEqual(store.getCatalog().soundboards.default.buttonIds, []);
  assert.equal(uploaded.length, uploadsBefore, "no file operation on button removal");

  const logicalDelete = await importer.removeAsset(imported.assetId);
  assert.equal(logicalDelete.success, true);
  assert.equal(logicalDelete.fileDeleted, false);
  assert.equal(store.getCatalog().assets[imported.assetId], undefined);
  assert.equal(uploaded.length, uploadsBefore, "no physical file deletion");
});

test("custom images accept upload, local path and http(s) URL while rejecting unsafe schemes", async () => {
  const { importer, store, uploaded } = await setup();
  const [imported] = await importer.importFiles([{ name: "hit.ogg", size: 5, type: "audio/ogg" }]);
  const added = await importer.addAssetToSoundboard(imported.assetId);
  const buttonId = added.buttonId;

  // Local server path.
  let result = await importer.updateButton(buttonId, { presentation: { image: "assets/icons/hit.png" } });
  assert.equal(result.success, true);
  assert.equal(store.getCatalog().sfxButtons[buttonId].presentation.image, "assets/icons/hit.png");

  // Direct http(s) URL.
  result = await importer.updateButton(buttonId, { presentation: { image: "https://example.invalid/hit.png" } });
  assert.equal(result.success, true);
  assert.equal(store.getCatalog().sfxButtons[buttonId].presentation.image, "https://example.invalid/hit.png");

  // Unsafe schemes remain rejected.
  for (const bad of ["javascript:alert(1)", "data:image/png;base64,AAAA", "ftp://host/x.png", "//host/x.png"]) {
    const rejected = await importer.updateButton(buttonId, { presentation: { image: bad } });
    assert.equal(rejected.success, false, `must reject ${bad}`);
    assert.equal(rejected.error, "Invalid image");
  }

  // Upload stores the returned path and keeps the asset untouched.
  const uploadsBefore = uploaded.length;
  const upload = await importer.uploadButtonImage(buttonId, { name: "icon.png", type: "image/png", size: 12 });
  assert.equal(upload.success, true);
  assert.ok(upload.imagePath.startsWith("worlds/test-world/soundstage/"));
  assert.equal(uploaded.length, uploadsBefore + 1);
  assert.equal(store.getCatalog().sfxButtons[buttonId].presentation.image, upload.imagePath);

  const notImage = await importer.uploadButtonImage(buttonId, { name: "sound.ogg", type: "audio/ogg" });
  assert.equal(notImage.success, false);
  assert.equal(notImage.error, "Invalid image");

  globalThis.game.user = { id: "player1", isGM: false };
  const denied = await importer.uploadButtonImage(buttonId, { name: "icon.png", type: "image/png" });
  assert.equal(denied.error, "Permission denied");
});

test("groups can be renamed and deleted without deleting buttons or files", async () => {
  const { importer, store } = await setup();
  const [imported] = await importer.importFiles([{ name: "hit.ogg", size: 5, type: "audio/ogg" }]);
  const groupA = await importer.createGroup("default", "Combat");
  const groupB = await importer.createGroup("default", "Boss");
  await importer.createGroup("default", "Boss");
  const added = await importer.addAssetToSoundboard(imported.assetId, { groupId: groupA.groupId });

  const renamed = await importer.renameGroup("default", groupA.groupId, "Encounter");
  assert.equal(renamed.success, true);
  assert.equal(store.getCatalog().soundboards.default.groups[groupA.groupId].name, "Encounter");
  assert.equal(store.getCatalog().sfxButtons[added.buttonId].groupId, groupA.groupId);

  const duplicate = await importer.renameGroup("default", groupA.groupId, "Boss");
  assert.equal(duplicate.success, false);
  assert.equal(duplicate.error, "Group already exists");

  const invalid = await importer.renameGroup("default", groupA.groupId, "   ");
  assert.equal(invalid.success, false);

  const removed = await importer.deleteGroup("default", groupA.groupId);
  assert.equal(removed.success, true);
  const catalog = store.getCatalog();
  assert.equal(catalog.soundboards.default.groups[groupA.groupId], undefined);
  assert.ok(catalog.soundboards.default.groups[groupB.groupId]);
  assert.ok(catalog.sfxButtons[added.buttonId], "button must stay after group deletion");
  assert.equal(catalog.sfxButtons[added.buttonId].groupId, null, "button becomes ungrouped");
  assert.ok(catalog.assets[imported.assetId], "asset/file reference stays intact");

  globalThis.game.user = { id: "player1", isGM: false };
  assert.equal((await importer.renameGroup("default", groupB.groupId, "Nope")).error, "Permission denied");
  assert.equal((await importer.deleteGroup("default", groupB.groupId)).error, "Permission denied");
});

test("ambient layers and mixes CRUD validate references and never delete assets/files", async () => {
  const { importer, store, uploaded } = await setup();
  const [rain] = await importer.importFiles([{ name: "rain.ogg", size: 5, type: "audio/ogg" }]);
  const [fire] = await importer.importFiles([{ name: "fire.ogg", size: 5, type: "audio/ogg" }]);

  const rainLayer = await importer.createAmbientLayer(rain.assetId);
  assert.equal(rainLayer.success, true);
  assert.equal(rainLayer.existing, false);
  const again = await importer.createAmbientLayer(rain.assetId);
  assert.equal(again.success, true);
  assert.equal(again.existing, true);
  assert.equal(again.layerId, rainLayer.layerId, "same asset reuses the layer reference");
  const fireLayer = await importer.createAmbientLayer(fire.assetId);

  const mix = await importer.createAmbientMix("Storm");
  assert.equal(mix.success, true);
  assert.equal((await importer.createAmbientMix("Storm")).error, "Mix already exists");
  assert.equal((await importer.createAmbientMix("   ")).success, false);

  const invalid = await importer.updateAmbientMix(mix.mixId, {
    links: { nope: { layerId: "nope", active: true, gain: 1 } }
  });
  assert.equal(invalid.success, false);
  assert.equal(invalid.error, "Layer not found");

  const updated = await importer.updateAmbientMix(mix.mixId, {
    links: {
      [rainLayer.layerId]: { layerId: rainLayer.layerId, active: true, gain: 2, fadeIn: 500, fadeOut: 300 }
    }
  });
  assert.equal(updated.success, true);
  assert.equal(updated.mix.links[rainLayer.layerId].gain, 1, "gain is clamped");
  assert.equal(updated.mix.links[rainLayer.layerId].fadeIn, 500);

  const blockedAsset = await importer.removeAsset(rain.assetId);
  assert.equal(blockedAsset.success, false);
  assert.ok(blockedAsset.references.includes(`layer:${rainLayer.layerId}`));

  const blockedLayer = await importer.removeAmbientLayer(rainLayer.layerId);
  assert.equal(blockedLayer.success, false);
  assert.equal(blockedLayer.error, "Layer in use");
  assert.deepEqual(blockedLayer.references, [mix.mixId]);
  assert.ok(store.getCatalog().ambientLayers[rainLayer.layerId]);

  // Explicit save copies operational state into the saved mix without touching the asset.
  const saved = await importer.saveAmbientMix(mix.mixId, {
    activeMixId: mix.mixId,
    transitionMs: 400,
    [rainLayer.layerId]: { layerId: rainLayer.layerId, active: false, gain: 0.25, fadeIn: 400, fadeOut: 400 },
    [fireLayer.layerId]: { layerId: fireLayer.layerId, active: true, gain: 0.75, fadeIn: 400, fadeOut: 400 }
  });
  assert.equal(saved.success, true);
  assert.deepEqual(Object.keys(saved.mix.links).sort(), [fireLayer.layerId, rainLayer.layerId].sort());
  assert.equal(saved.mix.links[rainLayer.layerId].active, false);
  assert.equal(saved.mix.links[fireLayer.layerId].gain, 0.75);
  assert.equal(store.getCatalog().ambientMixLinksSnapshot, undefined);

  const renamed = await importer.updateAmbientLayer(fireLayer.layerId, { name: "Embers" });
  assert.equal(renamed.success, true);
  assert.equal(renamed.layer.name, "Embers");

  const uploadsBefore = uploaded.length;
  const deletedMix = await importer.deleteAmbientMix(mix.mixId);
  assert.equal(deletedMix.success, true);
  assert.equal(store.getCatalog().ambientMixes[mix.mixId], undefined);
  assert.equal((await importer.removeAmbientLayer(rainLayer.layerId)).success, true);
  assert.equal((await importer.removeAmbientLayer(fireLayer.layerId)).success, true);
  assert.ok(store.getCatalog().assets[rain.assetId], "asset stays after layer/mix removal");
  assert.ok(store.getCatalog().assets[fire.assetId], "asset stays after layer/mix removal");
  assert.equal(uploaded.length, uploadsBefore, "no physical file operation");

  globalThis.game.user = { id: "player1", isGM: false };
  assert.equal((await importer.createAmbientLayer(rain.assetId)).error, "Permission denied");
  assert.equal((await importer.createAmbientMix("Nope")).error, "Permission denied");
  assert.equal((await importer.updateAmbientMix("m", { name: "Nope" })).error, "Permission denied");
  assert.equal((await importer.deleteAmbientMix("m")).error, "Permission denied");
  assert.equal((await importer.saveAmbientMix("m", {})).error, "Permission denied");
  assert.equal((await importer.removeAmbientLayer("l")).error, "Permission denied");
});

test("catalog mutations require GM permission", async () => {
  const { importer, store } = await setup();
  const [imported] = await importer.importFiles([{ name: "hit.ogg", size: 5, type: "audio/ogg" }]);
  const added = await importer.addAssetToSoundboard(imported.assetId);
  globalThis.game.user = { id: "player1", isGM: false };

  assert.equal((await importer.updateButton(added.buttonId, { label: "Hack" })).error, "Permission denied");
  assert.equal((await importer.removeButton(added.buttonId)).error, "Permission denied");
  assert.equal((await importer.reorderButtons("default", [added.buttonId])).error, "Permission denied");
  assert.equal((await importer.createGroup("default", "Nope")).error, "Permission denied");
  assert.equal((await importer.removeAsset(imported.assetId)).error, "Permission denied");
  assert.equal((await importer.addAssetToSoundboard(imported.assetId)).error, "Permission denied");
  assert.ok(store.getCatalog().sfxButtons[added.buttonId], "button must remain untouched");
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

test("folders can be created, renamed and moved without cycles; assets move logically", async () => {
  const { importer, store, uploaded } = await setup();
  const [imported] = await importer.importFiles([{ name: "rain.ogg", size: 5, type: "audio/ogg" }]);

  const combat = await importer.createFolder("Combat");
  assert.equal(combat.success, true);
  const weather = await importer.createFolder("Weather", combat.folderId);
  assert.equal(weather.success, true);
  assert.equal(weather.folder.parentId, combat.folderId);
  assert.equal((await importer.createFolder("combat")).error, "Folder already exists");
  assert.equal((await importer.createFolder("X", "missing")).error, "Parent folder not found");
  assert.equal((await importer.createFolder("   ")).error, "Invalid name");

  const renamed = await importer.renameFolder(weather.folderId, "Storm");
  assert.equal(renamed.success, true);
  assert.equal(store.getCatalog().folders[weather.folderId].name, "Storm");
  assert.equal((await importer.renameFolder("missing", "Nope")).error, "Folder not found");

  const movedToRoot = await importer.moveFolder(weather.folderId, null);
  assert.equal(movedToRoot.success, true);
  assert.equal(store.getCatalog().folders[weather.folderId].parentId, null);
  assert.equal((await importer.moveFolder(combat.folderId, combat.folderId)).error, "Invalid move");
  assert.equal((await importer.moveFolder(combat.folderId, "missing")).error, "Parent folder not found");

  const nested = await importer.createFolder("Inner", combat.folderId);
  assert.equal((await importer.moveFolder(combat.folderId, nested.folderId)).error, "Invalid move", "descendant cannot become parent");
  assert.equal((await importer.moveFolder(combat.folderId, weather.folderId)).success, true, "moving to a non-descendant is allowed");
  await importer.moveFolder(combat.folderId, null);

  const movedAsset = await importer.moveAsset(imported.assetId, combat.folderId);
  assert.equal(movedAsset.success, true);
  assert.equal(movedAsset.fileMoved, false);
  assert.equal(store.getCatalog().assets[imported.assetId].folderId, combat.folderId);
  assert.equal((await importer.moveAsset(imported.assetId, "missing")).error, "Folder not found");
  assert.equal((await importer.moveAsset(imported.assetId, null)).folderId, null);
  assert.equal(uploaded.length, 1, "folder organization never uploads or copies files");

  globalThis.game.user = { id: "player1", isGM: false };
  assert.equal((await importer.createFolder("Nope")).error, "Permission denied");
  assert.equal((await importer.renameFolder(combat.folderId, "Nope")).error, "Permission denied");
  assert.equal((await importer.moveFolder(combat.folderId, null)).error, "Permission denied");
  assert.equal((await importer.moveAsset(imported.assetId, combat.folderId)).error, "Permission denied");
});

test("updateAsset validates folder and channel categories", async () => {
  const { importer, store, library } = await setup();
  const [imported] = await importer.importFiles([{ name: "wind.ogg", size: 5, type: "audio/ogg" }]);
  const folder = await importer.createFolder("Ambience");

  const updated = await importer.updateAsset(imported.assetId, {
    folderId: folder.folderId,
    categories: ["ambience", "music", "ambience"]
  });
  assert.equal(updated.success, true);
  assert.equal(store.getCatalog().assets[imported.assetId].folderId, folder.folderId);
  assert.deepEqual(store.getCatalog().assets[imported.assetId].categories, ["ambience", "music"]);
  assert.deepEqual(library.getAssets({ categories: ["music"] }).map((asset) => asset.id), [imported.assetId]);

  assert.equal((await importer.updateAsset(imported.assetId, { folderId: "missing" })).error, "Folder not found");
  assert.equal((await importer.updateAsset(imported.assetId, { categories: ["invalid"] })).error, "Invalid category");
  assert.equal((await importer.updateAsset(imported.assetId, { categories: "sfx" })).error, "Invalid categories");
  assert.equal((await importer.updateAsset(imported.assetId, { folderId: null })).success, true);
});

test("recursive folder import mirrors subfolders, reports per item and reuses existing locators", async () => {
  const { importer, store, library, uploaded, createdDirs } = await setup();
  const files = [
    { name: "rain.ogg", relativePath: "Weather/Storm/rain.ogg", size: 5, type: "audio/ogg" },
    { name: "wind.ogg", webkitRelativePath: "Weather/wind.ogg", size: 5, type: "audio/ogg" },
    { name: "broken.ogg", relativePath: "Weather/broken.ogg", size: 1, type: "audio/ogg" }
  ];
  const originalUpload = foundry.applications.apps.FilePicker.implementation.upload;
  foundry.applications.apps.FilePicker.implementation.upload = async (source, path, file) => {
    if (file.name === "broken.ogg") return false;
    return originalUpload(source, path, file);
  };

  try {
    const results = await importer.importFiles(files);
    assert.equal(results.length, 3);
    assert.equal(results[0].status, "registered");
    assert.equal(results[0].itemId, "Weather/Storm/rain.ogg");
    assert.equal(results[1].status, "registered");
    assert.equal(results[2].status, "failed");
    assert.equal(results[2].error, "Upload failed");

    const catalog = store.getCatalog();
    const weather = Object.values(catalog.folders).find((folder) => folder.name === "Weather");
    const storm = Object.values(catalog.folders).find((folder) => folder.name === "Storm");
    assert.ok(weather && storm);
    assert.equal(storm.parentId, weather.id);
    const rain = catalog.assets[results[0].assetId];
    const wind = catalog.assets[results[1].assetId];
    assert.equal(rain.folderId, storm.id);
    assert.equal(wind.folderId, weather.id);
    assert.ok(rain.locator.includes("worlds/test-world/soundstage/Weather/Storm/rain.ogg"));
    assert.ok(wind.locator.includes("worlds/test-world/soundstage/Weather/wind.ogg"));
    assert.equal(uploaded.length, 2);
    assert.ok(createdDirs.some((entry) => entry.path === "worlds/test-world/soundstage/Weather"));
    assert.ok(createdDirs.some((entry) => entry.path === "worlds/test-world/soundstage/Weather/Storm"));
    assert.deepEqual(library.getAssets({ folderId: storm.id }).map((asset) => asset.id), [results[0].assetId]);

    // Re-importing the same tree reuses the registered asset without uploading a duplicate file.
    const again = await importer.importFiles([files[0]]);
    assert.equal(again[0].status, "registered");
    assert.equal(again[0].existing, true);
    assert.equal(again[0].assetId, results[0].assetId);
    assert.equal(uploaded.length, 2);
  } finally {
    foundry.applications.apps.FilePicker.implementation.upload = originalUpload;
  }
});

test("URL and native playlist imports reuse existing assets and validate folder/categories", async () => {
  const { importer, store, uploaded } = await setup();
  const folder = await importer.createFolder("External");
  const originalFetch = globalThis.fetch;
  let first = null;

  try {
    globalThis.fetch = async () => ({ ok: true, headers: new Map([["content-type", "audio/mpeg"]]) });
    first = await importer.importUrl("https://example.invalid/song.mp3", { folderId: folder.folderId, categories: ["music", "sfx"] });
    assert.equal(first.status, "registered");
    assert.equal(store.getCatalog().assets[first.assetId].folderId, folder.folderId);
    assert.deepEqual(store.getCatalog().assets[first.assetId].categories, ["music", "sfx"]);

    const duplicate = await importer.importUrl("https://example.invalid/song.mp3");
    assert.equal(duplicate.status, "registered");
    assert.equal(duplicate.existing, true);
    assert.equal(duplicate.assetId, first.assetId);

    const missingFolder = await importer.importUrl("https://example.invalid/other.mp3", { folderId: "missing" });
    assert.equal(missingFolder.status, "failed");
    assert.equal(missingFolder.error, "Folder not found");
  } finally {
    globalThis.fetch = originalFetch;
  }

  const nativePlaylist = {
    id: "native-2",
    name: "Native Reuse",
    sounds: [
      { _id: "s1", name: "Song", path: "https://example.invalid/song.mp3" },
      { _id: "s2", name: "Horns", path: "sounds/horns.ogg" }
    ]
  };
  globalThis.game.playlists = new Map([[nativePlaylist.id, nativePlaylist]]);
  const assetsBefore = Object.keys(store.getCatalog().assets).length;
  const result = await importer.importNativePlaylist("native-2");
  assert.equal(result.status, "registered");
  assert.equal(result.entries.length, 2);
  assert.equal(Object.keys(store.getCatalog().assets).length, assetsBefore + 1, "only the new path creates an asset");
  assert.equal(result.entries[0].existing, true);
  assert.equal(result.entries[0].assetId, first.assetId);
  assert.equal(result.entries[1].existing, false);
  assert.equal(uploaded.length, 0, "URL/native imports never upload or copy files");
});

test("playlist CRUD/reorder is logical, validates order and keeps assets", async () => {
  const { importer, store } = await setup();
  const imported = await importer.importFiles([
    { name: "one.ogg", size: 5, type: "audio/ogg" },
    { name: "two.ogg", size: 5, type: "audio/ogg" },
    { name: "three.ogg", size: 5, type: "audio/ogg" }
  ]);
  const [a1, a2, a3] = imported.map((item) => item.assetId);

  const created = await importer.createPlaylist("Main Theme");
  assert.equal(created.success, true);
  assert.equal((await importer.createPlaylist("main theme")).error, "Playlist already exists");
  const playlistId = created.playlistId;

  const e1 = await importer.addPlaylistEntry(playlistId, a1);
  const e2 = await importer.addPlaylistEntry(playlistId, a2);
  const e3 = await importer.addPlaylistEntry(playlistId, a3);
  assert.ok(e1.success && e2.success && e3.success);
  assert.deepEqual(store.getCatalog().playlists[playlistId].entryOrder, [e1.entryId, e2.entryId, e3.entryId]);

  const renamedEntry = await importer.updatePlaylistEntry(playlistId, e2.entryId, { label: "Second Theme" });
  assert.equal(renamedEntry.success, true);
  assert.equal(store.getCatalog().playlistEntries[e2.entryId].label, "Second Theme");

  const moved = await importer.movePlaylistEntry(playlistId, e3.entryId, "up");
  assert.equal(moved.success, true);
  assert.deepEqual(store.getCatalog().playlists[playlistId].entryOrder, [e1.entryId, e3.entryId, e2.entryId]);

  const invalid = await importer.reorderPlaylistEntries(playlistId, [e1.entryId, e1.entryId, e2.entryId]);
  assert.equal(invalid.error, "Invalid order");
  const reordered = await importer.reorderPlaylistEntries(playlistId, [e2.entryId, e1.entryId, e3.entryId]);
  assert.equal(reordered.success, true);
  assert.deepEqual(store.getCatalog().playlists[playlistId].entryOrder, [e2.entryId, e1.entryId, e3.entryId]);

  const renamed = await importer.updatePlaylist(playlistId, { name: "Renamed Theme" });
  assert.equal(renamed.success, true);
  assert.equal(store.getCatalog().playlists[playlistId].name, "Renamed Theme");

  const removed = await importer.removePlaylistEntry(playlistId, e2.entryId);
  assert.equal(removed.success, true);
  assert.equal(removed.fileDeleted, false);
  assert.equal(store.getCatalog().playlistEntries[e2.entryId], undefined);
  assert.equal(Object.keys(store.getCatalog().assets).length, 3, "asset remains after removing the entry");

  const deleted = await importer.deletePlaylist(playlistId);
  assert.equal(deleted.success, true);
  assert.equal(deleted.fileDeleted, false);
  assert.equal(store.getCatalog().playlists[playlistId], undefined);
  assert.equal(store.getCatalog().playlistEntries[e1.entryId], undefined);
  assert.equal(Object.keys(store.getCatalog().assets).length, 3, "assets remain after deleting the playlist");

  globalThis.game.user = { id: "player1", isGM: false };
  assert.equal((await importer.createPlaylist("Hack")).error, "Permission denied");
  assert.equal((await importer.addPlaylistEntry(playlistId, a1)).error, "Permission denied");
  assert.equal((await importer.deletePlaylist(playlistId)).error, "Permission denied");
});

test("direct player imports fail before touching files, URLs or the catalog", async () => {
  const { importer, store, uploaded, createdDirs } = await setup();
  game.user = game.users.get("player1");
  const before = structuredClone(store.getCatalog());
  const results = await importer.processBatch([
    { type: "files", files: [{ name: "rain.wav" }] },
    { type: "url", url: "invalid" },
    { type: "nativePlaylist", playlistId: "p1" }
  ]);
  assert.deepEqual(results.map(r => r.error), Array(3).fill("Permission denied"));
  assert.equal(uploaded.length + createdDirs.length, 0);
  assert.deepEqual(store.getCatalog(), before);
});

test("channel batches create lists only on success, sort folders and edit references atomically", async t => {
  const { importer, store, library, uploaded } = await setup();
  const prev = globalThis.CONST;
  globalThis.CONST = { AUDIO_FILE_EXTENSIONS: { ogg: "audio/ogg" } };
  t.after(() => { globalThis.CONST = prev; });
  const { ConsoleUI } = await import("../src/ui/console.mjs");
  const app = new ConsoleUI({ importManager: importer, worldStore: store, library, sessionCoordinator: {} });
  await app._channelImport([{name:"notes.txt"}], "music");
  assert.equal(store.getRevision(), 0);
  const files = ["10","2"].map(n => ({name:n+".ogg", webkitRelativePath:"Battle/Boss/"+n+".ogg",size:12,type:"audio/ogg"}));
  await app._channelImport(files, "music");
  assert.equal(store.getRevision(), 1);
  const source = app._editPlaylist;
  assert.equal(library.getPlaylist(source).name,"Battle");
  assert.deepEqual(library.getPlaylistEntries(source).map(e => e.label),["2","10"]);
  await app._channelImport([{name:"solo.ogg",size:12,type:"audio/ogg"}],"music");
  const target = app._editPlaylist;
  assert.equal(library.getPlaylist(target).name,"Músicas avulsas");
  const ids = library.getPlaylist(source).entryOrder;
  await importer.editTracks(source,ids,"copy",target);
  assert.equal(store.getRevision(),3);
  assert.equal(library.getPlaylist(target).entryOrder.length,3);
  await importer.editTracks(source,ids,"move",target);
  assert.equal(library.getPlaylist(source).entryOrder.length,0);
  await importer.editTracks(target,ids,"remove");
  assert.equal(library.getPlaylist(target).entryOrder.length,3);
  assert.equal(uploaded.length,3);
  const before = structuredClone(store.getCatalog());
  store.saveCatalog = async () => ({success:false,error:"conflict"});
  await assert.rejects(importer.editTracks(target,library.getPlaylist(target).entryOrder,"remove"),/conflict/);
  assert.deepEqual(store.getCatalog(),before);
});

test("100 files save once, folder conflicts reuse uploads, and channels share resources", async t => {
  const { importer, store, library, uploaded } = await setup();
  const previous = globalThis.CONST;
  const apps = foundry.applications.api;
  const dialog = apps.DialogV2;
  const utils = foundry.utils;
  t.after(() => {
    globalThis.CONST = previous;
    apps.DialogV2 = dialog;
    foundry.utils = utils;
  });
  globalThis.CONST = { AUDIO_FILE_EXTENSIONS: { ogg: "audio/ogg" } };
  foundry.utils = { escapeHTML: s => s };
  const { ConsoleUI } = await import("../src/ui/console.mjs");
  const app = new ConsoleUI({ importManager: importer, worldStore: store, library, sessionCoordinator: {} });
  const files = Array.from({length:100}, (_,i) => ({name:i+".ogg",relativePath:"Battle/"+i+".ogg",type:"audio/ogg",size:10}));
  await app._channelImport(files,"music");
  assert.equal(store.getRevision(),1);
  const id = app._editPlaylist;
  apps.DialogV2 = { wait: async () => "CompleteList" };
  await app._channelImport(files,"music",id);
  assert.equal(library.getPlaylist(id).entryOrder.length,100);
  apps.DialogV2.wait = async () => "CreateAnother";
  await app._channelImport(files,"music",id);
  assert.equal(library.getPlaylist(app._editPlaylist).name,"Battle (2)");
  await app._channelImport(files.slice(0,1),"sfx");
  await app._channelImport(files.slice(0,1),"ambience");
  const catalog = store.getCatalog();
  assert.equal(Object.keys(catalog.sfxButtons).length,1);
  assert.equal(Object.keys(catalog.ambientLayers).length,1);
  assert.equal(uploaded.length,100);
});

test("Library imports survive reload as playable items in each destination", async t => {
  const { importer, store, library, uploaded } = await setup();
  const previous = globalThis.CONST;
  globalThis.CONST = { AUDIO_FILE_EXTENSIONS: { ogg: "audio/ogg" } };
  t.after(() => { globalThis.CONST = previous; });
  const { ConsoleUI } = await import("../src/ui/console.mjs");
  const app = new ConsoleUI({ importManager: importer, worldStore: store, library });
  for (const channel of ["sfx", "ambience", "music"]) {
    app._importChannel = channel;
    await app._onImportFiles(null, { files: [{ name: channel + ".ogg" }] });
  }
  app._libraryOpen = true;
  await app._onTabChange(null, "sfx");
  assert.equal(app._libraryOpen, false);
  const restored = new WorldStore();
  await restored.loadCatalog();
  const index = new Library(restored);
  index.rebuildIndexes();
  const reopened = new ConsoleUI({ worldStore: restored, library: index });
  const context = await reopened._prepareContext({});
  assert.deepEqual([context.sfxButtons.length, context.ambientLayers.length, context.musicEntries.length], [1,1,1]);
  for (const channel of ["music", "ambience"]) {
    await app._channelImport([], channel, app._editPlaylist, null, null, null, "sounds/test.ogg");
  }
  assert.equal(uploaded.length, 3);
  assert.equal(library.getAssets().length, 4);
  const before = structuredClone(store.getCatalog());
  game.settings.set = async () => { throw new Error("Rejected"); };
  await app._onImportFiles(null, { files: [{ name: "orphan.ogg" }] });
  assert.deepEqual(store.getCatalog(), before);
  assert.equal(app._importResults.at(-1).status, "failed");
});

test("unknown catalog versions cannot be overwritten by an empty fallback", async () => {
  const { settingsStore } = installFakeFoundry();
  const incompatible = { schemaVersion: 99, assets: { a: {} } };
  settingsStore.set("soundstage.catalog", incompatible);
  const store = new WorldStore();
  await store.loadCatalog();
  assert.equal((await store.saveCatalog(store.getCatalog(), 0)).success, false);
  assert.deepEqual(settingsStore.get("soundstage.catalog"), incompatible);
});

test("SFX folders, cross-group moves and copies preserve audio and per-button gain", async t => {
  const { importer, store, library, uploaded } = await setup();
  const previous = globalThis.CONST;
  globalThis.CONST = { AUDIO_FILE_EXTENSIONS: { ogg: "audio/ogg" } };
  t.after(() => { globalThis.CONST = previous; });
  const { ConsoleUI } = await import("../src/ui/console.mjs");
  const app = new ConsoleUI({ importManager: importer, worldStore: store, library, sessionCoordinator: {} });
  const file = { name:"rain.ogg", webkitRelativePath:"Weather/rain.ogg", size:12, type:"audio/ogg" };
  await app._channelImport([file], "sfx");
  const [group] = library.getGroupsForBoard("default");
  const [effect] = library.getButtonsForBoard("default");
  assert.equal(group.name, "Weather");
  assert.equal(effect.groupId, group.id);
  assert.equal((await importer.updateButton(effect.id,{gain:2})).success,false);
  await importer.updateButton(effect.id,{gain:0});
  await app._duplicateEffect(effect.id);
  const [,copy] = library.getButtonsForBoard("default");
  assert.equal(copy.gain,0);
  assert.equal(copy.assetId,effect.assetId);
  assert.equal(uploaded.length,1);
  await app._reorderDroppedButton(copy.id,effect.id,false,null);
  const reloaded = new WorldStore();
  await reloaded.loadCatalog();
  const buttons = new Library(reloaded).getButtonsForBoard("default");
  assert.deepEqual(buttons.map(b=>[b.id,b.groupId]),[[copy.id,null],[effect.id,group.id]]);
});

test("Ambient folder imports prepare an inactive mix, duplicate references reuse audio", async t => {
  const { importer, store, library, uploaded } = await setup();
  const previous = globalThis.CONST;
  globalThis.CONST = { AUDIO_FILE_EXTENSIONS: { ogg: "audio/ogg" } };
  t.after(() => { globalThis.CONST = previous; });
  const { ConsoleUI } = await import("../src/ui/console.mjs");
  const app = new ConsoleUI({worldStore:store,library,importManager:importer});
  app.element = {ownerDocument:{defaultView:{confirm:()=>true}}};
  const files = ["Rain","Wind"].map(name=>({name:name+".ogg",webkitRelativePath:"Storm/"+name+".ogg",size:12,type:"audio/ogg"}));
  await app._channelImport(files,"ambience");
  const [mix] = library.getAllMixes();
  assert.equal(mix.name,"Storm");
  assert.deepEqual(Object.values(mix.links).map(l=>l.active),[false,false]);
  const [rain] = library.getAllLayers();
  const copy = await importer.createAmbientLayer(rain.assetId,{duplicate:true});
  assert.notEqual(copy.layerId,rain.id);
  assert.equal(copy.layer.assetId,rain.assetId);
  assert.equal(uploaded.length,2);
  assert.equal((await importer.updateAmbientLayer(copy.layerId,{image:"javascript:bad"})).success,false);
  assert.equal((await importer.updateAmbientLayer(copy.layerId,{color:"red;display:none"})).success,false);
});

test("local Downloader results use the three channel import paths and preserve metadata", async t => {
  const { importer, store, library } = await setup();
  const prev = globalThis.CONST;
  globalThis.CONST = { AUDIO_FILE_EXTENSIONS: { mp3: "audio/mpeg" } };
  t.after(() => { globalThis.CONST = prev; });
  const { ConsoleUI, validDownload } = await import("../src/ui/console.mjs");
  const app = new ConsoleUI({ importManager: importer, worldStore: store, library, sessionCoordinator: {} });
  const videoId = 'sample_1234';
  const media = { path:'soundstage-downloads/'+videoId+'-12345678-1234-1234-1234-123456789abc.mp3',
    source:'https://www.youtube.com/watch?v='+videoId, videoId, title:'Rain', duration:12.5, size:25000, format:'mp3' };
  assert.ok(validDownload(media));
  assert.ok(!validDownload({...media,path:'../bad.mp3'}));
  assert.ok(!validDownload({...media,duration:Infinity}));
  for (const channel of ['music','sfx','ambience']) {
    const rows = await app._channelImport([],channel,null,null,null,null,media.path,null,media);
    assert.equal(rows?.[0]?.status,'registered');
  }
  const catalog = store.getCatalog();
  const [asset] = Object.values(catalog.assets);
  assert.equal(asset.name,'Rain');
  assert.equal(asset.metadata.videoId,videoId);
  assert.equal(asset.duration,12.5);
  assert.deepEqual(asset.categories,['music','sfx','ambience']);
  for (const key of ['sfxButtons','ambientLayers','playlistEntries'])
    assert.ok(Object.values(catalog[key]).some(item=>item.assetId===asset.id));
});
