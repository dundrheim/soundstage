/**
 * Soundstage — Session Coordinator
 * Single coordinator per world/session that serializes commands and distributes state.
 */

import { SessionTransport } from "./transport.mjs";
import { PermissionManager } from "./policy.mjs";
import { WorldStore } from "../world/store.mjs";

const COORDINATOR_KEY = "soundstage_coordinator";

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
  }

  /**
   * Initialize coordinator (called in ready hook)
   * @returns {Promise<void>}
   */
  async initialize() {
    // Determine if we are the coordinator (active GM)
    this._determineCoordinator();
    
    // Register transport handlers
    this.transport.on("command", (data) => this._handleCommand(data));
    this.transport.on("portrait", (data) => this._handlePortrait(data));
    this.transport.on("impulse", (data) => this._handleImpulse(data));
    this.transport.on("requestPortrait", (data) => this._handlePortraitRequest(data));
    
    // Listen for GM changes
    Hooks.on("updateUser", (user, data) => {
      if (data.isGM !== undefined) {
        this._determineCoordinator();
      }
    });

    // Load or create session state
    await this._loadSessionState();
    
    console.log(`Soundstage | Coordinator initialized (isCoordinator: ${this._isCoordinator})`);
  }

  /**
   * Determine if this client is the coordinator
   * @private
   */
  _determineCoordinator() {
    const activeGM = game.users?.activeGM;
    this._coordinatorId = activeGM?.id || null;
    this._isCoordinator = (game.user?.id === this._coordinatorId);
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
      // Forward to coordinator
      return this.transport.sendCommand(enriched);
    }

    return this._processCommand(enriched);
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
    const authorId = command.authorId ?? game.user?.id ?? null;
    const canExecute = this.permissionManager.can(
      authorId,
      command.action || command.type,
      command.targetType || "global",
      command.targetId ?? command.layerId ?? command.soundscapeId ?? null
    );

    if (!canExecute) {
      return { success: false, error: "Permission denied" };
    }

    // Apply command to session state
    const result = await this._applyCommand(command);

    if (result?.success) {
      this._processedCommands.add(cmdKey);
      // Clean old entries
      if (this._processedCommands.size > 1000) {
        const first = this._processedCommands.values().next().value;
        this._processedCommands.delete(first);
      }

      // Broadcast updated portrait
      this._broadcastPortrait();
    }

    return result ?? { success: false, error: "Command failed" };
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
        const { layerId, gain, fadeMs = 0 } = command;
        state.layerState ??= {};
        state.layerState[layerId] = { gain, fadeMs };
        await director.ambienceManager.setLayerGain(layerId, gain, fadeMs);
        return { success: true };
      }
      case "applyMix": {
        const { mixId } = command;
        state.layerState ??= {};
        state.layerState.activeMixId = mixId;
        await director.ambienceManager.applyMix(mixId);
        return { success: true };
      }
      case "applySoundscape": {
        const { soundscapeId } = command;
        return director.applySoundscape(soundscapeId);
      }
      case "setMixerState": {
        state.gmMixerState = { ...defaultMix, ...(state.gmMixerState ?? {}), ...(command.gmMixerState ?? {}) };
        return { success: true };
      }
      case "setMixer": {
        const { channel, value } = command;
        state.gmMixerState = { ...defaultMix, ...(state.gmMixerState ?? {}), [channel]: value };
        return { success: true };
      }
      case "setMute": {
        const { channel, muted } = command;
        const gmMixer = { ...defaultMix, ...(state.gmMixerState ?? {}) };
        if (channel === "master") gmMixer.mute = muted;
        else gmMixer[`${channel}Mute`] = muted;
        state.gmMixerState = gmMixer;
        return { success: true };
      }
      case "playMusic": {
        await director.musicManager.play();
        return { success: true };
      }
      case "pauseMusic": {
        await director.musicManager.pause();
        return { success: true };
      }
      case "stopMusic": {
        await director.musicManager.stop();
        return { success: true };
      }
      case "nextMusic": {
        await director.musicManager.next();
        return { success: true };
      }
      case "previousMusic": {
        await director.musicManager.previous();
        return { success: true };
      }
      case "seekMusic": {
        await director.musicManager.seek(command.position);
        return { success: true };
      }
      case "setMusicOverride": {
        await director.setManualMusic(command.playlistId, command.entryId);
        return { success: true };
      }
      case "releaseMusicOverride": {
        await director.releaseMusicOverride();
        return { success: true };
      }
      case "stopAll": {
        await director.stopAll();
        return { success: true };
      }
      case "releaseSuspension": {
        await director.releaseSuspension();
        return { success: true };
      }
      case "loadPlaylist": {
        const { playlistId } = command;
        state.transportState ??= {};
        state.transportState.playlistId = playlistId;
        await director.musicManager.loadPlaylist(playlistId);
        return { success: true };
      }
      default:
        return { success: false, error: `Unknown command type: ${command.type}` };
    }
  }

  /**
   * Handle incoming command (coordinator only)
   * @param {Object} data
   * @private
   */
  async _handleCommand(data) {
    if (!this._isCoordinator) return;

    // Membership filter only: socket authorship is not proven in Foundry 14.371 (ADR 02 / F3).
    if (!this.permissionManager.verifySender(data?.userId, data)) {
      this._sendResponse(data?.commandId, { error: "Invalid sender" });
      return;
    }

    const command = {
      ...(data.payload ?? {}),
      commandId: data.commandId,
      authorId: data.userId,
      timestamp: data.timestamp ?? Date.now()
    };
    const result = await this._processCommand(command);
    this._sendResponse(data.commandId, result);
  }

  /**
   * Deep merge two objects
   * @param {Object} target
   * @param {Object} source
   * @returns {Object}
   * @private
   */
  _deepMerge(target, source) {
    if (!target) return { ...source };
    if (!source) return { ...target };
    
    const result = { ...target };
    for (const key of Object.keys(source)) {
      if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
        result[key] = this._deepMerge(target[key], source[key]);
      } else {
        result[key] = source[key];
      }
    }
    return result;
  }

  /**
   * Handle incoming portrait
   * @param {Object} data
   * @private
   */
  _handlePortrait(data) {
    // Verify this is from the coordinator
    if (data.coordinatorId !== this._coordinatorId) {
      console.warn("Soundstage | Portrait from non-coordinator ignored");
      return;
    }

    // Deep merge session state (not shallow replace)
    this._sessionState = this._deepMerge(this._sessionState, data.payload);

    // Notify subscribers
    this._notifySubscribers(data.payload);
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
   * Handle incoming SFX impulse
   * @param {Object} data
   * @private
   */
  _handleImpulse(data) {
    // Deduplicate impulses
    if (this._processedImpulses.has(data.impulseId)) return;
    this._processedImpulses.add(data.impulseId);
    if (this._processedImpulses.size > 500) {
      const first = this._processedImpulses.values().next().value;
      this._processedImpulses.delete(first);
    }

    // Notify subscribers
    for (const callback of this._portraitSubscribers) {
      try {
        callback({ type: "impulse", payload: data.payload });
      } catch (error) {
        console.error("Soundstage | Impulse subscriber error:", error);
      }
    }
  }

  /**
   * Handle portrait request
   * @param {Object} data
   * @private
   */
  _handlePortraitRequest(data) {
    if (!this._isCoordinator) return;
    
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
    game.socket?.emit("module.soundstage", {
      type: "response",
      responseTo: requestId,
      payload
    });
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
    // In a real implementation, this would load from ClientSettings
    // For now, initialize empty state
    this._sessionState = {
      sessionId: crypto.randomUUID(),
      coordinatorId: this._coordinatorId,
      mandateRevision: this._mandateRevision,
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
    this._broadcastPortrait();
  }
}

export default SessionCoordinator;
