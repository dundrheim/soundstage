/**
 * Soundstage — World Store
 * Manages the per-world catalog storage using ClientSettings.
 * Handles versioning, validation, and migration.
 */

/** @typedef {import("../../types.mjs").Catalog} Catalog */
/** @typedef {import("../../types.mjs").CatalogSchema} CatalogSchema */

const CATALOG_SCHEMA_VERSION = 1;
const CATALOG_KEY = "catalog";

export class WorldStore {
  /**
   * @param {CatalogSchema} [initialData]
   */
  constructor(initialData = null) {
    /** @type {Catalog|null} */
    this._catalog = initialData;
    /** @type {number} */
    this._revision = 0;
    /** @type {boolean} */
    this._loaded = false;
  }

  /**
   * Initialize the store (called in init hook)
   * @returns {Promise<void>}
   */
  async initialize() {
    // In init, we only prepare the in-memory structure
    // Actual loading happens in ready hook
    this._catalog = this._createEmptyCatalog();
    this._loaded = false;
    console.log("Soundstage | WorldStore initialized");
  }

  /**
   * Load catalog from ClientSettings (called in ready hook)
   * @returns {Promise<Catalog>}
   */
  async loadCatalog() {
    if (this._loaded) return this._catalog;

    try {
      const stored = game.settings.get("soundstage", CATALOG_KEY);
      if (stored && this._validateCatalog(stored)) {
        this._catalog = structuredClone(stored);
        this._revision = stored.revision || 0;
        console.log(`Soundstage | Catalog loaded (rev ${this._revision})`);
      } else {
        this._catalog = this._createEmptyCatalog();
        this._readOnly = stored != null && (typeof stored !== "object" || Array.isArray(stored) || Object.keys(stored).length > 0);
      }
    } catch (error) {
      this._readOnly = true;
      console.error("Soundstage | Failed to load catalog:", error);
      this._catalog = this._createEmptyCatalog();
    }

    this._loaded = true;
    return this._catalog;
  }

  /**
   * Get the current catalog (read-only)
   * @returns {Catalog}
   */
  getCatalog() {
    if (!this._loaded) {
      console.warn("Soundstage | Catalog accessed before load");
    }
    return this._catalog;
  }

  /**
   * Apply a catalog received from another client (updateSetting broadcast) when its revision is
   * newer than the one loaded locally. Returns true when the local catalog was replaced.
   * @param {Catalog} stored
   * @returns {boolean}
   */
  applyStoredCatalog(stored) {
    if (!stored || !this._validateCatalog(stored)) return false;
    const incomingRevision = Number(stored.revision) || 0;
    if (this._loaded && incomingRevision <= this._revision) return false;
    this._catalog = stored;
    this._readOnly = false;
    this._revision = incomingRevision;
    this._loaded = true;
    console.log(`Soundstage | Catalog synced from world (rev ${this._revision})`);
    return true;
  }

  get readOnly() {
    return Boolean(this._readOnly);
  }

  /**
   * Get current revision
   * @returns {number}
   */
  getRevision() {
    return this._revision;
  }

  /**
   * Save catalog to ClientSettings
   * Only callable by authorized GM (enforced by coordinator)
   * @param {Catalog} catalog
   * @param {number} baseRevision
   * @returns {Promise<{success: boolean, revision?: number, error?: string}>}
   */
  async saveCatalog(catalog, baseRevision) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    if (this._readOnly) return { success: false, error: "Catalog unavailable. Restore a valid catalog before saving." };
    if (this._saving) return { success: false, error: "Catalog save in progress" };
    // Validate revision match (optimistic locking)
    if (baseRevision !== this._revision) {
      return {
        success: false,
        error: `Revision mismatch: expected ${this._revision}, got ${baseRevision}`
      };
    }

    // Validate catalog structure
    if (!this._validateCatalog(catalog)) {
      return { success: false, error: "Invalid catalog structure" };
    }

    // Increment revision
    const newRevision = this._revision + 1;
    const catalogToSave = { ...catalog, revision: newRevision, schemaVersion: CATALOG_SCHEMA_VERSION };

    try {
      this._saving = true;
      await game.settings.set("soundstage", CATALOG_KEY, catalogToSave);
      this._catalog = structuredClone(catalogToSave);
      this._revision = newRevision;
      console.log(`Soundstage | Catalog saved (rev ${newRevision})`);
      return { success: true, revision: newRevision };
    } catch (error) {
      console.error("Soundstage | Failed to save catalog:", error);
      return { success: false, error: error.message };
    } finally { this._saving = false; }
  }

  /**
   * Create an empty catalog structure
   * @returns {Catalog}
   * @private
   */
  _createEmptyCatalog() {
    return {
      schemaVersion: CATALOG_SCHEMA_VERSION,
      worldId: game.world?.id || "unknown",
      revision: 0,
      folders: {},
      assets: {},
      soundboards: {},
      sfxButtons: {},
      ambientLayers: {},
      ambientMixes: {},
      playlists: {},
      playlistEntries: {},
      soundscapes: {},
      sceneLinks: {},
      automations: {},
      tags: {}
    };
  }

  /**
   * Validate catalog structure
   * @param {any} catalog
   * @returns {boolean}
   * @private
   */
  _validateCatalog(catalog) {
    if (!catalog || typeof catalog !== "object") return false;
    if (catalog.schemaVersion !== CATALOG_SCHEMA_VERSION) return false;
    if (typeof catalog.revision !== "number") return false;
    if (!catalog.worldId) return false;
    // References are always resolved in the current world (DATA_MODEL): never load another world's catalog.
    const worldId = game.world?.id ?? "unknown";
    if (catalog.worldId !== worldId) return false;

    // Check required collections exist
    const requiredCollections = [
      "folders", "assets", "soundboards", "sfxButtons",
      "ambientLayers", "ambientMixes", "playlists", "playlistEntries",
      "soundscapes", "sceneLinks", "automations", "tags"
    ];

    return requiredCollections.every(key => catalog[key] && typeof catalog[key] === "object" && !Array.isArray(catalog[key]));
  }

  /**
   * Generate a new stable ID
   * @param {string} prefix
   * @returns {string}
   */
  generateId(prefix = "ss") {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  /**
   * Check if catalog is loaded
   * @returns {boolean}
   */
  isLoaded() {
    return this._loaded;
  }
}

export default WorldStore;