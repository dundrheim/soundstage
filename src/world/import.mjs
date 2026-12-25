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
  // Keep the live catalog untouched until every logical edit has succeeded.
  async batch(edit) {
    if (!game.user?.isGM) throw new Error("Permission denied");
    if (this.worldStore.readOnly) throw new Error("Catalog unavailable");
    if (this._busy) throw new Error("Import in progress");
    this._busy = true;
    try {
      const store = this.worldStore;
      const draft = structuredClone(store.getCatalog());
      const revision = draft.revision;
      const staged = new ImportManager({ rebuildIndexes() {} }, {
        getCatalog: () => draft,
        generateId: prefix => store.generateId(prefix),
        saveCatalog: async () => ({ success: true })
      });
      const result = await edit(staged, draft);
      if (!game.user?.isGM) throw new Error("Permission denied");
      if (result?.success === false) throw new Error(result.error);
      if (Array.isArray(result) && !result.some(r => r.status === "registered")) return result;
      const saved = await store.saveCatalog(draft, revision);
      if (!saved.success) throw new Error(saved.error);
      this.library.rebuildIndexes();
      return result;
    } finally {
      this._busy = false;
    }
  }

  async editTracks(source, ids, action, target, name) {
    return this.batch(async (manager, catalog) => {
      const list = catalog.playlists[source];
      const selected = new Set(ids);
      const order = list?.entryOrder.filter(id => selected.has(id));
      if (!order?.length || order.length !== selected.size || !["copy","move","remove"].includes(action))
        throw new Error("Invalid selection");
      if (action !== "remove") {
        if (!target && name) {
          const created = await manager.createPlaylist(name);
          if (!created.success) return created;
          target = created.playlistId;
        }
        const dest = catalog.playlists[target];
        if (!dest || (source === target && action === "move")) throw new Error("Invalid playlist");
        for (const id of order) {
          const entry = catalog.playlistEntries[id];
          if (!entry) throw new Error("Entry not found");
          if (action === "copy") {
            const copy = await manager.addPlaylistEntry(target, entry.assetId, { label: entry.label });
            if (!copy.success) return copy;
          } else dest.entryOrder.push(id);
        }
      }
      if (action !== "copy") list.entryOrder = list.entryOrder.filter(id => !selected.has(id));
      if (action === "remove") for (const id of order) delete catalog.playlistEntries[id];
      return { success: true, target };
    });
  }


  /**
   * Upload files to the world data source and register them in the catalog.
   * Foundry v14 signature: FilePicker.implementation.upload(source, path, file, body={}, options={})
   * (foundry.mjs 33752). One file per request; every item reports its own result (R-06).
   * Files may carry a relative path (folder import / dropped folders): the path is mirrored in the
   * data source and in logical library subfolders under `targetFolderId`. Files pointing to an
   * already registered locator are reused instead of uploaded again (no duplicate physical files).
   * @param {File[]} files
   * @param {string|null} [targetFolderId]
   * @param {{categories?: string[], tags?: string[]}} [options]
   * @returns {Promise<Object[]>}
   */
  async importFiles(files, targetFolderId = null, options = {}) {
    if (!game.user?.isGM) return files.map(file => ({ itemId: file.name, status: "failed", error: "Permission denied" }));
    const results = [];
    const catalog = this.worldStore.getCatalog();
    const uploadRoot = `worlds/${game.world?.id ?? "world"}/soundstage`;
    let hasChanges = false;

    const picker = foundry.applications.apps.FilePicker.implementation;
    await this._ensureDirectory(picker, uploadRoot);

    const categories = Array.isArray(options.categories)
      ? this._sanitizeCategories(options.categories)
      : ["sfx"];
    const tags = Array.isArray(options.tags) ? this._sanitizeTags(options.tags) : [];

    for (const file of files) {
      options.progress?.();
      const rawRelative = typeof file?.relativePath === "string"
        ? file.relativePath
        : (typeof file?.webkitRelativePath === "string" ? file.webkitRelativePath : "");
      const relativePath = rawRelative.replace(/\\/g, "/").replace(/^\/+/, "");
      const segments = relativePath.split("/").filter(Boolean);
      const fileName = segments.length ? segments[segments.length - 1] : (file?.name ?? "");
      const itemId = relativePath || file?.name || "file";

      try {
        const directorySegments = segments.slice(0, -1);
        if (segments.some(segment => segment === "." || segment === "..") || fileName !== file.name)
          throw new Error("Invalid file path");
        let folderId = targetFolderId;
        let uploadPath = uploadRoot;

        if (directorySegments.length) {
          const ensured = this._ensureCatalogFolderPath(directorySegments, targetFolderId);
          folderId = ensured.folderId;
          if (ensured.created) hasChanges = true;
          uploadPath = [uploadRoot, ...directorySegments].join("/");
          await this._ensureNestedDirectory(picker, uploadRoot, directorySegments);
        }

        const expectedLocator = `${uploadPath}/${fileName}`;
        const existing = Object.values(catalog.assets ?? {}).find((asset) => asset?.locator === expectedLocator);
        if (existing) {
          results.push({ itemId, status: "registered", assetId: existing.id, existing: true });
          continue;
        }

        const uploadResult = await picker.upload("data", uploadPath, file);

        if (!uploadResult?.path) {
          results.push({ itemId, status: "failed", error: "Upload failed" });
          continue;
        }

        const assetId = this.worldStore.generateId("asset");
        const asset = {
          id: assetId,
          name: fileName.replace(/\.[^/.]+$/, ""),
          folderId,
          tags: [...tags],
          categories: [...categories],
          origin: "upload",
          locator: uploadResult.path,
          ownership: "managed",
          duration: null,
          format: file.type || null,
          metadata: { size: file.size }
        };

        catalog.assets[assetId] = asset;
        hasChanges = true;

        results.push({ itemId, status: "registered", assetId });
      } catch (error) {
        results.push({ itemId, status: "failed", error: error.message });
      }
    }

    if (hasChanges) {
      await this._saveCatalog();
      this.library.rebuildIndexes();
    }

    return results;
  }

  /**
   * Sanitize channel categories against the known audio channels.
   * @param {string[]} raw
   * @returns {string[]}
   * @private
   */
  _sanitizeCategories(raw) {
    const allowed = ["sfx", "ambience", "music"];
    const categories = [];
    for (const value of raw) {
      const category = String(value ?? "").trim().toLowerCase();
      if (allowed.includes(category) && !categories.includes(category)) categories.push(category);
    }
    return categories;
  }

  /**
   * Sanitize tag strings using the same limits as updateAsset.
   * @param {string[]} raw
   * @returns {string[]}
   * @private
   */
  _sanitizeTags(raw) {
    const tags = [];
    for (const value of raw) {
      const tag = String(value ?? "").trim();
      if (!tag || tag.length > 30 || tags.includes(tag)) continue;
      tags.push(tag);
    }
    return tags;
  }

  /**
   * Find or create logical subfolders for relative path segments under a parent folder.
   * The created folders are persisted by the caller's catalog save.
   * @param {string[]} segments
   * @param {string|null} baseFolderId
   * @returns {{folderId: string|null, created: boolean}}
   * @private
   */
  _ensureCatalogFolderPath(segments, baseFolderId) {
    const catalog = this.worldStore.getCatalog();
    catalog.folders ??= {};
    let parentId = baseFolderId ?? null;
    let created = false;
    for (const raw of segments) {
      const name = String(raw ?? "").trim().slice(0, 80) || "Folder";
      const existing = Object.values(catalog.folders).find(
        (folder) => (folder.parentId ?? null) === parentId
          && String(folder.name ?? "").toLowerCase() === name.toLowerCase()
      );
      if (existing) {
        parentId = existing.id;
        continue;
      }
      const folderId = this.worldStore.generateId("folder");
      const siblings = Object.values(catalog.folders).filter((folder) => (folder.parentId ?? null) === parentId);
      const sortOrder = siblings.reduce((max, folder) => Math.max(max, Number(folder.sortOrder) || 0), 0) + 1;
      catalog.folders[folderId] = { id: folderId, name, parentId, sortOrder };
      parentId = folderId;
      created = true;
    }
    return { folderId: parentId, created };
  }


  // Called on the staged manager. Keep the picker path intact and never upload a copy.
  registerPath(path, { folderId, categories, media }) {
    if (!game.user?.isGM) throw new Error("Permission denied");
    const parsed = new URL(path, "https://foundry.invalid/");
    if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password ||
        parsed.search || parsed.hash || !Object.hasOwn(CONST.AUDIO_FILE_EXTENSIONS,
          parsed.pathname.split(".").pop().toLowerCase())) throw new Error("Invalid audio path");
    const catalog = this.worldStore.getCatalog();
    if (folderId && !catalog.folders[folderId]) throw new Error("Folder not found");
    const existing = Object.values(catalog.assets).find(asset => asset.locator === path);
    const name = decodeURIComponent(parsed.pathname.split("/").pop());
    const id = existing?.id ?? this.worldStore.generateId("asset");
    if (!existing) catalog.assets[id] = {
      id, name: name.replace(/\.[^.]+$/, ""), folderId, categories, tags: [],
      locator: path, origin: "native", ownership: "native", duration: null, metadata: {}
    };
    if (!existing && media) {
      const { title, source, videoId, format, size, duration } = media;
      Object.assign(catalog.assets[id], { name: title.trim().slice(0, 120), duration,
        metadata: { title, source, videoId, format, size } });
    }
    return { itemId: name, status: "registered", assetId: id, existing: Boolean(existing) };
  }

  async importUrl(url, options = {}) {
    if (!game.user?.isGM) return { itemId: url, status: "failed", error: "Permission denied" };
    try {
      const parsed = new URL(url);
      if (parsed.username || parsed.password || !["http:", "https:"].includes(parsed.protocol)) {
        return { itemId: url, status: "failed", error: "Invalid protocol" };
      }

      const catalog = this.worldStore.getCatalog();
      const folderId = options.folderId || null;
      if (folderId && !catalog.folders?.[folderId]) {
        return { itemId: url, status: "failed", error: "Folder not found" };
      }
      const existing = Object.values(catalog.assets ?? {}).find((asset) => asset?.locator === url);
      if (existing) {
        return { itemId: url, status: "registered", assetId: existing.id, existing: true };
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
        folderId,
        tags: Array.isArray(options.tags) ? this._sanitizeTags(options.tags) : [],
        categories: Array.isArray(options.categories) ? this._sanitizeCategories(options.categories) : ["music"],
        origin: "url",
        locator: url,
        ownership: "external",
        duration: null,
        format: contentType,
        metadata: {}
      };

      catalog.assets[assetId] = asset;
      await this._saveCatalog();
      this.library.rebuildIndexes();

      return { itemId: url, status: "registered", assetId };
    } catch (error) {
      return { itemId: url, status: "failed", error: error.message };
    }
  }

  async importNativePlaylist(playlistId) {
    if (!game.user?.isGM) return { itemId: playlistId, status: "failed", error: "Permission denied" };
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

      // Reuse an existing asset that already references the same file instead of duplicating it.
      const existing = Object.values(catalog.assets ?? {})
        .find((candidate) => candidate?.locator === sound.path);
      let assetId = existing?.id;
      let asset = existing;
      if (!assetId) {
        assetId = this.worldStore.generateId("asset");
        asset = {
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
      }

      const entryId = this.worldStore.generateId("entry");
      const entry = {
        id: entryId,
        assetId,
        label: sound.name || asset.name
      };
      catalog.playlistEntries[entryId] = entry;
      entryIds.push(entryId);
      entryResults.push({ assetId, entryId, label: entry.label, existing: Boolean(existing) });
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
      (id) => catalog.sfxButtons[id]?.assetId === assetId && (!groupId || catalog.sfxButtons[id].groupId === groupId)
    );
    if (existingButtonId && !options.duplicate) {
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
    if (patch.gain !== undefined) {
      if (!Number.isFinite(patch.gain) || patch.gain < 0 || patch.gain > 1) return { success:false, error:"Invalid gain" };
      next.gain = patch.gain;
    }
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
   * Update logical asset metadata (name/tags/folder/categories). Never touches physical files.
   * @param {string} assetId
   * @param {{name?: string, tags?: string[], folderId?: string|null, categories?: string[]}} patch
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
    if (patch.folderId !== undefined) {
      const folderId = patch.folderId || null;
      if (folderId && !catalog.folders?.[folderId]) return { success: false, error: "Folder not found" };
      next.folderId = folderId;
    }
    if (patch.categories !== undefined) {
      if (!Array.isArray(patch.categories)) return { success: false, error: "Invalid categories" };
      const allowed = ["sfx", "ambience", "music"];
      const categories = [];
      for (const raw of patch.categories) {
        const category = String(raw ?? "").trim().toLowerCase();
        if (!allowed.includes(category)) return { success: false, error: "Invalid category" };
        if (!categories.includes(category)) categories.push(category);
      }
      next.categories = categories;
    }
    catalog.assets[assetId] = next;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, asset: next };
  }

  /**
   * Create a logical library folder (never touches files). GM structural edit (R-05).
   * @param {string} name
   * @param {string|null} [parentId=null]
   */
  async createFolder(name, parentId = null) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    catalog.folders ??= {};
    const label = String(name ?? "").trim();
    if (!label || label.length > 80) return { success: false, error: "Invalid name" };
    const parent = parentId || null;
    if (parent && !catalog.folders[parent]) return { success: false, error: "Parent folder not found" };
    const siblings = Object.values(catalog.folders).filter((folder) => (folder.parentId ?? null) === parent);
    if (siblings.some((folder) => String(folder.name ?? "").toLowerCase() === label.toLowerCase())) {
      return { success: false, error: "Folder already exists" };
    }
    const folderId = this.worldStore.generateId("folder");
    const sortOrder = siblings.reduce((max, folder) => Math.max(max, Number(folder.sortOrder) || 0), 0) + 1;
    const folder = { id: folderId, name: label, parentId: parent, sortOrder };
    catalog.folders[folderId] = folder;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, folderId, folder };
  }

  /**
   * Rename a logical library folder (never touches assets or files).
   * @param {string} folderId
   * @param {string} name
   */
  async renameFolder(folderId, name) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const folder = catalog.folders?.[folderId];
    if (!folder) return { success: false, error: "Folder not found" };
    const label = String(name ?? "").trim();
    if (!label || label.length > 80) return { success: false, error: "Invalid name" };
    const duplicate = Object.values(catalog.folders)
      .some((other) => other.id !== folderId
        && (other.parentId ?? null) === (folder.parentId ?? null)
        && String(other.name ?? "").toLowerCase() === label.toLowerCase());
    if (duplicate) return { success: false, error: "Folder already exists" };
    catalog.folders[folderId] = { ...folder, name: label };
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, folder: catalog.folders[folderId] };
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
    if (Array.isArray(normalized.groupOrder)) normalized.groupOrder = normalized.groupOrder.filter(id => id !== groupId);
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
  /**
   * Validate and normalize Ambient Mix links against existing ambient layers.
   * @param {Object} rawLinks
   * @returns {{success: boolean, links?: Object, error?: string}}
   * @private
   */
  _normalizeMixLinks(rawLinks) {
    if (!rawLinks || typeof rawLinks !== "object" || Array.isArray(rawLinks)) {
      return { success: false, error: "Invalid links" };
    }
    const catalog = this.worldStore.getCatalog();
    const layers = catalog.ambientLayers ?? {};
    const links = {};
    for (const [key, raw] of Object.entries(rawLinks)) {
      if (["__proto__", "constructor", "prototype"].includes(key)) continue;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return { success: false, error: "Invalid links" };
      }
      const layerId = raw.layerId || key;
      if (!layerId || !layers[layerId]) return { success: false, error: "Layer not found" };
      const gain = Number(raw.gain);
      const fadeIn = Number(raw.fadeIn);
      const fadeOut = Number(raw.fadeOut);
      links[layerId] = {
        layerId,
        active: Boolean(raw.active),
        gain: Number.isFinite(gain) ? Math.max(0, Math.min(1, gain)) : 1,
        fadeIn: Number.isFinite(fadeIn) ? Math.max(0, Math.min(60000, fadeIn)) : 0,
        fadeOut: Number.isFinite(fadeOut) ? Math.max(0, Math.min(60000, fadeOut)) : 0
      };
    }
    return { success: true, links };
  }

  /**
   * Create a catalog Ambient Layer from an existing library asset (GM only).
   * Reuses an existing layer for the same asset to avoid duplicate references.
   * @param {string} assetId
   * @param {{name?: string}} [options]
   */
  async createAmbientLayer(assetId, options = {}) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const asset = catalog.assets?.[assetId];
    if (!asset) return { success: false, error: "Asset not found" };
    const existing = Object.values(catalog.ambientLayers ?? {}).find((layer) => layer.assetId === assetId);
    if (existing && !options.duplicate) {
      return { success: true, layerId: existing.id, layer: existing, existing: true };
    }
    const layerId = this.worldStore.generateId("layer");
    const name = String(options.name ?? asset.name ?? "").trim().slice(0, 80) || asset.name;
    const layer = { id: layerId, assetId, name, loopParams: { loop: true } };
    catalog.ambientLayers[layerId] = layer;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, layerId, layer, existing: false };
  }

  /**
   * Update a catalog Ambient Layer label (never touches the asset file).
   * @param {string} layerId
   * @param {{name?: string}} patch
   */
  async updateAmbientLayer(layerId, patch = {}) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const layer = catalog.ambientLayers?.[layerId];
    if (!layer) return { success: false, error: "Layer not found" };
    const next = { ...layer };
    if (patch.name !== undefined) {
      const name = String(patch.name ?? "").trim();
      if (!name || name.length > 80) return { success: false, error: "Invalid name" };
      next.name = name;
    }
    if (patch.icon !== undefined) {
      if (!/^fa-[a-z0-9-]+$/i.test(patch.icon)) return {success:false,error:"Invalid icon"};
      next.icon = patch.icon;
      next.image = null;
    }
    if (patch.color !== undefined) {
      if (!/^#[0-9a-f]{6}$/i.test(patch.color)) return {success:false,error:"Invalid color"};
      next.color = patch.color;
    }
    if (patch.image !== undefined) {
      if (!this._isValidImageReference(patch.image)) return {success:false,error:"Invalid image"};
      next.image = patch.image;
    }
    catalog.ambientLayers[layerId] = next;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, layer: next };
  }

  /**
   * Remove a logical ambient layer; blocked while referenced by any Ambient Mix (R-08).
   * @param {string} layerId
   */
  async removeAmbientLayer(layerId) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const layer = catalog.ambientLayers?.[layerId];
    if (!layer) return { success: false, error: "Layer not found" };
    const references = Object.values(catalog.ambientMixes ?? {})
      .filter((mix) => mix?.links && Object.prototype.hasOwnProperty.call(mix.links, layerId))
      .map((mix) => mix.id);
    if (references.length) return { success: false, error: "Layer in use", references };
    delete catalog.ambientLayers[layerId];
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, layerId, fileDeleted: false };
  }

  /**
   * Create an empty Ambient Mix in the catalog (GM structural edit).
   * @param {string} name
   */
  async createAmbientMix(name) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const label = String(name ?? "").trim();
    if (!label || label.length > 80) return { success: false, error: "Invalid name" };
    const duplicate = Object.values(catalog.ambientMixes ?? {})
      .some((mix) => String(mix?.name ?? "").toLowerCase() === label.toLowerCase());
    if (duplicate) return { success: false, error: "Mix already exists" };
    const mixId = this.worldStore.generateId("mix");
    const mix = { id: mixId, name: label, links: {} };
    catalog.ambientMixes[mixId] = mix;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, mixId, mix };
  }

  /**
   * Update an Ambient Mix name and/or links (GM structural edit; logical only).
   * @param {string} mixId
   * @param {{name?: string, links?: Object}} patch
   */
  async updateAmbientMix(mixId, patch = {}) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const mix = catalog.ambientMixes?.[mixId];
    if (!mix) return { success: false, error: "Mix not found" };
    const next = { ...mix, links: { ...(mix.links ?? {}) } };
    if (patch.name !== undefined) {
      const label = String(patch.name ?? "").trim();
      if (!label || label.length > 80) return { success: false, error: "Invalid name" };
      const duplicate = Object.values(catalog.ambientMixes ?? {})
        .some((other) => other.id !== mixId && String(other.name ?? "").toLowerCase() === label.toLowerCase());
      if (duplicate) return { success: false, error: "Mix already exists" };
      next.name = label;
    }
    if (patch.links !== undefined) {
      const normalized = this._normalizeMixLinks(patch.links);
      if (!normalized.success) return normalized;
      next.links = normalized.links;
    }
    catalog.ambientMixes[mixId] = next;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, mix: next };
  }

  /**
   * Delete an Ambient Mix (logical only; layers, buttons, assets and files remain intact).
   * @param {string} mixId
   */
  async deleteAmbientMix(mixId) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    if (!catalog.ambientMixes?.[mixId]) return { success: false, error: "Mix not found" };
    delete catalog.ambientMixes[mixId];
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, mixId };
  }

  /**
   * Explicitly persist the current operational layer state into a saved Ambient Mix (R-31).
   * Only called from the explicit save action; operational changes never edit saved mixes by themselves.
   * @param {string} mixId
   * @param {Object} layerState
   */
  async saveAmbientMix(mixId, layerState = {}) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const mix = catalog.ambientMixes?.[mixId];
    if (!mix) return { success: false, error: "Mix not found" };
    if (!layerState || typeof layerState !== "object" || Array.isArray(layerState)) {
      return { success: false, error: "Invalid state" };
    }
    const transitionMs = Number(layerState.transitionMs);
    const fallback = Number.isFinite(transitionMs) ? Math.max(0, transitionMs) : 0;
    const rawLinks = {};
    for (const [key, entry] of Object.entries(layerState)) {
      if (["activeMixId", "transitionMs", "transitionSeq", "__proto__", "constructor", "prototype"].includes(key)) continue;
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const layerId = entry.layerId || key;
      if (!catalog.ambientLayers?.[layerId]) continue;
      const fadeIn = Number(entry.fadeIn);
      const fadeOut = Number(entry.fadeOut);
      const gain = Number(entry.gain);
      rawLinks[layerId] = {
        layerId,
        active: Boolean(entry.active),
        gain: Number.isFinite(gain) ? gain : 1,
        fadeIn: Number.isFinite(fadeIn) ? fadeIn : fallback,
        fadeOut: Number.isFinite(fadeOut) ? fadeOut : fallback
      };
    }
    const normalized = this._normalizeMixLinks(rawLinks);
    if (!normalized.success) return normalized;
    const next = { ...mix, links: normalized.links };
    catalog.ambientMixes[mixId] = next;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, mix: next };
  }

  /**
   * Create a Music playlist in the catalog (GM structural edit).
   * @param {string} name
   */
  async createPlaylist(name) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const label = String(name ?? "").trim();
    if (!label || label.length > 80) return { success: false, error: "Invalid name" };
    const duplicate = Object.values(catalog.playlists ?? {})
      .some((playlist) => String(playlist?.name ?? "").toLowerCase() === label.toLowerCase());
    if (duplicate) return { success: false, error: "Playlist already exists" };
    const playlistId = this.worldStore.generateId("playlist");
    const playlist = { id: playlistId, name: label, entryOrder: [], nativeSourceId: null };
    catalog.playlists[playlistId] = playlist;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, playlistId, playlist };
  }

  /**
   * Rename a Music playlist (logical only; entries and files remain intact).
   * @param {string} playlistId
   * @param {{name?: string}} patch
   */
  async updatePlaylist(playlistId, patch = {}) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const playlist = catalog.playlists?.[playlistId];
    if (!playlist) return { success: false, error: "Playlist not found" };
    const next = { ...playlist, entryOrder: [...(playlist.entryOrder ?? [])] };
    if (patch.name !== undefined) {
      const label = String(patch.name ?? "").trim();
      if (!label || label.length > 80) return { success: false, error: "Invalid name" };
      const duplicate = Object.values(catalog.playlists ?? {})
        .some((other) => other.id !== playlistId && String(other.name ?? "").toLowerCase() === label.toLowerCase());
      if (duplicate) return { success: false, error: "Playlist already exists" };
      next.name = label;
    }
    catalog.playlists[playlistId] = next;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, playlistId, playlist: next };
  }

  /**
   * Delete a Music playlist and its logical entries. Assets and files are never deleted (R-08).
   * @param {string} playlistId
   */
  async deletePlaylist(playlistId) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const playlist = catalog.playlists?.[playlistId];
    if (!playlist) return { success: false, error: "Playlist not found" };
    for (const entryId of playlist.entryOrder ?? []) {
      delete catalog.playlistEntries?.[entryId];
    }
    delete catalog.playlists[playlistId];
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, playlistId, fileDeleted: false };
  }

  /**
   * Add an existing library asset as a playlist entry (two entries may point to the same asset).
   * @param {string} playlistId
   * @param {string} assetId
   * @param {{label?: string}} [options]
   */
  async addPlaylistEntry(playlistId, assetId, options = {}) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const playlist = catalog.playlists?.[playlistId];
    if (!playlist) return { success: false, error: "Playlist not found" };
    const asset = catalog.assets?.[assetId];
    if (!asset) return { success: false, error: "Asset not found" };
    const entryId = this.worldStore.generateId("entry");
    const label = String(options.label ?? asset.name ?? "").trim().slice(0, 120) || asset.name;
    const entry = { id: entryId, assetId, label };
    catalog.playlistEntries[entryId] = entry;
    playlist.entryOrder = [...(playlist.entryOrder ?? []), entryId];
    catalog.playlists[playlistId] = playlist;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, playlistId, entryId, entry };
  }

  /**
   * Rename a playlist entry label (logical only).
   * @param {string} playlistId
   * @param {string} entryId
   * @param {{label?: string}} patch
   */
  async updatePlaylistEntry(playlistId, entryId, patch = {}) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const playlist = catalog.playlists?.[playlistId];
    if (!playlist) return { success: false, error: "Playlist not found" };
    if (!(playlist.entryOrder ?? []).includes(entryId)) return { success: false, error: "Entry not found" };
    const entry = catalog.playlistEntries?.[entryId];
    if (!entry) return { success: false, error: "Entry not found" };
    const next = { ...entry };
    if (patch.label !== undefined) {
      const label = String(patch.label ?? "").trim();
      if (!label || label.length > 120) return { success: false, error: "Invalid label" };
      next.label = label;
    }
    catalog.playlistEntries[entryId] = next;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, playlistId, entryId, entry: next };
  }

  /**
   * Remove a playlist entry (logical only; asset and file remain).
   * @param {string} playlistId
   * @param {string} entryId
   */
  async removePlaylistEntry(playlistId, entryId) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const playlist = catalog.playlists?.[playlistId];
    if (!playlist) return { success: false, error: "Playlist not found" };
    if (!(playlist.entryOrder ?? []).includes(entryId)) return { success: false, error: "Entry not found" };
    playlist.entryOrder = playlist.entryOrder.filter((id) => id !== entryId);
    catalog.playlists[playlistId] = playlist;
    delete catalog.playlistEntries?.[entryId];
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, playlistId, entryId, fileDeleted: false };
  }

  /**
   * Persist the exact saved order of playlist entries (drag & drop reorder).
   * @param {string} playlistId
   * @param {string[]} entryIds
   */
  async reorderPlaylistEntries(playlistId, entryIds) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const playlist = catalog.playlists?.[playlistId];
    if (!playlist) return { success: false, error: "Playlist not found" };
    const current = [...(playlist.entryOrder ?? [])];
    if (!Array.isArray(entryIds) || entryIds.length !== current.length) {
      return { success: false, error: "Invalid order" };
    }
    const unique = new Set(entryIds);
    if (unique.size !== entryIds.length || entryIds.some((id) => !current.includes(id))) {
      return { success: false, error: "Invalid order" };
    }
    playlist.entryOrder = [...entryIds];
    catalog.playlists[playlistId] = playlist;
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, playlistId, entryOrder: [...entryIds] };
  }

  /**
   * Move a playlist entry one position earlier/later (keyboard alternative to drag & drop).
   * @param {string} playlistId
   * @param {string} entryId
   * @param {"up"|"down"} direction
   */
  async movePlaylistEntry(playlistId, entryId, direction) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const playlist = catalog.playlists?.[playlistId];
    if (!playlist) return { success: false, error: "Playlist not found" };
    const order = [...(playlist.entryOrder ?? [])];
    const index = order.indexOf(entryId);
    if (index < 0) return { success: false, error: "Entry not found" };
    const target = direction === "up" ? index - 1 : direction === "down" ? index + 1 : -1;
    if (target < 0 || target >= order.length) return { success: false, error: "Invalid move" };
    [order[index], order[target]] = [order[target], order[index]];
    return this.reorderPlaylistEntries(playlistId, order);
  }

  /**
   * Move a logical library folder under another parent (or to the root), rejecting cycles.
   * @param {string} folderId
   * @param {string|null} [parentId=null]
   */
  async moveFolder(folderId, parentId = null) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const folder = catalog.folders?.[folderId];
    if (!folder) return { success: false, error: "Folder not found" };
    const parent = parentId || null;
    if (parent === folderId) return { success: false, error: "Invalid move" };
    if (parent && !catalog.folders[parent]) return { success: false, error: "Parent folder not found" };
    if (parent && this.library.getFolderDescendantIds(folderId).has(parent)) {
      return { success: false, error: "Invalid move" };
    }
    if ((folder.parentId ?? null) === parent) return { success: true, folder };
    const siblings = Object.values(catalog.folders)
      .filter((other) => other.id !== folderId && (other.parentId ?? null) === parent);
    if (siblings.some((other) => String(other.name ?? "").toLowerCase() === String(folder.name ?? "").toLowerCase())) {
      return { success: false, error: "Folder already exists" };
    }
    const sortOrder = siblings.reduce((max, other) => Math.max(max, Number(other.sortOrder) || 0), 0) + 1;
    catalog.folders[folderId] = { ...folder, parentId: parent, sortOrder };
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, folder: catalog.folders[folderId] };
  }

  /**
   * Move a logical asset to another folder (or to the root); files are never moved or copied.
   * @param {string} assetId
   * @param {string|null} [folderId=null]
   */
  async moveAsset(assetId, folderId = null) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const catalog = this.worldStore.getCatalog();
    const asset = catalog.assets?.[assetId];
    if (!asset) return { success: false, error: "Asset not found" };
    const folder = folderId || null;
    if (folder && !catalog.folders?.[folder]) return { success: false, error: "Folder not found" };
    catalog.assets[assetId] = { ...asset, folderId: folder };
    await this._saveCatalog();
    this.library.rebuildIndexes();
    return { success: true, assetId, folderId: folder, fileMoved: false };
  }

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

  /**
   * Ensure nested subdirectories exist under an already ensured root (folder import).
   * FilePicker.createDirectory creates a single level per call (Foundry 14.371).
   * @param {object} picker
   * @param {string} root
   * @param {string[]} segments
   * @private
   */
  async _ensureNestedDirectory(picker, root, segments) {
    this._ensuredDirs ??= new Set();
    let current = root;
    for (const segment of segments) {
      current = `${current}/${segment}`;
      if (this._ensuredDirs.has(current)) continue;
      try {
        await picker.createDirectory("data", current);
      } catch (error) {
        // Existing directory or insufficient permission; the upload result reports real failures.
      }
      this._ensuredDirs.add(current);
    }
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
