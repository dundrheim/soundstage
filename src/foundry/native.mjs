/**
 * Soundstage — Native Audio Integration
 * Manages the boundary between Soundstage and Foundry native audio.
 */

export class NativeIntegration {
  /**
   * @param {SessionCoordinator} coordinator
   * @param {AudioEngine} audioEngine
   */
  constructor(coordinator, audioEngine) {
    this.coordinator = coordinator;
    this.audioEngine = audioEngine;
    this._nativePlaylists = new Map();
  }

  /**
   * Get all native playlists (read-only)
   * @returns {Playlist[]}
   */
  getNativePlaylists() {
    return Array.from(game.playlists?.values() || []).map(p => ({
      id: p.id,
      name: p.name,
      sounds: (p.sounds || []).map(s => ({
        id: s.id,
        name: s.name,
        path: s.path,
        playing: s.playing
      }))
    }));
  }

  /**
   * Check if native audio is currently playing
   * @returns {boolean}
   */
  isNativePlaying() {
    for (const playlist of game.playlists?.values() || []) {
      for (const sound of playlist.sounds || []) {
        if (sound.playing) return true;
      }
    }
    return false;
  }

  /**
   * Stop all native audio (when entering Soundstage mode)
   * @returns {Promise<void>}
   */
  async stopNativeAudio() {
    for (const playlist of game.playlists?.values() || []) {
      for (const sound of playlist.sounds || []) {
        if (sound.playing) {
          try {
            await sound.stop();
          } catch (e) {
            console.warn("Soundstage | Failed to stop native sound:", e);
          }
        }
      }
    }
  }

  /**
   * Handle switching to native mode
   * @returns {Promise<void>}
   */
  async enterNativeMode() {
    const sessionState = this.coordinator.getSessionState();
    if (!sessionState) return;

    // Stop all Soundstage audio
    await this.audioEngine.stopAllByOrigin("collective");
    await this.audioEngine.stopAllByOrigin("local");

    // Invalidate generation
    this.audioEngine.invalidateGeneration();

    // Update session state
    sessionState.mode = "native";
    sessionState.suspended = true;
    this.coordinator.updateSessionState(sessionState);
  }

  /**
   * Handle switching back to Soundstage mode
   * @returns {Promise<void>}
   */
  async enterSoundstageMode() {
    const sessionState = this.coordinator.getSessionState();
    if (!sessionState) return;

    sessionState.mode = "soundstage";
    sessionState.suspended = false;
    this.coordinator.updateSessionState(sessionState);

    // Re-evaluate context
    if (sessionState.activeSceneId) {
      await this.director?.handleSceneChange(sessionState.activeSceneId);
    }
  }

  /**
   * Import a native playlist as Soundstage playlist
   * @param {string} playlistId
   * @returns {Promise<Object>}
   */
  async importNativePlaylist(playlistId) {
    const nativePlaylist = game.playlists?.get(playlistId);
    if (!nativePlaylist) {
      return { success: false, error: "Playlist not found" };
    }

    // This would delegate to ImportManager
    // For now, return the data structure
    return {
      success: true,
      name: nativePlaylist.name,
      sounds: (nativePlaylist.sounds || []).map(s => ({
        path: s.path,
        name: s.name
      }))
    };
  }
}

export default NativeIntegration;
