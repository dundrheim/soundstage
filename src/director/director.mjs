/**
 * Soundstage — Soundscape Director
 * Resolves combined target state for all channels based on context.
 */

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

export class SoundscapeDirector {
  /**
   * @param {Library} library
   * @param {SFXManager} sfxManager
   * @param {AmbienceManager} ambienceManager
   * @param {MusicManager} musicManager
   * @param {SessionCoordinator} coordinator
   */
  constructor(library, sfxManager, ambienceManager, musicManager, coordinator) {
    this.library = library;
    this.sfxManager = sfxManager;
    this.ambienceManager = ambienceManager;
    this.musicManager = musicManager;
    this.coordinator = coordinator;
  }

  /**
   * Apply a soundscape configuration
   * @param {string} soundscapeId
   * @returns {Promise<{success: boolean, error?: string}>}
   */
  async applySoundscape(soundscapeId) {
    const soundscape = this.library.getSoundscape(soundscapeId);
    if (!soundscape) {
      return { success: false, error: "Soundscape not found" };
    }

    const sessionState = this.coordinator.getSessionState();
    if (!sessionState) {
      return { success: false, error: "No session state" };
    }

    // Check if suspended
    if (sessionState.suspended) {
      return { success: false, error: "Session suspended" };
    }

    // Apply each channel
    const channels = soundscape.channels || {};

    // SFX Board
    if (channels.sfx?.boardId) {
      sessionState.boardState.activeBoardId = channels.sfx.boardId;
      // Board association doesn't auto-trigger SFX
    }

    // Ambience Mix
    if (channels.ambience?.mixId) {
      await this.applyAmbienceMix(sessionState, channels.ambience.mixId);
    }

    // Music
    if (channels.music?.playlistId && !sessionState.musicOverride) {
      await this.musicManager.loadPlaylist(channels.music.playlistId);
      if (channels.music.entryId) {
        // TODO: Jump to specific entry
      }
      await this.musicManager.play();
      sessionState.transportState.playlistId = channels.music.playlistId;
    }

    // Update active soundscape
    sessionState.activeSoundscapeId = soundscapeId;

    // Broadcast update
    this.coordinator.updateSessionState(sessionState);

    return { success: true };
  }

  /**
   * Apply a saved Ambient Mix to the session operational state and local manager.
   * Shared active layers are preserved by the AmbienceManager reconciler (R-14).
   * The saved mix in the catalog is never modified (R-31).
   * @param {Object} sessionState
   * @param {string} mixId
   * @param {number|null} [transitionMs=null]
   * @returns {Promise<boolean>}
   */
  async applyAmbienceMix(sessionState, mixId, transitionMs = null) {
    const mix = this.library?.getMix?.(mixId);
    if (!mix) return false;
    const ms = Math.min(10000, nonNegative(
      transitionMs ?? sessionState?.layerState?.transitionMs,
      1000
    ));
    const nextLayerState = {
      activeMixId: mixId,
      transitionMs: ms,
      transitionSeq: (Number(sessionState?.layerState?.transitionSeq) || 0) + 1
    };
    for (const [key, link] of Object.entries(mix.links ?? {})) {
      if (!link || typeof link !== "object") continue;
      const layerId = link.layerId || key;
      if (!layerId) continue;
      nextLayerState[layerId] = {
        layerId,
        active: Boolean(link.active),
        gain: clamp01(link.gain, 1),
        fadeIn: nonNegative(link.fadeIn, ms),
        fadeOut: nonNegative(link.fadeOut, ms)
      };
    }
    if (sessionState) sessionState.layerState = nextLayerState;
    if (typeof this.ambienceManager?.applyDesiredState === "function") {
      await this.ambienceManager.applyDesiredState(nextLayerState, { transitionMs: ms });
    } else {
      await this.ambienceManager?.applyMix?.(mixId);
    }
    return true;
  }

  /**
   * Handle combat start
   * @param {string} combatId
   * @param {string} sceneId
   * @returns {Promise<void>}
   */
  async handleCombatStart(combatId, sceneId) {
    const sessionState = this.coordinator.getSessionState();
    if (!sessionState || sessionState.suspended) return;

    const soundscape = sessionState.activeSoundscapeId 
      ? this.library.getSoundscape(sessionState.activeSoundscapeId)
      : null;

    if (!soundscape?.combatConfig) return;

    // Capture music checkpoint
    const checkpoint = this.musicManager.captureCheckpoint();
    if (checkpoint) {
      sessionState.transportState.combatCheckpoint = checkpoint;
    }

    // Apply combat config
    const combatConfig = soundscape.combatConfig;

    if (combatConfig.ambience?.mixId && !sessionState.musicOverride) {
      await this.applyAmbienceMix(sessionState, combatConfig.ambience.mixId);
    }

    if (combatConfig.music?.playlistId && !sessionState.musicOverride) {
      await this.musicManager.loadPlaylist(combatConfig.music.playlistId);
      await this.musicManager.play();
      sessionState.transportState.playlistId = combatConfig.music.playlistId;
    }

    sessionState.activeCombatId = combatId;
    this.coordinator.updateSessionState(sessionState);
  }

  /**
   * Handle combat end
   * @param {string} combatId
   * @returns {Promise<void>}
   */
  async handleCombatEnd(combatId) {
    const sessionState = this.coordinator.getSessionState();
    if (!sessionState || sessionState.activeCombatId !== combatId) return;

    // Restore music if checkpoint exists and no override
    const checkpoint = sessionState.transportState.combatCheckpoint;
    if (checkpoint && !sessionState.musicOverride) {
      await this.musicManager.restoreCheckpoint(checkpoint);
    }

    // Restore ambience to soundscape config
    const soundscape = sessionState.activeSoundscapeId
      ? this.library.getSoundscape(sessionState.activeSoundscapeId)
      : null;

    if (soundscape?.channels?.ambience?.mixId) {
      await this.applyAmbienceMix(sessionState, soundscape.channels.ambience.mixId);
    }

    sessionState.activeCombatId = null;
    sessionState.transportState.combatCheckpoint = null;
    this.coordinator.updateSessionState(sessionState);
  }

  /**
   * Handle scene change
   * @param {string} sceneId
   * @returns {Promise<void>}
   */
  async handleSceneChange(sceneId) {
    const sessionState = this.coordinator.getSessionState();
    if (!sessionState || sessionState.suspended) return;

    // Check for soundscape link
    const soundscape = this.library.getSoundscapeForScene(sceneId);
    if (soundscape) {
      await this.applySoundscape(soundscape.id);
    }

    sessionState.activeSceneId = sceneId;
    this.coordinator.updateSessionState(sessionState);
  }

  /**
   * Stop all audio (Stop All command)
   * @returns {Promise<void>}
   */
  async stopAll() {
    await this.sfxManager.stopAll();
    await this.ambienceManager.stopAll();
    await this.musicManager.stopAll();

    const sessionState = this.coordinator.getSessionState();
    if (sessionState) {
      sessionState.suspended = true;
      sessionState.boardState = {};
      sessionState.layerState = {};
      sessionState.transportState = {};
      this.coordinator.updateSessionState(sessionState);
    }

    // Audio generation invalidation is driven by the coordinator stopEpoch transition (main.mjs),
    // so the coordinator and remote clients advance exactly once and stay in sync.
  }

  /**
   * Release suspension
   * @returns {Promise<void>}
   */
  async releaseSuspension() {
    const sessionState = this.coordinator.getSessionState();
    if (!sessionState) return;

    sessionState.suspended = false;
    
    // Re-evaluate current context
    if (sessionState.activeSceneId) {
      await this.handleSceneChange(sessionState.activeSceneId);
    } else if (sessionState.activeSoundscapeId) {
      await this.applySoundscape(sessionState.activeSoundscapeId);
    }
  }

  /**
   * Release music override
   * @returns {Promise<void>}
   */
  async releaseMusicOverride() {
    const sessionState = this.coordinator.getSessionState();
    if (!sessionState) return;

    sessionState.musicOverride = false;
    this.musicManager.disableOverride();

    // Re-evaluate music based on current context
    if (sessionState.activeCombatId) {
      const soundscape = sessionState.activeSoundscapeId
        ? this.library.getSoundscape(sessionState.activeSoundscapeId)
        : null;
      if (soundscape?.combatConfig?.music?.playlistId) {
        await this.musicManager.loadPlaylist(soundscape.combatConfig.music.playlistId);
        await this.musicManager.play();
      }
    } else if (sessionState.activeSoundscapeId) {
      const soundscape = this.library.getSoundscape(sessionState.activeSoundscapeId);
      if (soundscape?.channels?.music?.playlistId) {
        await this.musicManager.loadPlaylist(soundscape.channels.music.playlistId);
        await this.musicManager.play();
      }
    }

    this.coordinator.updateSessionState(sessionState);
  }

  /**
   * Set manual music (activates override)
   * @param {string} playlistId
   * @param {string} [entryId]
   * @returns {Promise<{success: boolean, error?: string}>}
   */
  async setManualMusic(playlistId, entryId = null) {
    const sessionState = this.coordinator.getSessionState();
    if (!sessionState) return { success: false, error: "No session state" };
    if (!this.library?.getPlaylist?.(playlistId)) {
      return { success: false, error: "Playlist not found" };
    }

    sessionState.musicOverride = true;
    this.musicManager.enableOverride();

    let result;
    if (entryId) {
      result = await this.musicManager.playEntry(playlistId, entryId);
    } else {
      const loaded = await this.musicManager.loadPlaylist(playlistId);
      if (loaded === false) return { success: false, error: "Playlist not found" };
      result = await this.musicManager.play();
    }
    if (result?.success === false) return result;

    sessionState.transportState ??= {};
    sessionState.transportState.playlistId = playlistId;
    if (typeof this.musicManager.getTransportSnapshot === "function") {
      sessionState.transportState = {
        ...sessionState.transportState,
        ...this.musicManager.getTransportSnapshot()
      };
    }
    this.coordinator.updateSessionState(sessionState);
    return result ?? { success: true };
  }
}

export default SoundscapeDirector;
