/**
 * Soundstage — Session Coordinator
 * Single coordinator per world/session that serializes commands and distributes state.
 */

import { SessionTransport } from "./transport.mjs";
import { PermissionManager } from "./policy.mjs";
import { WorldStore } from "../world/store.mjs";

const MIXER_CHANNELS = ["master", "sfx", "ambience", "music"];
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const clamp01 = (value, fallback = 1) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(1, number));
};

const nonNegative = (value, fallback = 0) => {
  if (value === undefined || value === null || value === "") return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, number);
};

const clampTransitionMs = (value, fallback = 1000) => {
  const ms = nonNegative(value, fallback);
  return Math.min(10000, ms);
};

const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export class SessionCoordinator {
  /**
   * @param {SessionTransport} transport
   * @param {PermissionManager} permissionManager
   * @param {WorldStore} worldStore
   */
  constructor(transport, permissionManager, worldStore, soundscapeDirector = null) {
    this.transport = transport;
    this.permissionManager = permissionManager;
    this.worldStore = worldStore;
    this.soundscapeDirector = soundscapeDirector;
    
    this._isCoordinator = false;
    this._coordinatorId = null;
    this._mandateRevision = 0;
    this._sessionState = null;
    this._processedCommands = new Set();
    this._processedImpulses = new Set();
    this._portraitSubscribers = new Set();
    // Serializes command processing so duplicate/late commands cannot interleave.
    this._commandChain = Promise.resolve();
    // Nested director calls (e.g. stopAll) update state during a command; broadcast once at the end.
    this._suppressBroadcast = 0;
    this._hooks = [];
    this._onSocketConnect = null;
    this._disposed = false;
  }

  /**
   * Initialize coordinator (called in ready hook)
   * @returns {Promise<void>}
   */
  async initialize() {
    // Determine if we are the coordinator (active GM)
    this._determineCoordinator(true);

    // Register transport handlers. Handlers receive the server-attested sender id as the second
    // argument (never trust a userId field inside the payload).
    this.transport.on("command", (data, senderId) => this._handleCommand(data, senderId));
    this.transport.on("portrait", (data, senderId) => this._handlePortrait(data, senderId));
    this.transport.on("impulse", (data, senderId) => this._handleImpulse(data, senderId));
    this.transport.on("requestPortrait", (data, senderId) => this._handlePortraitRequest(data, senderId));

    // Coordinator election depends on which GM is active, not only on isGM changes. Foundry
    // updates the active flag and fires `userConnected` (Users#handleUserActivity); it does not
    // emit `updateUser` for that. Both hooks are observed here.
    const reevaluate = () => this._determineCoordinator();
    Hooks.on("userConnected", reevaluate);
    Hooks.on("updateUser", (user, data) => {
      if (data?.isGM !== undefined || data?.active !== undefined) reevaluate();
    });
    this._hooks.push(["userConnected", reevaluate]);

    // A reconnect of the underlying socket (without a full page reload) asks the coordinator for
    // the current portrait so the client converges again.
    if (game.socket?.on) {
      this._onSocketConnect = () => {
        if (this._disposed || this._isCoordinator) return;
        this.requestPortraitSync().catch(() => {});
      };
      game.socket.on("connect", this._onSocketConnect);
    }

    // Load or create session state
    await this._loadSessionState();

    // Non-coordinators converge from the live coordinator portrait on join/reconnect; the
    // coordinator announces its session so clients joined earlier converge after a coordinator
    // restart (which starts a new session).
    if (!this._isCoordinator) {
      await this.requestPortraitSync().catch((error) => {
        console.warn("Soundstage | Could not fetch initial portrait:", error?.message ?? error);
      });
    } else {
      this._broadcastPortrait();
    }
    
    console.log(`Soundstage | Coordinator initialized (isCoordinator: ${this._isCoordinator})`);
  }

  /** Remove hooks/listeners registered by initialize (module shutdown). */
  dispose() {
    this._disposed = true;
    for (const [name, handler] of this._hooks) Hooks.off?.(name, handler);
    this._hooks = [];
    if (this._onSocketConnect && game.socket?.off) {
      try { game.socket.off("connect", this._onSocketConnect); } catch { /* ignore */ }
    }
    this._onSocketConnect = null;
  }

  /**
   * Determine if this client is the coordinator. On mandate change, the new coordinator bumps the
   * mandate revision and broadcasts its portrait; a former coordinator stops processing and tries
   * to re-sync from the current one.
   * @private
   */
  _determineCoordinator(initial = false) {
    const activeGM = game.users?.activeGM;
    const nextCoordinatorId = activeGM?.id || null;
    const nextIsCoordinator = Boolean(game.user?.id) && game.user.id === nextCoordinatorId;
    const previousCoordinatorId = this._coordinatorId;
    const changed = nextCoordinatorId !== this._coordinatorId || nextIsCoordinator !== this._isCoordinator;
    const wasCoordinator = this._isCoordinator;

    this._coordinatorId = nextCoordinatorId;
    this._isCoordinator = nextIsCoordinator;

    if (!changed) return;
    if (initial) {
      if (this._sessionState) {
        this._sessionState.coordinatorId = this._coordinatorId;
        this._sessionState.mandateRevision = this._mandateRevision;
      }
      return;
    }

    if (this._isCoordinator) {
      this._mandateRevision++;
      if (this._sessionState) {
        this._sessionState.coordinatorId = this._coordinatorId;
        this._sessionState.mandateRevision = this._mandateRevision;
        this._broadcastPortrait();
      }
    } else if (wasCoordinator || previousCoordinatorId !== nextCoordinatorId) {
      // Another GM took over, a coordinator appeared, or no active GM remains: stop acting and
      // re-sync from the current coordinator when one is available.
      this.requestPortraitSync().catch(() => {});
    }
  }

  /**
   * Ask the current coordinator for its portrait and apply it (join / reconnect recovery).
   * @param {{attempts?: number}} [options]
   * @returns {Promise<boolean>}
   */
  async requestPortraitSync(options = {}) {
    if (this._isCoordinator || !this._coordinatorId) return false;
    const attempts = Math.max(1, Number(options.attempts) || 2);
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const payload = await this.transport.requestPortrait({
          expectSenderId: this._coordinatorId,
          timeoutMs: 2500
        });
        if (!isPlainObject(payload) || !payload.sessionId) continue;
        if (this._coordinatorId && payload.coordinatorId && payload.coordinatorId !== this._coordinatorId) {
          continue;
        }
        this._applyPortraitPayload(payload);
        return true;
      } catch (error) {
        if (attempt + 1 < attempts) {
          await new Promise((resolve) => setTimeout(resolve, 350));
        }
      }
    }
    return false;
  }

  /**
   * Check if this client is the coordinator
   * @returns {boolean}
   */
  isCoordinator() {
    return this._isCoordinator;
  }

  /**
   * Get coordinator ID
   * @returns {string|null}
   */
  getCoordinatorId() {
    return this._coordinatorId;
  }

  /**
   * Get current session state
   * @returns {Object|null}
   */
  getSessionState() {
    return this._sessionState;
  }

  /**
   * Submit a command for processing (only coordinator processes)
   * @param {Object} command
   * @returns {Promise<{success: boolean, error?: string, result?: any}>}
   */
  async submitCommand(command) {
    const enriched = {
      ...command,
      commandId: command.commandId ?? crypto.randomUUID(),
      authorId: command.authorId ?? game.user?.id ?? null,
      timestamp: command.timestamp ?? Date.now()
    };

    if (!this._isCoordinator) {
      if (!this._coordinatorId) {
        return { success: false, error: "No coordinator available" };
      }
      // Forward to coordinator; only accept the response from the elected coordinator.
      return this.transport.sendCommand(enriched, { expectSenderId: this._coordinatorId });
    }

    return this._enqueueCommand(enriched);
  }

  /**
   * Run a command through the serialized chain (prevents interleaving/duplicate races).
   * @param {Object} command
   * @returns {Promise<Object>}
   * @private
   */
  _enqueueCommand(command) {
    const run = this._commandChain.then(() => this._processCommand(command));
    this._commandChain = run.catch(() => {});
    return run;
  }

  /**
   * Process a command (coordinator only)
   * @param {Object} command
   * @private
   */
  async _processCommand(command) {
    // Deduplication: check if already processed
    const cmdKey = command.commandId ?? `${command.type}:${command.targetId}:${command.timestamp}`;
    if (this._processedCommands.has(cmdKey)) {
      return { success: true, deduplicated: true };
    }

    // Verify permission against the author of the command, not the coordinator
    const authorId = command.authorId ?? null;
    if (!this.permissionManager.verifySender(authorId, command)) {
      return { success: false, error: "Invalid sender" };
    }
    const canExecute = this.permissionManager.can(
      authorId,
      command.type,
      "global",
      command.layerId ?? command.playlistId ?? command.mixId ?? null
    );

    if (!canExecute) {
      return { success: false, error: "Permission denied" };
    }

    // Apply command to session state; nested updates during apply are broadcast once below.
    let result;
    this._suppressBroadcast++;
    try {
      result = await this._applyCommand(command);
    } catch (error) {
      result = { success: false, error: error?.message ?? "Command failed" };
    } finally {
      this._suppressBroadcast = Math.max(0, this._suppressBroadcast - 1);
    }

    if (result?.success) {
      this._processedCommands.add(cmdKey);
      // Clean old entries
      if (this._processedCommands.size > 1000) {
        const first = this._processedCommands.values().next().value;
        this._processedCommands.delete(first);
      }

      // Broadcast updated portrait (single broadcast per accepted command)
      this._broadcastPortrait();
    }

    return result ?? { success: false, error: "Command failed" };
  }

  /**
   * Sanitize a partial mixer state to known channels and clamped values.
   * @param {Object} input
   * @param {Object} [base]
   * @returns {Object}
   * @private
   */
  _sanitizeMixerState(input, base = {}) {
    const clean = { ...base };
    if (!isPlainObject(input)) return clean;
    for (const [key, value] of Object.entries(input)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      if (key === "mute" || (MIXER_CHANNELS.includes(key.replace(/Mute$/, "")) && key.endsWith("Mute"))) {
        clean[key] = Boolean(value);
      } else if (MIXER_CHANNELS.includes(key)) {
        clean[key] = clamp01(value, 1);
      }
    }
    return clean;
  }

  /**
   * Gain of a layer in the active saved mix (fallback when an operational layer has no gain yet).
   * @param {string|null} mixId
   * @param {string} layerId
   * @returns {number|undefined}
   * @private
   */
  _mixLinkGain(mixId, layerId) {
    if (!mixId) return undefined;
    const mix = this.soundscapeDirector?.library?.getMix?.(mixId)
      ?? this.worldStore.getCatalog?.().ambientMixes?.[mixId];
    const link = mix?.links?.[layerId];
    return isPlainObject(link) ? clamp01(link.gain, 1) : undefined;
  }

  /**
   * Push the session ambience desired state to this client's AmbienceManager.
   * Falls back to the legacy per-method API when a lightweight manager is injected (tests).
   * @param {Object} state
   * @private
   */
  async _syncAmbienceState(state) {
    const manager = this.soundscapeDirector?.ambienceManager;
    if (!manager) return;
    const layerState = isPlainObject(state?.layerState) ? state.layerState : {};
    if (typeof manager.applyDesiredState === "function") {
      await manager.applyDesiredState(layerState, {
        transitionMs: nonNegative(layerState.transitionMs, 0)
      });
    }
  }

  /**
   * Manual music choices block music automations only until explicit release (R-18).
   * @param {Object} state
   * @param {Object} director
   * @private
   */
  _markManualMusicOverride(state, director) {
    state.musicOverride = true;
    director?.musicManager?.enableOverride?.();
  }

  /**
   * Copy the serializable music transport snapshot into the session state.
   * @param {Object} state
   * @private
   */
  _syncMusicTransport(state = this._sessionState) {
    const manager = this.soundscapeDirector?.musicManager;
    if (!state || typeof manager?.getTransportSnapshot !== "function") return;
    const snapshot = manager.getTransportSnapshot();
    state.transportState = {
      ...(isPlainObject(state.transportState) ? state.transportState : {}),
      ...snapshot
    };
    if (snapshot.override !== undefined) state.musicOverride = Boolean(snapshot.override);
  }

  /**
   * Publish music transport changes (including natural end advances) from the coordinator.
   * Nested calls during a command are suppressed and broadcast once by _processCommand.
   */
  syncMusicTransport() {
    if (!this._isCoordinator || !this._sessionState) return;
    this._syncMusicTransport(this._sessionState);
    if (this._suppressBroadcast === 0) this._broadcastPortrait();
  }

  /**
   * Apply command to session state
   * @param {Object} command
   * @private
   */
  async _applyCommand(command) {
    if (!this.soundscapeDirector) {
      return { success: false, error: "SoundscapeDirector not available" };
    }
    if (!this._sessionState) {
      return { success: false, error: "No session state" };
    }

    const state = this._sessionState;
    const director = this.soundscapeDirector;
    const defaultMix = { master: 1, sfx: 1, ambience: 1, music: 1, mute: false };

    switch (command.type) {
      case "triggerSFX": {
        // SFX triggers are handled via impulse broadcast, not session state
        return { success: true };
      }
      case "setLayerGain": {
        const { layerId } = command;
        if (!layerId || typeof layerId !== "string" || FORBIDDEN_KEYS.has(layerId)) {
          return { success: false, error: "Invalid layer" };
        }
        const gain = clamp01(command.gain, 1);
        const fadeMs = nonNegative(command.fadeMs, 0);
        state.layerState ??= {};
        const previous = isPlainObject(state.layerState[layerId]) ? state.layerState[layerId] : {};
        state.layerState[layerId] = {
          ...previous,
          layerId,
          active: previous.active === true,
          gain,
          fadeMs
        };
        await this._syncAmbienceState(state);
        return { success: true };
      }
      case "setLayerActive": {
        const { layerId } = command;
        if (!layerId || typeof layerId !== "string" || FORBIDDEN_KEYS.has(layerId)) {
          return { success: false, error: "Invalid layer" };
        }
        const exists = director.library?.getLayer?.(layerId)
          ?? this.worldStore.getCatalog?.().ambientLayers?.[layerId];
        if (!exists) return { success: false, error: "Layer not found" };
        state.layerState ??= {};
        const previous = isPlainObject(state.layerState[layerId]) ? state.layerState[layerId] : {};
        const mixGain = this._mixLinkGain(state.layerState.activeMixId, layerId);
        const gain = clamp01(command.gain ?? previous.gain ?? mixGain ?? 1, 1);
        const fadeMs = clampTransitionMs(
          command.fadeMs ?? command.fadeIn ?? state.layerState.transitionMs, 1000
        );
        state.layerState[layerId] = {
          ...previous,
          layerId,
          active: Boolean(command.active),
          gain,
          fadeIn: fadeMs,
          fadeOut: fadeMs,
          fadeMs: 0
        };
        await this._syncAmbienceState(state);
        return { success: true };
      }
      case "setAmbienceTransition": {
        state.layerState ??= {};
        state.layerState.transitionMs = clampTransitionMs(command.transitionMs, 1000);
        return { success: true };
      }
      case "editAmbience": {
        const layers = this.worldStore.getCatalog().ambientLayers ?? {};
        const previous = state.layerState ?? {};
        const ids = command.ids;
        const reserved = ["transitionMs", "transitionSeq", "activeMixId"];
        if (!Array.isArray(ids) || new Set(ids).size !== ids.length || ids.some(id =>
          typeof id !== "string" || FORBIDDEN_KEYS.has(id) || reserved.includes(id) || !Object.hasOwn(layers,id))) {
          return {success:false, error:"Invalid layers"};
        }
        if ((previous.activeMixId ?? null) !== (command.mixId ?? null)) return {success:false,error:"Mix changed"};
        const next = { ...previous };
        const fade = clampTransitionMs(previous.transitionMs,1000);
        switch (command.operation) {
          case "free":
            next.activeMixId = null;
            break;
          case "remove":
            for (const id of ids) delete next[id];
            break;
          case "order":
          case "add":
          case "play":
          case "stop":
            for (const id of ids) {
              const entry = previous[id] ?? {layerId:id,active:false,gain:1};
              if (command.operation === "order") delete next[id];
              next[id] = ["play","stop"].includes(command.operation)
                ? {...entry,active:command.operation === "play",fadeIn:fade,fadeOut:fade,fadeMs:0}
                : entry;
            }
            break;
          default: return {success:false,error:"Invalid ambience operation"};
        }
        if (!previous.activeMixId && command.operation === "order") state.ambientOrder = [...ids];
        state.layerState = next;
        if (["play","stop","remove"].includes(command.operation)) await this._syncAmbienceState(state);
        return {success:true};
      }
      case "applyMix": {
        const { mixId } = command;
        if (!mixId || typeof mixId !== "string") {
          return { success: false, error: "Invalid mix" };
        }
        const mix = director.library?.getMix?.(mixId)
          ?? this.worldStore.getCatalog?.().ambientMixes?.[mixId];
        if (!mix) {
          const canResolveMix = typeof director.library?.getMix === "function"
            || typeof this.worldStore?.getCatalog === "function";
          if (!canResolveMix) {
            // Legacy/lightweight injection without a catalog resolver (unit tests).
            state.layerState ??= {};
            state.layerState.activeMixId = mixId;
            await director.ambienceManager?.applyMix?.(mixId);
            return { success: true };
          }
          return { success: false, error: "Mix not found" };
        }
        const transitionMs = clampTransitionMs(
          command.transitionMs ?? state.layerState?.transitionMs, 1000
        );
        const nextLayerState = {
          activeMixId: mixId,
          transitionMs,
          transitionSeq: (Number(state.layerState?.transitionSeq) || 0) + 1
        };
        for (const [key, link] of Object.entries(mix.links ?? {})) {
          if (!isPlainObject(link)) continue;
          const layerId = link.layerId || key;
          if (!layerId || FORBIDDEN_KEYS.has(layerId)) continue;
          nextLayerState[layerId] = {
            layerId,
            active: Boolean(link.active),
            gain: clamp01(link.gain, 1),
            fadeIn: command.useFade ? transitionMs : nonNegative(link.fadeIn, transitionMs),
            fadeOut: command.useFade ? transitionMs : nonNegative(link.fadeOut, transitionMs)
          };
        }
        // Operational state is replaced as a whole so layers absent from the new mix stop;
        // the saved Ambient Mix itself is never modified (R-31).
        state.layerState = nextLayerState;
        await this._syncAmbienceState(state);
        return { success: true };
      }
      case "setMixerState": {
        if (!isPlainObject(command.gmMixerState)) {
          return { success: false, error: "Invalid mixer state" };
        }
        state.gmMixerState = this._sanitizeMixerState(
          command.gmMixerState,
          { ...defaultMix, ...(state.gmMixerState ?? {}) }
        );
        return { success: true };
      }
      case "setMixer": {
        const { channel, value } = command;
        if (!MIXER_CHANNELS.includes(channel)) {
          return { success: false, error: "Invalid mixer channel" };
        }
        state.gmMixerState = { ...defaultMix, ...(state.gmMixerState ?? {}), [channel]: clamp01(value, 1) };
        return { success: true };
      }
      case "setMute": {
        const { channel, muted } = command;
        if (!MIXER_CHANNELS.includes(channel)) {
          return { success: false, error: "Invalid mixer channel" };
        }
        const gmMixer = { ...defaultMix, ...(state.gmMixerState ?? {}) };
        if (channel === "master") gmMixer.mute = Boolean(muted);
        else gmMixer[`${channel}Mute`] = Boolean(muted);
        state.gmMixerState = gmMixer;
        return { success: true };
      }
      case "playMusic": {
        const result = await director.musicManager.play();
        this._markManualMusicOverride(state, director);
        this._syncMusicTransport(state);
        return result?.success === false ? result : { success: true };
      }
      case "pauseMusic": {
        await director.musicManager.pause();
        this._markManualMusicOverride(state, director);
        this._syncMusicTransport(state);
        return { success: true };
      }
      case "stopMusic": {
        await director.musicManager.stop();
        this._markManualMusicOverride(state, director);
        this._syncMusicTransport(state);
        return { success: true };
      }
      case "nextMusic": {
        this._markManualMusicOverride(state, director);
        await director.musicManager.next();
        this._syncMusicTransport(state);
        return { success: true };
      }
      case "previousMusic": {
        this._markManualMusicOverride(state, director);
        await director.musicManager.previous();
        this._syncMusicTransport(state);
        return { success: true };
      }
      case "seekMusic": {
        const result = await director.musicManager.seek(command.position);
        this._markManualMusicOverride(state, director);
        this._syncMusicTransport(state);
        return result?.success === false ? result : { success: true };
      }
      case "playMusicEntry": {
        const { playlistId, entryId } = command;
        if (!playlistId || !entryId) return { success: false, error: "Invalid entry" };
        const result = await director.setManualMusic(playlistId, entryId);
        if (result?.success === false) return result;
        this._syncMusicTransport(state);
        return { success: true };
      }
      case "setMusicOverride": {
        const result = await director.setManualMusic(command.playlistId, command.entryId);
        if (result?.success === false) return result;
        this._syncMusicTransport(state);
        return { success: true };
      }
      case "enqueueMusicEntry": {
        const result = director.musicManager.enqueueEntry?.(command.entryId, command.playlistId ?? null);
        if (!result?.success) return result ?? { success: false, error: "Could not queue entry" };
        this._syncMusicTransport(state);
        return { success: true, occurrenceId: result.occurrenceId };
      }
      case "removeQueuedMusic": {
        const result = director.musicManager.removeQueued?.(command.occurrenceId);
        if (!result?.success) return result ?? { success: false, error: "Queue item not found" };
        this._syncMusicTransport(state);
        return { success: true };
      }
      case "clearMusicQueue": {
        director.musicManager.clearQueue?.();
        this._syncMusicTransport(state);
        return { success: true };
      }
      case "setMusicShuffle": {
        director.musicManager.setShuffle?.(command.enabled === true);
        this._syncMusicTransport(state);
        return { success: true };
      }
      case "setMusicRepeat": {
        if (!["none", "one", "all"].includes(command.mode)) return { success: false, error: "Invalid repeat mode" };
        director.musicManager.setRepeat?.(command.mode);
        this._syncMusicTransport(state);
        return { success: true };
      }
      case "stopAll": {
        await director.stopAll();
        // Session-level stop epoch invalidates in-flight/old impulses on every client and tells
        // clients to stop local collective playback when they receive the portrait.
        // Use this._sessionState (director.stopAll may have replaced it through updateSessionState).
        this._sessionState.stopEpoch = (Number(this._sessionState.stopEpoch) || 0) + 1;
        return { success: true };
      }
      case "loadPlaylist": {
        const { playlistId } = command;
        if (!playlistId || typeof playlistId !== "string") return { success: false, error: "Invalid playlist" };
        state.transportState ??= {};
        state.transportState.playlistId = playlistId;
        const loaded = await director.musicManager.loadPlaylist(playlistId);
        if (loaded === false) return { success: false, error: "Playlist not found" };
        this._markManualMusicOverride(state, director);
        this._syncMusicTransport(state);
        return { success: true };
      }
      case "unloadMusic": {
        if (typeof director.musicManager.unload === "function") director.musicManager.unload();
        else await director.musicManager.stop?.();
        state.transportState = {
          playlistId: null,
          entryId: null,
          assetId: null,
          occurrenceId: null,
          entryIndex: -1,
          state: "stopped",
          position: 0,
          duration: 0,
          shuffle: false,
          repeat: "none",
          override: Boolean(state.musicOverride),
          explicitQueue: []
        };
        return { success: true };
      }
      default:
        return { success: false, error: `Unknown command type: ${command.type}` };
    }
  }

  /**
   * Handle incoming command (coordinator only).
   * `senderId` is the server-attested sender id (second argument of the module socket event).
   * Any claimed id inside the payload is untrusted and only used for tamper detection.
   * @param {Object} data
   * @param {string|null} senderId
   * @private
   */
  async _handleCommand(data, senderId = null) {
    if (!this._isCoordinator) return;
    if (!isPlainObject(data)) return;

    // Authorship comes from the transport-attested sender, never from data.userId.
    if (!this.permissionManager.verifySender(senderId, data)) {
      this._sendResponse(data.commandId, { success: false, error: "Invalid sender" });
      return;
    }

    const payload = isPlainObject(data.payload) ? data.payload : {};
    if (payload.authorId != null && payload.authorId !== senderId) {
      this._sendResponse(data.commandId, { success: false, error: "Author mismatch" });
      return;
    }

    // Strip author fields from the untrusted payload before rebuilding them from the sender.
    const { authorId: _claimedAuthor, ...rest } = payload;
    const command = {
      ...rest,
      commandId: data.commandId ?? payload.commandId ?? crypto.randomUUID(),
      authorId: senderId,
      timestamp: data.timestamp ?? payload.timestamp ?? Date.now()
    };

    let result;
    try {
      result = await this._enqueueCommand(command);
    } catch (error) {
      result = { success: false, error: error?.message ?? "Command failed" };
    }
    this._sendResponse(data.commandId ?? command.commandId, result);
  }

  /**
   * Deep merge two objects, ignoring prototype-pollution keys.
   * @param {Object} target
   * @param {Object} source
   * @returns {Object}
   * @private
   */
  _deepMerge(target, source) {
    if (!source || typeof source !== "object" || Array.isArray(source)) return { ...(target ?? {}) };
    if (!target || typeof target !== "object" || Array.isArray(target)) {
      const clone = {};
      for (const key of Object.keys(source)) {
        if (FORBIDDEN_KEYS.has(key)) continue;
        clone[key] = isPlainObject(source[key]) ? this._deepMerge({}, source[key]) : source[key];
      }
      return clone;
    }
    
    const result = { ...target };
    for (const key of Object.keys(source)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      if (isPlainObject(source[key])) {
        result[key] = this._deepMerge(target[key], source[key]);
      } else {
        result[key] = source[key];
      }
    }
    return result;
  }

  /**
   * Apply a full portrait payload with defaults for omitted keys (replaces stale nested state).
   * @param {Object} payload
   * @private
   */
  _applyPortraitPayload(payload) {
    const base = this._defaultSessionState({
      sessionId: payload?.sessionId ?? crypto.randomUUID(),
      coordinatorId: this._coordinatorId,
      mandateRevision: this._mandateRevision
    });
    this._sessionState = this._deepMerge(base, payload);
    this._notifySubscribers(this._sessionState);
  }

  /**
   * Handle incoming portrait. Only the elected coordinator (attested sender) can update state.
   * @param {Object} data
   * @param {string|null} senderId
   * @private
   */
  _handlePortrait(data, senderId = null) {
    if (!isPlainObject(data)) return;
    if (!senderId || senderId !== this._coordinatorId) {
      console.warn("Soundstage | Portrait from non-coordinator ignored");
      return;
    }
    if (data.coordinatorId && data.coordinatorId !== senderId) {
      console.warn("Soundstage | Portrait coordinator mismatch ignored");
      return;
    }
    if (!isPlainObject(data.payload)) return;

    this._applyPortraitPayload({ ...data.payload, coordinatorId: senderId });
  }

  /**
   * Notify local portrait subscribers (console, local mixer).
   * @param {Object} payload
   * @private
   */
  _notifySubscribers(payload) {
    for (const callback of this._portraitSubscribers) {
      try {
        callback(payload);
      } catch (error) {
        console.error("Soundstage | Portrait subscriber error:", error);
      }
    }
  }

  /**
   * Handle incoming SFX impulse. Requires an attested sender known to the world and authorized
   * by the current permission policy for the target button; deduplicates by impulseId.
   * @param {Object} data
   * @param {string|null} senderId
   * @private
   */
  _handleImpulse(data, senderId = null) {
    if (!isPlainObject(data) || !isPlainObject(data.payload)) return;
    if (!this.permissionManager.verifySender(senderId, data)) {
      console.warn("Soundstage | Impulse from unknown sender ignored");
      return;
    }

    const payload = data.payload;
    const targetId = payload.buttonId ?? payload.assetId ?? null;
    if (!this.permissionManager.can(senderId, "play", "sfx", targetId)) {
      console.warn("Soundstage | Impulse from unauthorized sender ignored");
      return;
    }

    // Deduplicate impulses
    const impulseKey = data.impulseId ?? `${senderId}:${payload.buttonId}:${data.timestamp}`;
    if (this._processedImpulses.has(impulseKey)) return;
    this._processedImpulses.add(impulseKey);
    if (this._processedImpulses.size > 500) {
      const first = this._processedImpulses.values().next().value;
      this._processedImpulses.delete(first);
    }

    // Notify subscribers
    for (const callback of this._portraitSubscribers) {
      try {
        callback({ type: "impulse", payload, senderId, impulseId: data.impulseId ?? null });
      } catch (error) {
        console.error("Soundstage | Impulse subscriber error:", error);
      }
    }
  }

  /**
   * Handle portrait request
   * @param {Object} data
   * @param {string|null} senderId
   * @private
   */
  _handlePortraitRequest(data, senderId = null) {
    if (!this._isCoordinator || !isPlainObject(data)) return;
    if (!this.permissionManager.verifySender(senderId, data)) return;
    
    this._sendResponse(data.requestId, this._sessionState);
  }

  /**
   * Broadcast current portrait to all clients
   * @private
   */
  _broadcastPortrait() {
    if (!this._isCoordinator || !this._sessionState) return;

    this.transport.broadcastPortrait(this._sessionState);
    // The coordinator applies its own portrait locally: socket messages are not echoed to the sender.
    this._notifySubscribers(this._sessionState);
  }

  /**
   * Send response to a pending request
   * @param {string} requestId
   * @param {Object} payload
   * @private
   */
  _sendResponse(requestId, payload) {
    if (!requestId) return;
    try {
      game.socket?.emit("module.soundstage", {
        type: "response",
        responseTo: requestId,
        payload
      });
    } catch (error) {
      console.warn("Soundstage | Could not send response:", error);
    }
  }

  /**
   * Subscribe to portrait updates
   * @param {Function} callback
   * @returns {Function} unsubscribe
   */
  subscribeToPortraits(callback) {
    this._portraitSubscribers.add(callback);
    return () => this._portraitSubscribers.delete(callback);
  }

  /**
   * Load session state from storage
   * @private
   */
  async _loadSessionState() {
    // Session state lives in memory on the coordinator (DATA_MODEL). A coordinator process
    // restart starts a new session; clients converge by replacing their state when they receive
    // the new session portrait (or when requestPortraitSync observes the new sessionId).
    this._sessionState = this._defaultSessionState();
  }

  /**
   * @param {{sessionId?: string, coordinatorId?: string|null, mandateRevision?: number}} [overrides]
   * @returns {Object}
   * @private
   */
  _defaultSessionState(overrides = {}) {
    return {
      sessionId: overrides.sessionId ?? crypto.randomUUID(),
      coordinatorId: overrides.coordinatorId ?? this._coordinatorId,
      mandateRevision: overrides.mandateRevision ?? this._mandateRevision,
      catalogRevision: this.worldStore.getRevision(),
      mode: "soundstage",
      suspended: false,
      musicOverride: false,
      activeSceneId: null,
      activeCombatId: null,
      activeSoundscapeId: null,
      unsavedAdjustments: {},
      boardState: {},
      layerState: {},
      transportState: {},
      stopEpoch: 0,
      gmMixerState: { master: 1, sfx: 1, ambience: 1, music: 1, mute: false }
    };
  }

  /**
   * Update session state (coordinator only)
   * @param {Object} updates
   * @returns {void}
   */
  updateSessionState(updates) {
    if (!this._isCoordinator) return;
    
    this._sessionState = this._deepMerge(this._sessionState, updates);
    if (this._suppressBroadcast === 0) this._broadcastPortrait();
  }
}

export default SessionCoordinator;
