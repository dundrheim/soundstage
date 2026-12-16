import test from "node:test";
import assert from "node:assert/strict";

import { installFakeFoundry } from "./helpers/fake-foundry.mjs";
import { WorldStore } from "../src/world/store.mjs";
import { Library } from "../src/world/library.mjs";

installFakeFoundry();

function makeCatalog() {
  const store = new WorldStore();
  return store;
}

test("WorldStore creates an empty catalog for the current world", async () => {
  const store = makeCatalog();
  const catalog = await store.loadCatalog();
  assert.equal(catalog.schemaVersion, 1);
  assert.equal(catalog.worldId, "test-world");
  assert.equal(catalog.revision, 0);
  assert.deepEqual(catalog.assets, {});
});

test("WorldStore rejects catalogs from another world and wrong schema versions", async () => {
  const store = makeCatalog();
  assert.equal(store._validateCatalog({ ...store._createEmptyCatalog(), worldId: "other-world" }), false);
  assert.equal(store._validateCatalog({ ...store._createEmptyCatalog(), schemaVersion: 99 }), false);
  assert.equal(store._validateCatalog(null), false);
});

test("WorldStore saveCatalog enforces optimistic revision locking", async () => {
  const store = makeCatalog();
  const catalog = await store.loadCatalog();
  const first = await store.saveCatalog(catalog, 0);
  assert.equal(first.success, true);
  assert.equal(first.revision, 1);

  const stale = await store.saveCatalog(store.getCatalog(), 0);
  assert.equal(stale.success, false);
  assert.match(stale.error, /Revision mismatch/);
});

test("Library builds reverse references and blocks deletion while references exist", async () => {
  const store = makeCatalog();
  const catalog = await store.loadCatalog();
  catalog.assets.a1 = { id: "a1", name: "Rain", tags: ["weather"], categories: ["ambience"] };
  catalog.sfxButtons.b1 = { id: "b1", assetId: "a1", label: "Rain hit" };
  catalog.ambientLayers.l1 = { id: "l1", assetId: "a1", name: "Rain loop" };
  catalog.playlistEntries.e1 = { id: "e1", assetId: "a1", label: "Rain theme" };

  const library = new Library(store);
  library.rebuildIndexes();

  const refs = library.getAssetReferences("a1");
  assert.equal(refs.length, 3);
  assert.ok(refs.includes("button:b1"));
  assert.ok(refs.includes("layer:l1"));
  assert.ok(refs.includes("entry:e1"));

  const blocked = library.canDeleteAsset("a1");
  assert.equal(blocked.canDelete, false);

  delete catalog.sfxButtons.b1;
  library.rebuildIndexes();
  assert.equal(library.canDeleteAsset("a1").canDelete, false);

  delete catalog.ambientLayers.l1;
  delete catalog.playlistEntries.e1;
  library.rebuildIndexes();
  assert.equal(library.canDeleteAsset("a1").canDelete, true);
});

test("Library search and category filters work across catalog types", async () => {
  const store = makeCatalog();
  const catalog = await store.loadCatalog();
  catalog.assets.a1 = { id: "a1", name: "Thunder Clap", tags: ["storm"], categories: ["sfx"] };
  catalog.assets.a2 = { id: "a2", name: "Forest Wind", tags: ["calm"], categories: ["ambience"] };
  catalog.playlists.p1 = { id: "p1", name: "Battle Themes", entryOrder: [], nativeSourceId: null };

  const library = new Library(store);
  library.rebuildIndexes();

  assert.equal(library.getAssets({ categories: ["sfx"] }).length, 1);
  assert.equal(library.getAssets({ query: "wind" }).length, 1);
  assert.equal(library.getAssets({ query: "storm" }).length, 1); // tags are searchable in getAssets
  const all = library.searchAll("thunder");
  assert.equal(all.assets.length, 1);
  assert.equal(library.getAllPlaylists().length, 1);
});

test("Library builds a folder tree without cycles and skips unknown parents", async () => {
  const store = makeCatalog();
  const catalog = await store.loadCatalog();
  catalog.folders.root = { id: "root", name: "Root", parentId: null, sortOrder: 2 };
  catalog.folders.a = { id: "a", name: "A", parentId: null, sortOrder: 1 };
  catalog.folders.child = { id: "child", name: "Child", parentId: "a", sortOrder: 1 };
  catalog.folders.orphan = { id: "orphan", name: "Orphan", parentId: "missing", sortOrder: 1 };

  const library = new Library(store);
  const tree = library.getFolderTree();
  assert.deepEqual(tree.map(f => f.id), ["a", "root"]);
  assert.equal(tree[0].children[0].id, "child");
});

test("Library toggleFavorite persists to user settings", async () => {
  const { settingsStore } = installFakeFoundry();
  settingsStore.set("soundstage.userFavorites", []);
  const store = makeCatalog();
  await store.loadCatalog();
  const library = new Library(store);

  assert.equal(await library.toggleFavorite("a1"), true);
  assert.deepEqual(settingsStore.get("soundstage.userFavorites"), ["a1"]);
  assert.equal(await library.toggleFavorite("a1"), false);
  assert.deepEqual(settingsStore.get("soundstage.userFavorites"), []);
});

test("Library button favorites, tags, reference labels and groups", async () => {
  const { settingsStore } = installFakeFoundry();
  settingsStore.set("soundstage.sfxFavorites", []);
  const store = makeCatalog();
  await store.loadCatalog();
  const catalog = store.getCatalog();
  catalog.assets.a1 = { id: "a1", name: "Thunder", tags: ["storm", "loud"], categories: ["sfx"] };
  catalog.assets.a2 = { id: "a2", name: "Wind", tags: ["storm"], categories: ["ambience"] };
  catalog.sfxButtons.b1 = { id: "b1", assetId: "a1", label: "Thunder hit" };
  catalog.soundboards.default = {
    id: "default",
    name: "Default",
    buttonIds: ["b1"],
    groups: { g1: { id: "g1", name: "Weather" } }
  };

  const library = new Library(store);
  library.rebuildIndexes();

  assert.equal(library.isButtonFavorite("b1"), false);
  assert.equal(await library.toggleButtonFavorite("b1"), true);
  assert.equal(library.isButtonFavorite("b1"), true);
  assert.deepEqual(settingsStore.get("soundstage.sfxFavorites"), ["b1"]);
  assert.equal(await library.toggleButtonFavorite("b1"), false);

  assert.deepEqual(library.getAllTags(), ["loud", "storm"]);
  assert.deepEqual(library.getGroupsForBoard("default").map((g) => g.id), ["g1"]);
  const labels = library.getAssetReferenceLabels("a1");
  assert.ok(labels[0].includes("Thunder hit"));
  assert.equal(library.getAssets({ tags: ["storm"] }).length, 2);
});

test("Library filters assets by folder, unfiled bucket and category; folder tree is cycle-safe", async () => {
  const store = makeCatalog();
  const catalog = await store.loadCatalog();
  catalog.folders.a = { id: "a", name: "A", parentId: null, sortOrder: 1 };
  catalog.folders.b = { id: "b", name: "B", parentId: "a", sortOrder: 1 };
  catalog.folders.c = { id: "c", name: "C", parentId: "b", sortOrder: 1 };
  // Legacy cyclic pair (x <-> y) must not recurse forever or leak into the tree.
  catalog.folders.x = { id: "x", name: "X", parentId: "y", sortOrder: 1 };
  catalog.folders.y = { id: "y", name: "Y", parentId: "x", sortOrder: 1 };
  catalog.assets.a1 = { id: "a1", name: "Rain", folderId: "a", categories: ["ambience"], tags: ["storm"] };
  catalog.assets.a2 = { id: "a2", name: "Sword", folderId: "b", categories: ["sfx"], tags: [] };
  catalog.assets.a3 = { id: "a3", name: "Theme", categories: ["music"], tags: [] };

  const library = new Library(store);
  library.rebuildIndexes();

  assert.deepEqual(library.getAssets({ folderId: "a" }).map((asset) => asset.id), ["a1"]);
  assert.deepEqual(library.getAssets({ folderId: "b" }).map((asset) => asset.id), ["a2"]);
  assert.deepEqual(library.getAssets({ folderId: "__none__" }).map((asset) => asset.id), ["a3"]);
  assert.deepEqual(library.getAssets({ categories: ["ambience"] }).map((asset) => asset.id), ["a1"]);
  assert.deepEqual(library.getAssets({ folderId: "b", categories: ["music"] }), []);

  const tree = library.getFolderTree();
  assert.deepEqual(tree.map((folder) => folder.id), ["a"]);
  assert.deepEqual(tree[0].children.map((folder) => folder.id), ["b"]);
  assert.deepEqual(tree[0].children[0].children.map((folder) => folder.id), ["c"]);
  assert.equal(library.getFolderDescendantIds("a").has("b"), true);
  assert.equal(library.getFolderDescendantIds("a").has("c"), true);
  assert.equal(library.getFolderDescendantIds("a").has("a"), false);
  assert.equal(library.getFolderDescendantIds("x").has("y"), true);
});

test("WorldStore applyStoredCatalog only accepts newer valid catalogs", async () => {
  const store = makeCatalog();
  await store.loadCatalog();
  const next = { ...store.getCatalog(), revision: 2, assets: { a1: { id: "a1", name: "Synced" } } };
  assert.equal(store.applyStoredCatalog(next), true);
  assert.equal(store.getRevision(), 2);
  assert.equal(store.getAsset?.("a1"), undefined);
  assert.equal(store.applyStoredCatalog({ ...next, revision: 1 }), false);
  assert.equal(store.applyStoredCatalog({ ...next, worldId: "other-world", revision: 9 }), false);
});
