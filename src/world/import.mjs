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
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const asset = catalog.assets[assetId];
    if (!asset) return { success: false, error: "Asset not found" };

    const boardId = options.boardId || "default";
    const board = this._normalizeBoard(catalog.soundboards[boardId] ?? {
      id: boardId,
      name: "Default",
      buttonIds: [],
      groups: {}
    });

    const groupId = options.groupId ?? null;
    if (groupId && !board.groups[groupId]) return { success: false, error: "Group not found" };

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
      groupId,
      presentation: { icon: null, image: null, color: null }
    };
    board.buttonIds.push(buttonId);
    catalog.soundboards[boardId] = board;

    await this._saveCatalog();
    this.library.rebuildIndexes();

    return { success: true, boardId, buttonId, existing: false };
  }

  /**
   * Normalize a soundboard shape (button order list + groups map).
   * @param {Object} board
   * @returns {Object}
   * @private
   */
  _normalizeBoard(board) {
    board.id ||= "default";
    board.name ||= "Default";
    board.buttonIds = Array.isArray(board.buttonIds) ? [...board.buttonIds] : [];
    const raw = board.groups ?? {};
    const groups = {};
    if (Array.isArray(raw)) {
      raw.forEach((entry, index) => {
        const id = typeof entry === "string" ? entry : (entry?.id ?? `group_${index}`);
        const name = typeof entry === "string" ? entry : (entry?.name ?? id);
        if (id) groups[id] = { ...(typeof entry === "object" && entry ? entry : {}), id, name };
      });
    } else if (raw && typeof raw === "object") {
      for (const [key, value] of Object.entries(raw)) {
        if (!value) continue;
        const id = typeof value === "object" && value.id ? value.id : key;
        const name = typeof value === "string" ? value : (value.name ?? id);
        if (id) groups[id] = { ...(typeof value === "object" ? value : {}), id, name };
      }
    }
    board.groups = groups;
    return board;
  }

  /**
   * Find the board that owns a button (optionally constrained by boardId).
   * @private
   */
  _findBoardForButton(buttonId, boardId = null) {
    const catalog = this.worldStore.getCatalog();
    if (boardId) {
      const board = catalog.soundboards[boardId];
      if (board && (board.buttonIds ?? []).includes(buttonId)) return this._normalizeBoard(board);
      return null;
    }
    for (const board of Object.values(catalog.soundboards)) {
      if ((board.buttonIds ?? []).includes(buttonId)) return this._normalizeBoard(board);
    }
    return null;
  }

  /**
   * Update a soundboard button's label/group/presentation without touching the asset or file.
   * @param {string} buttonId
   * @param {{label?: string, groupId?: string|null, boardId?: string, presentation?: {icon?: string|null, image?: string|null, color?: string|null}}} patch
   * @returns {Promise<{success: boolean, button?: Object, error?: string}>}
   */
  async updateButton(buttonId, patch = {}) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const button = catalog.sfxButtons?.[buttonId];
    if (!button) return { success: false, error: "Button not found" };

    const next = { ...button };
    if (patch.label !== undefined) {
      const label = String(patch.label ?? "").trim();
      if (!label || label.length > 80) return { success: false, error: "Invalid label" };
      next.label = label;
    }

    const board = this._findBoardForButton(buttonId, patch.boardId ?? null);
    if (patch.groupId !== undefined) {
      const groupId = patch.groupId || null;
      if (groupId) {
        if (!board) return { success: false, error: "Board not found" };
        const groups = this._normalizeBoard(board).groups;
        if (!groups[groupId]) return { success: false, error: "Group not found" };
      }
      next.groupId = groupId;
    }

    const currentPresentation = button.presentation && typeof button.presentation === "object"
      ? { ...button.presentation }
      : {};
    const incoming = patch.presentation && typeof patch.presentation === "object"
      ? patch.presentation
      : patch;
    const presentation = { icon: null, image: null, color: null, ...currentPresentation };
    if (incoming.icon !== undefined) presentation.icon = incoming.icon;
    if (incoming.image !== undefined) presentation.image = incoming.image;
    if (incoming.color !== undefined) presentation.color = incoming.color;

    if (presentation.icon != null && presentation.icon !== "") {
      const icon = String(presentation.icon).trim();
      if (!/^fa-[a-z0-9-]+$/i.test(icon)) return { success: false, error: "Invalid icon" };
      presentation.icon = icon;
    } else {
      presentation.icon = null;
    }
    if (presentation.image != null && presentation.image !== "") {
      const image = String(presentation.image).trim();
      const validImage = this._isValidImageReference(image);
      if (!validImage) return { success: false, error: "Invalid image" };
      presentation.image = image;
    } else {
      presentation.image = null;
    }
    if (presentation.color != null && presentation.color !== "") {
      const color = String(presentation.color).trim();
      if (!/^#[0-9a-f]{6}$/i.test(color)) return { success: false, error: "Invalid color" };
      presentation.color = color.toLowerCase();
    } else {
      presentation.color = null;
    }
    next.presentation = presentation;

    catalog.sfxButtons[buttonId] = next;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, button: next };
  }

  /**
   * Custom button images accept an uploaded file path, a local server path, or an http(s) URL.
   * Scheme-based values other than http(s) (e.g. javascript:, data:) are rejected (R-10/R-26).
   * @param {string} image
   * @returns {boolean}
   * @private
   */
  _isValidImageReference(image) {
    if (typeof image !== "string") return false;
    if (!image || image.length > 500) return false;
    if (/[\u0000-\u001f]/.test(image)) return false;
    if (/^[a-z][a-z0-9+.-]*:/i.test(image)) {
      return /^https?:\/\//i.test(image);
    }
    if (image.startsWith("//")) return false;
    return true;
  }

  /**
   * Upload a custom image for a button and persist its path in the button presentation.
   * @param {string} buttonId
   * @param {File} file
   * @returns {Promise<{success: boolean, imagePath?: string, button?: Object, error?: string}>}
   */
  async uploadButtonImage(buttonId, file) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const button = this.worldStore.getCatalog().sfxButtons?.[buttonId];
    if (!button) return { success: false, error: "Button not found" };
    if (!file || typeof file !== "object" || !file.name) {
      return { success: false, error: "Invalid image" };
    }
    const isImage = String(file.type || "").startsWith("image/")
      || /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(file.name);
    if (!isImage) return { success: false, error: "Invalid image" };

    try {
      const uploadPath = `worlds/${game.world?.id ?? "world"}/soundstage`;
      const picker = foundry.applications.apps.FilePicker.implementation;
      await this._ensureDirectory(picker, uploadPath);
      const uploadResult = await picker.upload("data", uploadPath, file);
      if (!uploadResult?.path) return { success: false, error: "Upload failed" };
      if (!this._isValidImageReference(uploadResult.path)) {
        return { success: false, error: "Invalid image" };
      }
      const updated = await this.updateButton(buttonId, {
        presentation: { image: uploadResult.path }
      });
      if (!updated.success) return updated;
      return { success: true, imagePath: uploadResult.path, button: updated.button };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Update logical asset metadata (name/tags). Never touches physical files.
   * @param {string} assetId
   * @param {{name?: string, tags?: string[]}} patch
   */
  async updateAsset(assetId, patch = {}) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const asset = catalog.assets?.[assetId];
    if (!asset) return { success: false, error: "Asset not found" };
    const next = { ...asset };
    if (patch.name !== undefined) {
      const name = String(patch.name ?? "").trim();
      if (!name || name.length > 120) return { success: false, error: "Invalid name" };
      next.name = name;
    }
    if (patch.tags !== undefined) {
      if (!Array.isArray(patch.tags)) return { success: false, error: "Invalid tags" };
      const tags = [];
      for (const raw of patch.tags) {
        const tag = String(raw ?? "").trim();
        if (!tag) continue;
        if (tag.length > 30) return { success: false, error: "Invalid tag" };
        if (!tags.includes(tag)) tags.push(tag);
      }
      next.tags = tags;
    }
    catalog.assets[assetId] = next;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, asset: next };
  }

  /**
   * Remove a button from its board and from the catalog (logical only; asset/file stay intact).
   * @param {string} buttonId
   */
  async removeButton(buttonId) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const button = catalog.sfxButtons?.[buttonId];
    if (!button) return { success: false, error: "Button not found" };
    for (const board of Object.values(catalog.soundboards ?? {})) {
      if (Array.isArray(board.buttonIds)) {
        board.buttonIds = board.buttonIds.filter((id) => id !== buttonId);
      }
    }
    delete catalog.sfxButtons[buttonId];
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, buttonId, assetId: button.assetId, fileDeleted: false };
  }

  /**
   * Persist a new button order for a board, validating the exact same ID set.
   * @param {string} boardId
   * @param {string[]} orderedIds
   */
  async reorderButtons(boardId, orderedIds) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const board = catalog.soundboards?.[boardId];
    if (!board) return { success: false, error: "Board not found" };
    const current = [...(board.buttonIds ?? [])];
    if (!Array.isArray(orderedIds) || orderedIds.length !== current.length) {
      return { success: false, error: "Invalid order" };
    }
    const currentSet = new Set(current);
    const nextSet = new Set(orderedIds);
    if (nextSet.size !== current.length || orderedIds.some((id) => !currentSet.has(id))) {
      return { success: false, error: "Invalid order" };
    }
    board.buttonIds = [...orderedIds];
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, boardId, buttonIds: [...board.buttonIds] };
  }

  /**
   * Move a button one position earlier/later in the board order.
   * @param {string} buttonId
   * @param {"up"|"down"} direction
   * @param {string} [boardId="default"]
   */
  async moveButton(buttonId, direction, boardId = "default") {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const board = catalog.soundboards?.[boardId];
    if (!board) return { success: false, error: "Board not found" };
    const order = [...(board.buttonIds ?? [])];
    const index = order.indexOf(buttonId);
    if (index < 0) return { success: false, error: "Button not on board" };
    const target = direction === "up" ? index - 1 : direction === "down" ? index + 1 : index;
    if (target < 0 || target >= order.length) {
      return { success: true, boardId, buttonIds: order };
    }
    order.splice(index, 1);
    order.splice(target, 0, buttonId);
    return this.reorderButtons(boardId, order);
  }

  /**
   * Create an organization group on a soundboard.
   * @param {string} boardId
   * @param {string} name
   */
  async createGroup(boardId, name) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    let board = catalog.soundboards?.[boardId];
    if (!board && boardId === "default") {
      board = { id: "default", name: "Default", buttonIds: [], groups: {} };
    }
    if (!board) return { success: false, error: "Board not found" };
    const normalized = this._normalizeBoard(board);
    const label = String(name ?? "").trim();
    if (!label || label.length > 40) return { success: false, error: "Invalid group" };
    if (Object.values(normalized.groups).some((g) => g.name.toLowerCase() === label.toLowerCase())) {
      return { success: false, error: "Group already exists" };
    }
    const groupId = this.worldStore.generateId("group");
    normalized.groups[groupId] = { id: groupId, name: label };
    catalog.soundboards[boardId] = normalized;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, boardId, groupId, group: normalized.groups[groupId] };
  }

  /**
   * Rename an organization group without touching its buttons or files.
   * @param {string} boardId
   * @param {string} groupId
   * @param {string} name
   */
  async renameGroup(boardId, groupId, name) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const board = catalog.soundboards?.[boardId];
    if (!board) return { success: false, error: "Board not found" };
    const normalized = this._normalizeBoard(board);
    const group = normalized.groups[groupId];
    if (!group) return { success: false, error: "Group not found" };
    const label = String(name ?? "").trim();
    if (!label || label.length > 40) return { success: false, error: "Invalid group" };
    const duplicate = Object.values(normalized.groups)
      .some((g) => g.id !== groupId && g.name.toLowerCase() === label.toLowerCase());
    if (duplicate) return { success: false, error: "Group already exists" };
    group.name = label;
    catalog.soundboards[boardId] = normalized;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, boardId, groupId, group };
  }

  /**
   * Delete a group and detach its buttons (logical only).
   * @param {string} boardId
   * @param {string} groupId
   */
  async deleteGroup(boardId, groupId) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const board = catalog.soundboards?.[boardId];
    if (!board) return { success: false, error: "Board not found" };
    const normalized = this._normalizeBoard(board);
    if (!normalized.groups[groupId]) return { success: false, error: "Group not found" };
    delete normalized.groups[groupId];
    for (const button of Object.values(catalog.sfxButtons ?? {})) {
      if (button.groupId === groupId) button.groupId = null;
    }
    catalog.soundboards[boardId] = normalized;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, boardId, groupId };
  }

  /**
   * Remove a logical asset entry only when no references exist. Never deletes a physical file.
   * @param {string} assetId
   */
  async removeAsset(assetId) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    if (!catalog.assets?.[assetId]) return { success: false, error: "Asset not found" };
    this.library.rebuildIndexes();
    const { canDelete, references } = this.library.canDeleteAsset(assetId);
    if (!canDelete) {
      return { success: false, error: "Asset in use", references };
    }
    delete catalog.assets[assetId];
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, assetId, references: [], fileDeleted: false };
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
