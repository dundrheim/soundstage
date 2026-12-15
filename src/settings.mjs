/**
 * Soundstage — Module Settings Registration
 * Defines all ClientSettings for the module.
 */

export const SoundstageSettings = {
  /**
   * Register all module settings
   */
  register() {
    // World-scoped settings (catalog, policy)
    game.settings.register("soundstage", "catalog", {
      name: "soundstage.settings.catalog.name",
      hint: "soundstage.settings.catalog.hint",
      scope: "world",
      config: false,
      type: Object,
      default: {},
      onChange: (value) => console.log("Soundstage | Catalog updated")
    });

    game.settings.register("soundstage", "permissionPolicy", {
      name: "soundstage.settings.permissionPolicy.name",
      hint: "soundstage.settings.permissionPolicy.hint",
      scope: "world",
      config: false,
      type: Object,
      default: { revision: 0, rules: {} },
      onChange: (value) => console.log("Soundstage | Permission policy updated")
    });

    // User-scoped settings (visual preferences, favorites)
    game.settings.register("soundstage", "userLayout", {
      name: "soundstage.settings.userLayout.name",
      hint: "soundstage.settings.userLayout.hint",
      scope: "user",
      config: false,
      type: Object,
      default: {
        consoleWidth: 900,
        consoleHeight: 600,
        consoleX: null,
        consoleY: null,
        activeTab: "sfx",
        panelWidths: { library: 280, inspector: 320 },
        gridColumns: 6,
        buttonSize: 64
      }
    });

    game.settings.register("soundstage", "userFavorites", {
      name: "soundstage.settings.userFavorites.name",
      hint: "soundstage.settings.userFavorites.hint",
      scope: "user",
      config: false,
      type: Array,
      default: []
    });

    // Client-scoped settings (personal mixer, ephemeral UI state)
    game.settings.register("soundstage", "personalMix", {
      name: "soundstage.settings.personalMix.name",
      hint: "soundstage.settings.personalMix.hint",
      scope: "client",
      config: false,
      type: Object,
      default: {
        master: 1.0,
        sfx: 1.0,
        ambience: 1.0,
        music: 1.0,
        muted: false
      }
    });

    game.settings.register("soundstage", "consoleState", {
      name: "soundstage.settings.consoleState.name",
      hint: "soundstage.settings.consoleState.hint",
      scope: "client",
      config: false,
      type: Object,
      default: {
        minimized: false,
        miniPlayerVisible: false
      }
    });

    // Global audio settings
    game.settings.register("soundstage", "audioMasterGain", {
      name: "soundstage.settings.audioMasterGain.name",
      hint: "soundstage.settings.audioMasterGain.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 1.0,
      range: { min: 0, max: 1, step: 0.01 },
      onChange: (value) => {
        if (globalThis.Soundstage?.audioEngine) {
          globalThis.Soundstage.audioEngine.setMasterGain(value);
        }
      }
    });

    game.settings.register("soundstage", "enableNativeFallback", {
      name: "soundstage.settings.enableNativeFallback.name",
      hint: "soundstage.settings.enableNativeFallback.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    console.log("Soundstage | Settings registered");
  },

  /**
   * Get a setting value
   * @param {string} key
   * @param {string} [scope="world"]
   * @returns {any}
   */
  get(key, scope = "world") {
    return game.settings.get("soundstage", key);
  },

  /**
   * Set a setting value
   * @param {string} key
   * @param {any} value
   * @param {string} [scope="world"]
   * @returns {Promise<void>}
   */
  async set(key, value, scope = "world") {
    return game.settings.set("soundstage", key, value);
  }
};

export default SoundstageSettings;