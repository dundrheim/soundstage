/**
 * Soundstage - Import Manager
 * Handles file uploads, folder imports, URL imports, and native playlist imports.
 * Persists all imports to the world catalog.
 */

import { Library } from "./library.mjs";
import { WorldStore } from "./store.mjs";

export class ImportManager {
  constructor(library, worldStore) {
    this.library = library;
    this.worldStore = worldStore;
    this._pendingImports = new Map();
  }

  /**
   * Upload files to the world data source and register them in the catalog.
   * Foundry v14 signature: FilePicker.implementation.upload(source, path, file, body={}, options={})
   * (foundry.mjs 33752). One file per request; every item reports its own result (R-06).
   * @param {File[]} files
   * @param {string|null} [targetFolderId]
   * @returns {Promise<Object[]>}
   */
  async importFiles(files, targetFolderId = null) {
    const results = [];
    const catalog = this.worldStore.getCatalog();
    const uploadPath = `worlds/${game.world?.id ?? "world"}/soundstage`;
    let hasChanges = false;

    const picker = foundry.applications.apps.FilePicker.implementation;
    await this._ensureDirectory(picker, uploadPath);

    for (const file of files) {
      try {
        const uploadResult = await picker.upload("data", uploadPath, file);

        if (!uploadResult?.path) {
          results.push({ itemId: file.name, status: "failed", error: "Upload failed" });
          continue;
        }

        const assetId = this.worldStore.generateId("asset");
        const asset = {
          id: assetId,
          name: file.name.replace(/\.[^/.]+$/, ""),
          folderId: targetFolderId,
          tags: [],
          categories: ["sfx"],
          origin: "upload",
          locator: uploadResult.path,
          ownership: "managed",
          duration: null,
          format: file.type || null,
          metadata: { size: file.size }
        };

        catalog.assets[assetId] = asset;
        hasChanges = true;

        results.push({ itemId: file.name, status: "registered", assetId });

      } catch (error) {
        results.push({ itemId: file.name, status: "failed", error: error.message });
      }
    }

    if (hasChanges) {
      await this._saveCatalog();
      this.library.rebuildIndexes();
    }

    return results;
  }


  async importUrl(url, options = {}) {
    try {
      const parsed = new URL(url);
      if (!["http:", "https:"].includes(parsed.protocol)) {
        return { itemId: url, status: "failed", error: "Invalid protocol" };
      }

      const response = await fetch(url, { method: "HEAD" });
      if (!response.ok) {
        return { itemId: url, status: "failed", error: `HTTP ${response.status}` };
      }

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.startsWith("audio/")) {
        return { itemId: url, status: "failed", error: "Not an audio file" };
      }

      const assetId = this.worldStore.generateId("asset");
      const asset = {
        id: assetId,
        name: options.name || parsed.pathname.split("/").pop() || "URL Audio",
        folderId: options.folderId || null,
        tags: options.tags || [],
        categories: options.categories || ["music"],
        origin: "url",
        locator: url,
        ownership: "external",
        duration: null,
        format: contentType,
        metadata: {}
      };

      const catalog = this.worldStore.getCatalog();
      catalog.assets[assetId] = asset;
      await this._saveCatalog();
      this.library.rebuildIndexes();

      return { itemId: url, status: "registered", assetId };
    } catch (error) {
      return { itemId: url, status: "failed", error: error.message };
    }
  }

  async importNativePlaylist(playlistId) {
    const nativePlaylist = game.playlists?.get(playlistId);
    if (!nativePlaylist) {
      return { itemId: playlistId, status: "failed", error: "Playlist not found" };
    }

    const catalog = this.worldStore.getCatalog();
    const sounds = nativePlaylist.sounds || [];

    const entryResults = [];
    const entryIds = [];
    
    for (const sound of sounds) {
      if (!sound.path) continue;
      
      const assetId = this.worldStore.generateId("asset");
      const asset = {
        id: assetId,
        name: sound.name || sound.path.split("/").pop(),
        folderId: null,
        tags: [],
        categories: ["music"],
        origin: "native",
        locator: sound.path,
        ownership: "native",
        duration: null,
        format: null,
        metadata: { nativeSoundId: sound._id }
      };

      catalog.assets[assetId] = asset;
      
      const entryId = this.worldStore.generateId("entry");
      const entry = {
        id: entryId,
        assetId,
        label: asset.name
      };
      catalog.playlistEntries[entryId] = entry;
      entryIds.push(entryId);
      entryResults.push({ assetId, entryId, label: asset.name });
    }

    const playlistIdNew = this.worldStore.generateId("playlist");
    const playlist = {
      id: playlistIdNew,
      name: nativePlaylist.name,
      entryOrder: entryIds,
      nativeSourceId: nativePlaylist.id
    };
    catalog.playlists[playlistIdNew] = playlist;

    await this._saveCatalog();
    this.library.rebuildIndexes();

    return {
      itemId: playlistId,
      status: "registered",
      assetId: playlistIdNew,
      entries: entryResults
    };
  }


  async processBatch(operations) {
    const results = [];
    
    for (const op of operations) {
      switch (op.type) {
        case "files":
          const fileResults = await this.importFiles(op.files, op.folderId);
          results.push(...fileResults);
          break;
        case "url":
          results.push(await this.importUrl(op.url, op.options));
          break;
        case "nativePlaylist":
          results.push(await this.importNativePlaylist(op.playlistId));
          break;
        default:
          results.push({ itemId: op.type, status: "failed", error: "Unknown operation type" });
      }
    }

    return results;
  }

  /**
   * Make an already registered asset available on a soundboard as a new SFX button.
   * Minimal test flow (RF01): import -> soundboard -> trigger. Reuses an existing button
   * for the same asset on the same board instead of duplicating it.
   * @param {string} assetId
   * @param {Object} [options] {boardId="default", label, groupId}
   * @returns {Promise<{success: boolean, boardId?: string, buttonId?: string, existing?: boolean, error?: string}>}
   */
  async addAssetToSoundboard(assetId, options = {}) {
    const catalog = this.worldStore.getCatalog();
    const asset = catalog.assets[assetId];
    if (!asset) return { success: false, error: "Asset not found" };

    const boardId = options.boardId || "default";
    const board = catalog.soundboards[boardId] ?? {
      id: boardId,
      name: "Default",
      buttonIds: [],
      groups: {}
    };
    board.buttonIds = [...(board.buttonIds ?? [])];

    const existingButtonId = board.buttonIds.find(
      (id) => catalog.sfxButtons[id]?.assetId === assetId
    );
    if (existingButtonId) {
      catalog.soundboards[boardId] = board;
      return { success: true, boardId, buttonId: existingButtonId, existing: true };
    }

    const buttonId = this.worldStore.generateId("button");
    catalog.sfxButtons[buttonId] = {
      id: buttonId,
      assetId,
      label: options.label || asset.name,
      groupId: options.groupId ?? null,
      presentation: null
    };
    board.buttonIds.push(buttonId);
    catalog.soundboards[boardId] = board;

    await this._saveCatalog();
    this.library.rebuildIndexes();

    return { success: true, boardId, buttonId, existing: false };
  }

  /**
   * Ensure the world upload directory exists. FilePicker.upload does not create directories
   * (Foundry 14.371); createDirectory throws when the directory already exists, which is harmless.
   * @param {object} picker FilePicker implementation
   * @param {string} path
   */
  async _ensureDirectory(picker, path) {
    this._ensuredDirs ??= new Set();
    if (this._ensuredDirs.has(path)) return;
    try {
      await picker.createDirectory("data", path);
    } catch (error) {
      // Existing directory or insufficient permission; the upload result reports real failures.
    }
    this._ensuredDirs.add(path);
  }

  async _saveCatalog() {
    const catalog = this.worldStore.getCatalog();
    const result = await this.worldStore.saveCatalog(catalog, catalog.revision);
    if (!result.success) {
      console.error("Soundstage | ImportManager: Failed to save catalog:", result.error);
      throw new Error(`Catalog save failed: ${result.error}`);
    }
  }
}

export default ImportManager;
