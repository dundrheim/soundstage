/**
 * Soundstage — Library
 * Indexes and queries the audio catalog. Provides search, filtering, favorites, and reference tracking.
 */

import { WorldStore } from "./store.mjs";

export class Library {
  /**
   * @param {WorldStore} worldStore
   */
  constructor(worldStore) {
    /** @type {WorldStore} */
    this.worldStore = worldStore;
    /** @type {Map<string, Set<string>>} */
    this._reverseIndex = new Map();
    /** @type {Map<string, Set<string>>} */
    this._tagIndex = new Map();
  }

  /**
   * Build/rebuild all indexes from current catalog
   * @returns {void}
   */
  rebuildIndexes() {
    this._reverseIndex.clear();
    this._tagIndex.clear();

    const catalog = this.worldStore.getCatalog();

    // Build reverse index: assetId -> set of referencing entity IDs
    for (const [assetId, asset] of Object.entries(catalog.assets)) {
      this._reverseIndex.set(assetId, new Set());
    }

    // Index soundboard buttons
    for (const button of Object.values(catalog.sfxButtons)) {
      const refs = this._reverseIndex.get(button.assetId);
      if (refs) refs.add(`button:${button.id}`);
    }

    // Index ambient layers
    for (const layer of Object.values(catalog.ambientLayers)) {
      const refs = this._reverseIndex.get(layer.assetId);
      if (refs) refs.add(`layer:${layer.id}`);
    }

    // Index playlist entries
    for (const entry of Object.values(catalog.playlistEntries)) {
      const refs = this._reverseIndex.get(entry.assetId);
      if (refs) refs.add(`entry:${entry.id}`);
    }

    // Build tag index
    for (const [assetId, asset] of Object.entries(catalog.assets)) {
      for (const tag of asset.tags || []) {
        if (!this._tagIndex.has(tag)) {
          this._tagIndex.set(tag, new Set());
        }
        this._tagIndex.get(tag).add(assetId);
      }
      for (const cat of asset.categories || []) {
        const tagKey = `category:${cat}`;
        if (!this._tagIndex.has(tagKey)) {
          this._tagIndex.set(tagKey, new Set());
        }
        this._tagIndex.get(tagKey).add(assetId);
      }
    }

    console.log("Soundstage | Library indexes rebuilt");
  }

  getChannels(asset) {
    const channels = new Set(asset.categories ?? []);
    const types = { button: "sfx", layer: "ambience", entry: "music" };
    for (const ref of this.getAssetReferences(asset.id)) channels.add(types[ref.split(":")[0]]);
    return [...channels];
  }

  /**
   * Get all assets, optionally filtered
   * @param {Object} [filters]
   * @param {string[]} [filters.categories]
   * @param {string} [filters.folderId] Folder id, or "__none__" for assets without a folder
   * @param {string[]} [filters.tags]
   * @param {string} [filters.query]
   * @param {boolean} [filters.favoritesOnly]
   * @returns {AudioAsset[]}
   */
  getAssets(filters = {}) {
    const catalog = this.worldStore.getCatalog();
    let assets = Object.values(catalog.assets);

    if (filters.categories?.length) {
      assets = assets.filter(a => this.getChannels(a).some(c => filters.categories.includes(c)));
    }

    if (filters.folderId === "__none__") {
      assets = assets.filter(a => !a.folderId);
    } else if (filters.folderId) {
      assets = assets.filter(a => a.folderId === filters.folderId);
    }

    if (filters.tags?.length) {
      assets = assets.filter(a => filters.tags.some(t => a.tags?.includes(t)));
    }

    if (filters.query) {
      const query = filters.query.toLowerCase();
      assets = assets.filter(a =>
        a.name.toLowerCase().includes(query) ||
        a.tags?.some(t => t.toLowerCase().includes(query))
      );
    }

    if (filters.favoritesOnly) {
      const favorites = game.settings.get("soundstage", "userFavorites") || [];
      assets = assets.filter(a => favorites.includes(a.id));
    }

    return assets;
  }

  /**
   * Get asset by ID
   * @param {string} assetId
   * @returns {AudioAsset|null}
   */
  getAsset(assetId) {
    return this.worldStore.getCatalog().assets[assetId] || null;
  }

  /**
   * Get all folders as a tree structure
   * @returns {Folder[]}
   */
  getFolderTree() {
    const catalog = this.worldStore.getCatalog();
    const folders = Object.values(catalog.folders);
    const rootFolders = folders.filter(f => !f.parentId);
    const childrenMap = new Map();

    for (const folder of folders) {
      if (folder.parentId) {
        if (!childrenMap.has(folder.parentId)) childrenMap.set(folder.parentId, []);
        childrenMap.get(folder.parentId).push(folder);
      }
    }

    const visited = new Set();
    const buildTree = (folder) => {
      if (!folder || visited.has(folder.id)) return null;
      visited.add(folder.id);
      const children = (childrenMap.get(folder.id) || [])
        .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0))
        .map(buildTree)
        .filter(Boolean);
      return { ...folder, children };
    };

    return rootFolders
      .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0))
      .map(buildTree)
      .filter(Boolean);
  }

  /**
   * IDs of every descendant folder of a folder (cycle-safe).
   * @param {string} folderId
   * @returns {Set<string>}
   */
  getFolderDescendantIds(folderId) {
    const catalog = this.worldStore.getCatalog();
    const folders = Object.values(catalog.folders ?? {});
    const descendants = new Set();
    const queue = [folderId];
    while (queue.length) {
      const current = queue.shift();
      for (const folder of folders) {
        if ((folder.parentId ?? null) !== current) continue;
        if (folder.id === folderId || descendants.has(folder.id)) continue;
        descendants.add(folder.id);
        queue.push(folder.id);
      }
    }
    return descendants;
  }

  /**
   * Get folder by ID
   * @param {string} folderId
   * @returns {Folder|null}
   */
  getFolder(folderId) {
    return this.worldStore.getCatalog().folders[folderId] || null;
  }

  /**
   * Get all references to an asset
   * @param {string} assetId
   * @returns {string[]}
   */
  getAssetReferences(assetId) {
    const refs = this._reverseIndex.get(assetId);
    return refs ? Array.from(refs) : [];
  }

  /**
   * Check if asset can be deleted (no references)
   * @param {string} assetId
   * @returns {{canDelete: boolean, references: string[]}}
   */
  canDeleteAsset(assetId) {
    const references = this.getAssetReferences(assetId);
    return { canDelete: references.length === 0, references };
  }

  /**
   * Search across all catalog types
   * @param {string} query
   * @returns {{assets: AudioAsset[], soundboards: Soundboard[], layers: AmbientLayer[], mixes: AmbientMix[], playlists: Playlist[], soundscapes: Soundscape[]}}
   */
  searchAll(query) {
    const catalog = this.worldStore.getCatalog();
    const q = query.toLowerCase();

    return {
      assets: Object.values(catalog.assets).filter(a => a.name.toLowerCase().includes(q)),
      soundboards: Object.values(catalog.soundboards).filter(b => b.name.toLowerCase().includes(q)),
      layers: Object.values(catalog.ambientLayers).filter(l => l.name.toLowerCase().includes(q)),
      mixes: Object.values(catalog.ambientMixes).filter(m => m.name.toLowerCase().includes(q)),
      playlists: Object.values(catalog.playlists).filter(p => p.name.toLowerCase().includes(q)),
      soundscapes: Object.values(catalog.soundscapes).filter(s => s.name.toLowerCase().includes(q))
    };
  }

  /**
   * Get user favorites
   * @returns {string[]}
   */
  getFavorites() {
    return game.settings.get("soundstage", "userFavorites") || [];
  }

  /**
   * Toggle favorite status
   * @param {string} assetId
   * @returns {Promise<boolean>} new favorite state
   */
  async toggleFavorite(assetId) {
    const favorites = this.getFavorites();
    const index = favorites.indexOf(assetId);
    let isFavorite;

    if (index >= 0) {
      favorites.splice(index, 1);
      isFavorite = false;
    } else {
      favorites.push(assetId);
      isFavorite = true;
    }

    await game.settings.set("soundstage", "userFavorites", favorites);
    return isFavorite;
  }

  /**
   * Get soundboard by ID
   * @param {string} boardId
   * @returns {Soundboard|null}
   */
  getSoundboard(boardId) {
    return this.worldStore.getCatalog().soundboards[boardId] || null;
  }

  /**
   * Get all soundboards
   * @returns {Soundboard[]}
   */
  getAllSoundboards() {
    return Object.values(this.worldStore.getCatalog().soundboards);
  }

  /**
   * Get SFX button by ID
   * @param {string} buttonId
   * @returns {SFXButton|null}
   */
  getButton(buttonId) {
    return this.worldStore.getCatalog().sfxButtons[buttonId] || null;
  }

  /**
   * Normalize board groups into an ID -> {id, name} map (supports legacy array/string shapes).
   * @param {Soundboard|null} board
   * @returns {Object<string, {id: string, name: string}>}
   */
  _normalizeGroups(board) {
    const raw = board?.groups ?? {};
    const out = {};
    if (Array.isArray(raw)) {
      raw.forEach((entry, index) => {
        const id = typeof entry === "string" ? entry : (entry?.id ?? `group_${index}`);
        const name = typeof entry === "string" ? entry : (entry?.name ?? id);
        if (id) out[id] = { ...(typeof entry === "object" && entry ? entry : {}), id, name };
      });
      return out;
    }
    if (raw && typeof raw === "object") {
      for (const [key, value] of Object.entries(raw)) {
        if (!value) continue;
        const id = typeof value === "object" && value.id ? value.id : key;
        const name = typeof value === "string" ? value : (value.name ?? id);
        if (id) out[id] = { ...(typeof value === "object" ? value : {}), id, name };
      }
    }
    return out;
  }

  /**
   * Get groups belonging to a soundboard.
   * @param {string} boardId
   * @returns {Array<{id: string, name: string}>}
   */
  getGroupsForBoard(boardId) {
    const groups = this._normalizeGroups(this.getSoundboard(boardId));
    const order = this.getSoundboard(boardId)?.groupOrder ?? [];
    const rank = new Map(Array.isArray(order) ? order.map((id, i) => [id, i]) : []);
    return Object.values(groups).sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || a.name.localeCompare(b.name));
  }

  /**
   * Get all buttons for a soundboard (in board order).
   * @param {string} boardId
   * @returns {SFXButton[]}
   */
  getButtonsForBoard(boardId) {
    const board = this.getSoundboard(boardId);
    if (!board) return [];
    return (board.buttonIds ?? []).map(id => this.getButton(id)).filter(Boolean);
  }

  /**
   * All distinct asset tags in the catalog.
   * @returns {string[]}
   */
  getAllTags() {
    const catalog = this.worldStore.getCatalog();
    const tags = new Set();
    for (const asset of Object.values(catalog.assets ?? {})) {
      for (const tag of asset.tags ?? []) {
        if (typeof tag === "string" && tag.trim()) tags.add(tag.trim());
      }
    }
    return Array.from(tags).sort((a, b) => a.localeCompare(b));
  }

  /**
   * Human-readable references blocking asset deletion.
   * @param {string} assetId
   * @returns {string[]}
   */
  getAssetReferenceLabels(assetId) {
    const catalog = this.worldStore.getCatalog();
    return this.getAssetReferences(assetId).map((ref) => {
      const [type, ...rest] = ref.split(":");
      const id = rest.join(":");
      if (type === "button") {
        const label = catalog.sfxButtons?.[id]?.label ?? id;
        return `button:${label} (${id})`;
      }
      if (type === "layer") return `layer:${catalog.ambientLayers?.[id]?.name ?? id}`;
      if (type === "entry") return `entry:${catalog.playlistEntries?.[id]?.label ?? id}`;
      return ref;
    });
  }

  /**
   * Favorite SFX button IDs (user preference).
   * @returns {string[]}
   */
  getButtonFavorites() {
    try {
      return game.settings.get("soundstage", "sfxFavorites") || [];
    } catch (error) {
      return [];
    }
  }

  /** @param {string} buttonId */
  isButtonFavorite(buttonId) {
    return this.getButtonFavorites().includes(buttonId);
  }

  /**
   * Toggle favorite status of a soundboard button in user settings.
   * @param {string} buttonId
   * @returns {Promise<boolean>} new favorite state
   */
  async toggleButtonFavorite(buttonId) {
    const favorites = [...this.getButtonFavorites()];
    const index = favorites.indexOf(buttonId);
    let isFavorite;
    if (index >= 0) {
      favorites.splice(index, 1);
      isFavorite = false;
    } else {
      favorites.push(buttonId);
      isFavorite = true;
    }
    await game.settings.set("soundstage", "sfxFavorites", favorites);
    return isFavorite;
  }

  /**
   * Get ambient layer by ID
   * @param {string} layerId
   * @returns {AmbientLayer|null}
   */
  getLayer(layerId) {
    return this.worldStore.getCatalog().ambientLayers[layerId] || null;
  }

  /**
   * Get all ambient layers
   * @returns {AmbientLayer[]}
   */
  getAllLayers() {
    return Object.values(this.worldStore.getCatalog().ambientLayers);
  }

  /**
   * Get ambient mix by ID
   * @param {string} mixId
   * @returns {AmbientMix|null}
   */
  getMix(mixId) {
    return this.worldStore.getCatalog().ambientMixes[mixId] || null;
  }

  /**
   * Get all ambient mixes
   * @returns {AmbientMix[]}
   */
  getAllMixes() {
    return Object.values(this.worldStore.getCatalog().ambientMixes);
  }

  /**
   * Get playlist by ID
   * @param {string} playlistId
   * @returns {Playlist|null}
   */
  getPlaylist(playlistId) {
    return this.worldStore.getCatalog().playlists[playlistId] || null;
  }

  /**
   * Get all playlists
   * @returns {Playlist[]}
   */
  getAllPlaylists() {
    return Object.values(this.worldStore.getCatalog().playlists);
  }

  /**
   * Get playlist entries in order
   * @param {string} playlistId
   * @returns {PlaylistEntry[]}
   */
  getPlaylistEntries(playlistId) {
    const playlist = this.getPlaylist(playlistId);
    if (!playlist) return [];
    return playlist.entryOrder.map(id => this.worldStore.getCatalog().playlistEntries[id]).filter(Boolean);
  }

  /**
   * Get soundscape by ID
   * @param {string} soundscapeId
   * @returns {Soundscape|null}
   */
  getSoundscape(soundscapeId) {
    return this.worldStore.getCatalog().soundscapes[soundscapeId] || null;
  }

  /**
   * Get all soundscapes
   * @returns {Soundscape[]}
   */
  getAllSoundscapes() {
    return Object.values(this.worldStore.getCatalog().soundscapes);
  }

  /**
   * Get soundscape linked to a scene
   * @param {string} sceneId
   * @returns {Soundscape|null}
   */
  getSoundscapeForScene(sceneId) {
    const link = this.worldStore.getCatalog().sceneLinks[sceneId];
    if (!link) return null;
    return this.getSoundscape(link.soundscapeId);
  }

  /**
   * Get automation by ID
   * @param {string} automationId
   * @returns {Automation|null}
   */
  getAutomation(automationId) {
    return this.worldStore.getCatalog().automations[automationId] || null;
  }

  /**
   * Get all automations
   * @returns {Automation[]}
   */
  getAllAutomations() {
    return Object.values(this.worldStore.getCatalog().automations);
  }

  /**
   * Get enabled automations matching a fact type
   * @param {string} factType
   * @returns {Automation[]}
   */
  getAutomationsForFact(factType) {
    return this.getAllAutomations().filter(a => a.enabled && a.factType === factType);
  }
}

export default Library;
