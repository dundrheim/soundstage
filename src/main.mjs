/**
 * Soundstage - Main Entry Point
 * Initializes the module, registers settings, and coordinates all subsystems.
 */

import { SoundstageSettings } from './settings.mjs';
import { WorldStore } from './world/store.mjs';
import { Library } from './world/library.mjs';
import { ImportManager } from './world/import.mjs';
import { PermissionManager } from './session/policy.mjs';
import { SessionTransport } from './session/transport.mjs';
import { SessionCoordinator } from './session/coordinator.mjs';
import { AudioEngine } from './audio/engine.mjs';
import { PlayerMixer } from './audio/mixer.mjs';
import { SFXManager } from './audio/sfx.mjs';
import { AmbienceManager } from './audio/ambience.mjs';
import { MusicManager } from './audio/music.mjs';
import { SoundscapeDirector } from './director/director.mjs';
import { NativeIntegration } from './foundry/native.mjs';
import { ConsoleUI } from './ui/console.mjs';
import { MiniPlayerUI } from './ui/mini.mjs';
import { PlayerMixerUI } from './ui/player.mjs';

/** @type {Object<string, any>} */
export const Soundstage = {
  worldStore: null,
  library: null,
  importManager: null,
  permissionManager: null,
  sessionTransport: null,
  sessionCoordinator: null,
  audioEngine: null,
  playerMixer: null,
  sfxManager: null,
  ambienceManager: null,
  musicManager: null,
  soundscapeDirector: null,
  nativeIntegration: null,
  consoleUI: null,
  miniPlayerUI: null,
  playerMixerUI: null,
  _initialized: false,
  _lastStopEpoch: 0,

  async init() {
    if (this._initialized) return;
    this._initialized = true;

    SoundstageSettings.register();

    this.worldStore = new WorldStore();
    await this.worldStore.initialize();

    this.library = new Library(this.worldStore);
    this.importManager = new ImportManager(this.library, this.worldStore);
    this.permissionManager = new PermissionManager(this.worldStore);

    this.audioEngine = new AudioEngine();
    this.playerMixer = new PlayerMixer(this.audioEngine);
    this.sfxManager = new SFXManager(this.audioEngine, this.library, this.permissionManager, this);
    this.ambienceManager = new AmbienceManager(this.audioEngine, this.library);
    this.musicManager = new MusicManager(this.audioEngine, this.library);

    this.sessionTransport = new SessionTransport(this.permissionManager);
    this.soundscapeDirector = new SoundscapeDirector(
      this.library,
      this.sfxManager,
      this.ambienceManager,
      this.musicManager,
      null // Will set sessionCoordinator after creation
    );
    this.sessionCoordinator = new SessionCoordinator(
      this.sessionTransport,
      this.permissionManager,
      this.worldStore,
      this.soundscapeDirector
    );
    // Set the sessionCoordinator reference in SoundscapeDirector
    this.soundscapeDirector.coordinator = this.sessionCoordinator;

    this.nativeIntegration = new NativeIntegration(this.sessionCoordinator, this.audioEngine);

    this.consoleUI = new ConsoleUI(this);
    this.miniPlayerUI = new MiniPlayerUI(this);
    this.playerMixerUI = new PlayerMixerUI(this);

    this._registerHooks();

    console.log('Soundstage | Module initialized');
  },

  /**
   * Fill missing module translations for the active language.
   * Foundry loads only the language files declared in the manifest matching game.i18n.lang
   * (Localization#filterLanguagePaths, foundry.mjs 207901). If the server still holds an older
   * manifest in memory (package cache), the language file is not loaded; this fetches the bundled
   * dictionary for the active language and merges only missing keys (never overrides loaded ones).
   */
  async _ensureTranslations() {
    try {
      const lang = game.i18n?.lang;
      if (!lang || !game.i18n?.translations) return;
      const response = await fetch(`modules/soundstage/lang/${lang}.json`);
      if (!response.ok) return;
      const data = await response.json();
      if (data && typeof data === "object") {
        foundry.utils.mergeObject(game.i18n.translations, data, { inplace: true, overwrite: false });
        ui.controls?.render?.();
      }
    } catch (error) {
      console.warn("Soundstage | Could not ensure translations", error);
    }
  },

  async ready() {
    await this._ensureTranslations();

    await this.worldStore.loadCatalog();
    this.library.rebuildIndexes();
    // Socket listeners must exist before the coordinator asks for/receives the initial portrait.
    this.sessionTransport.registerListeners();
    await this.sessionCoordinator.initialize();

    this.consoleUI.initialize();

    // Keep the local mixer informed of the collective (GM) mixer state and play remote SFX impulses.
    const initialState = this.sessionCoordinator.getSessionState();
    this.playerMixer.syncCollectiveMix(initialState?.gmMixerState);
    this._lastStopEpoch = Number(initialState?.stopEpoch) || 0;
    // Late joiners and reconnecting clients converge to ambient layers and music transport.
    this._applyAmbienceState(initialState);
    this._applyMusicState(initialState);
    this.sessionCoordinator.subscribeToPortraits((state) => {
      if (state?.type === "impulse") {
        this.sfxManager.handleImpulse(state.payload, state.senderId ?? null);
        return;
      }
      if (!state) return;
      if (state.gmMixerState) this.playerMixer.syncCollectiveMix(state.gmMixerState);

      // Stop All: a stopEpoch bump on any client stops local collective SFX/Ambience and invalidates
      // pending voices exactly once, keeping coordinator and players aligned.
      const nextEpoch = Number(state.stopEpoch) || 0;
      if (nextEpoch > this._lastStopEpoch) {
        this._lastStopEpoch = nextEpoch;
        this.audioEngine.invalidateGeneration();
        this.sfxManager.stopAll().catch((error) => {
          console.warn("Soundstage | Could not stop SFX after Stop All:", error);
        });
        this.ambienceManager.stopAll().catch((error) => {
          console.warn("Soundstage | Could not stop Ambience after Stop All:", error);
        });
        this.musicManager.stopAll().catch((error) => {
          console.warn("Soundstage | Could not stop Music after Stop All:", error);
        });
      }
      this._applyAmbienceState(state);
      this._applyMusicState(state);
    });

    // Refresh the console when the local SFX/Ambience/Music state changes.
    this.sfxManager.onChange = () => {
      if (this.consoleUI?.rendered) this.consoleUI.render();
    };
    this.ambienceManager.onChange = () => {
      if (this.consoleUI?.rendered) this.consoleUI.render();
    };
    this.musicManager.onChange = () => {
      this.sessionCoordinator?.syncMusicTransport?.();
      if (this.consoleUI?.rendered) this.consoleUI.render();
    };

    const mod = game.modules?.get?.("soundstage");
    if (mod) {
      mod.api = Object.freeze({
        apiVersion: "1.0.0",
        openConsole: () => this.openConsole(),
        toggleConsole: () => this.toggleConsole(),
        stopAll: () => this.soundscapeDirector?.stopAll?.(),
        director: Object.freeze({
          apiVersion: "1.0.0",
          moduleId: "soundstage",
          title: "Soundstage",
          domain: "audio",
          capabilities: Object.freeze(["open", "summary", "actions", "audioControl"]),
          open: async () => {
            this.openConsole();
            return { ok: true, data: undefined };
          },
          getSummary: async () => {
            const st = this.sessionCoordinator?.getSessionState?.();
            const suspended = Boolean(st?.suspended);
            return {
              ok: true,
              data: {
                moduleId: "soundstage",
                status: "ready",
                headline: suspended ? "Audio suspended" : "Audio ready",
                meta: st?.transportState?.playlistId ? "Playlist active" : "No active playlist",
                badge: suspended ? "warning" : "neutral"
              }
            };
          },
          listActions: async (ctx) => {
            if (!(ctx?.user ?? game.user)?.isGM) return { ok: true, data: [] };
            return {
              ok: true,
              data: [
                { id: "openConsole", label: "Open Soundstage", gmOnly: true, capability: "open" },
                { id: "stopAll", label: "Stop all audio", gmOnly: true, capability: "audioControl", destructive: true }
              ]
            };
          },
          executeAction: async (actionId, params = {}, ctx) => {
            if (!(ctx?.user ?? game.user)?.isGM) {
              return { ok: false, error: { code: "PERMISSION_DENIED", message: "GM permission required.", retryable: false } };
            }
            if (actionId === "openConsole") {
              this.openConsole();
              return { ok: true, data: { opened: true } };
            }
            if (actionId === "stopAll") {
              await this.soundscapeDirector?.stopAll?.();
              return { ok: true, data: { stopped: true } };
            }
            if (actionId === "playPlaylist" && params.playlistId) {
              const playlistId = String(params.playlistId);
              const res = await this.soundscapeDirector?.setManualMusic?.(playlistId, params.entryId ?? null);
              return res?.success === false
                ? { ok: false, error: { code: "INVALID_PARAMS", message: res.error || "Playlist unavailable", retryable: false } }
                : { ok: true, data: { kind: "playlist", playlistId } };
            }
            if (actionId === "applyMix" && (params.mixId ?? params.playlistId)) {
              const mixId = String(params.mixId ?? params.playlistId).trim();
              if (!mixId) {
                return { ok: false, error: { code: "INVALID_PARAMS", message: "Missing mixId", retryable: false } };
              }
              const isMix = Boolean(
                this.library?.getMix?.(mixId)
                ?? this.worldStore?.getCatalog?.()?.ambientMixes?.[mixId]
              );
              const isPlaylist = Boolean(this.library?.getPlaylist?.(mixId));
              if (isMix || (this.sessionCoordinator?.submitCommand && !isPlaylist)) {
                const res = await this.sessionCoordinator.submitCommand({
                  type: "applyMix",
                  mixId,
                  useFade: params.useFade ?? true,
                  transitionMs: params.transitionMs
                });
                return res?.success === false
                  ? { ok: false, error: { code: "INVALID_PARAMS", message: res.error || "Mix unavailable", retryable: false } }
                  : { ok: true, data: { kind: "mix", mixId } };
              }
              if (isPlaylist) {
                const res = await this.soundscapeDirector?.setManualMusic?.(mixId, params.entryId ?? null);
                return res?.success === false
                  ? { ok: false, error: { code: "INVALID_PARAMS", message: res.error || "Playlist unavailable", retryable: false } }
                  : { ok: true, data: { kind: "playlist", playlistId: mixId } };
              }
              return { ok: false, error: { code: "INVALID_PARAMS", message: `Mix or playlist not found: ${mixId}`, retryable: false } };
            }
            return { ok: false, error: { code: "INVALID_PARAMS", message: `Unknown action: ${actionId}`, retryable: false } };
          }
        })
      });
    }

    console.log('Soundstage | Ready');
  },

  /** Reconcile local ambient playback with the session operational layer state. */
  _applyAmbienceState(state) {
    if (!this.ambienceManager || !state) return;
    const layerState = state.layerState && typeof state.layerState === "object" ? state.layerState : {};
    const transitionMs = Number(layerState.transitionMs) || 0;
    this.ambienceManager.applyDesiredState(layerState, { transitionMs }).catch((error) => {
      console.warn("Soundstage | Could not apply ambience state:", error);
    });
  },

  /** Reconcile local music playback with the session transport snapshot. */
  _applyMusicState(state) {
    if (!this.musicManager || !state) return;
    // Stop All suspends automation. Only a manual transport can play again (Q-02).
    const suspended = state.mode === "native" || (Boolean(state.suspended) && state.transportState?.override !== true);
    const transportState = state.transportState && typeof state.transportState === "object"
      ? state.transportState
      : {};
    this.musicManager.applySessionTransport(transportState, { suspended }).catch((error) => {
      console.warn("Soundstage | Could not apply music state:", error);
    });
  },

  _registerHooks() {
    // Foundry v14 calls updateSetting with (Setting document, changes, options, userId).
    Hooks.on('updateSetting', (setting, changes) => {
      const key = typeof setting === 'string' ? setting : setting?.key;
      if (typeof key === 'string' && key.startsWith('soundstage.')) {
        const value = changes?.value ?? setting?.value;
        this._handleSettingChange(key, value, changes, setting?.value);
      }
    });

    Hooks.on('getSceneControlButtons', (controls) => {
      this.registerSceneControls(controls);
    });

    Hooks.once('shutdown', () => this.shutdown());
  },

  _handleSettingChange(setting, value, diff, documentValue = null) {
    if (setting === 'soundstage.audioMasterGain') {
      this.audioEngine?.setMasterGain(value);
    }
    if (setting === 'soundstage.catalog') {
      // World catalog edits made by another client (GM) must reach connected players so their
      // local SFX resolution and UI reflect the new presentation/buttons.
      // In Foundry 14.371 the `changes.value` payload for an ObjectField setting can arrive as a
      // serialized string; prefer object candidates from the Setting document/current store.
      const candidates = [
        documentValue,
        game.settings?.get?.('soundstage', 'catalog'),
        value,
        diff?.value
      ];
      let candidate = null;
      for (const raw of candidates) {
        if (!raw) continue;
        let parsed = raw;
        if (typeof raw === 'string') {
          try {
            parsed = JSON.parse(raw);
          } catch (error) {
            continue;
          }
        }
        if (parsed && typeof parsed === 'object' && parsed.schemaVersion) {
          candidate = parsed;
          break;
        }
      }
      if (candidate && this.worldStore?.applyStoredCatalog?.(candidate)) {
        this.library?.rebuildIndexes?.();
        this.musicManager?.refreshCurrentPlaylist?.();
        if (this.consoleUI?.rendered) this.consoleUI.render();
      }
    }
  },

  shutdown() {
    this.sessionCoordinator?.dispose?.();
    this.sessionTransport?.unregisterListeners();
    this.audioEngine?.shutdown();
    this.consoleUI?.close();
    this.miniPlayerUI?.close();
    this.playerMixerUI?.close();

    console.log('Soundstage | Shutdown complete');
  },

  getConsole() {
    return this.consoleUI;
  },

  openConsole() {
    this.consoleUI?.open();
  },

  toggleConsole() {
    this.consoleUI?.toggle();
  },

  /**
   * Register SceneControl button for Soundstage (hook handler).
   * Foundry v14 calls getSceneControlButtons with a Record<string, SceneControl> (foundry.mjs 148408),
   * so the tool is added to the existing tokens control set (same pattern as the Stagecraft dev module).
   * @param {Record<string, object>} controls - Scene control sets keyed by name
   * @returns {void}
   */
  registerSceneControls(controls) {
    if (!game.user?.isGM) return;

    const tools = (controls?.tokens ?? controls?.token)?.tools;
    if (!tools || tools.soundstageOpen) return;

    tools.soundstageOpen = {
      name: "soundstageOpen",
      title: "SOUNDSTAGE.OpenConsole",
      icon: "fa-solid fa-sliders",
      button: true,
      visible: true,
      order: Object.keys(tools).length,
      onChange: () => this.openConsole()
    };
  }
};

Hooks.once("init", () => {
  Soundstage.init().catch((error) => console.error("Soundstage | init failed", error));
});

Hooks.once("ready", () => {
  Soundstage.ready().catch((error) => console.error("Soundstage | ready failed", error));
});

globalThis.Soundstage = Soundstage;

export default Soundstage;
