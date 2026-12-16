/** Manual transport and collective stop shared by the session coordinator. */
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
