/**
 * Soundstage — Music Manager
 * Manages playlists, queue, playback, shuffle, repeat, and position tracking.
 */

export class MusicManager {
  /**
   * @param {AudioEngine} audioEngine
   * @param {Library} library
   */
  constructor(audioEngine, library) {
    this.audioEngine = audioEngine;
    this.library = library;
    
    this._currentVoice = null;
    this._currentPlaylistId = null;
    this._currentEntryIndex = -1;
    this._queue = []; // Array of { entryId, assetId, occurrenceId }
    this._savedOrder = [];
    this._shuffle = false;
    this._repeat = "none"; // none, one, all
    this._state = "stopped"; // stopped, playing, paused
    this._position = 0;
    this._duration = 0;
    this._checkpoint = null; // For combat interruption
    this._musicOverride = false;
  }

  /**
   * Load a playlist
   * @param {string} playlistId
   * @returns {Promise<void>}
   */
  async loadPlaylist(playlistId) {
    const playlist = this.library.getPlaylist(playlistId);
    if (!playlist) return;

    this._currentPlaylistId = playlistId;
    this._savedOrder = [...playlist.entryOrder];
    this._rebuildQueue();
    this._currentEntryIndex = -1;
  }

  /**
   * Rebuild queue based on shuffle/repeat settings
   * @private
   */
  _rebuildQueue() {
    const entries = this.library.getPlaylistEntries(this._currentPlaylistId);
    
    if (this._shuffle) {
      // Fisher-Yates shuffle
      const shuffled = [...entries];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      this._queue = shuffled.map(e => ({
        entryId: e.id,
        assetId: e.assetId,
        occurrenceId: crypto.randomUUID()
      }));
    } else {
      this._queue = entries.map(e => ({
        entryId: e.id,
        assetId: e.assetId,
        occurrenceId: crypto.randomUUID()
      }));
    }
  }

  /**
   * Play current or next track
   * @returns {Promise<{success: boolean, error?: string}>}
   */
  async play() {
    if (this._state === "playing" && this._currentVoice) {
      return { success: true };
    }

    if (this._state === "paused" && this._currentVoice) {
      await this.audioEngine.play(this._currentVoice.instanceId);
      this._state = "playing";
      return { success: true };
    }

    return this._playNext();
  }

  /**
   * Play next track in queue (skips missing assets without looping forever)
   * @private
   */
  async _playNext() {
    if (!this._currentPlaylistId || this._queue.length === 0) {
      return { success: false, error: "No playlist loaded" };
    }

    let index = this._currentEntryIndex + 1;
    for (let attempts = 0; attempts <= this._queue.length; attempts++) {
      if (index >= this._queue.length) {
        if (this._repeat === "all") {
          index = 0;
        } else {
          this._state = "stopped";
          this._currentVoice = null;
          return { success: false, error: "End of playlist" };
        }
      }
      const item = this._queue[index];
      if (item && this.library.getAsset(item.assetId)) return this._playIndex(index);
      index++;
    }

    this._state = "stopped";
    this._currentVoice = null;
    return { success: false, error: "No playable entries" };
  }

  /**
   * Start the queue item at a given index as a new occurrence/voice.
   * @private
   */
  async _playIndex(index) {
    const item = this._queue[index];
    const asset = item ? this.library.getAsset(item.assetId) : null;
    if (!asset) return { success: false, error: "Asset not found" };

    try {
      const voice = await this.audioEngine.createVoice({
        assetId: asset.id,
        locator: asset.locator,
        origin: "collective",
        channel: "music",
        loop: false,
        volume: 1.0
      });
      voice.occurrenceId = item.occurrenceId;
      this._currentVoice = voice;
      this._currentEntryIndex = index;

      // Natural end is validated against the occurrence that is still current.
      this.audioEngine.onEnded(voice.instanceId, () => {
        if (this._currentVoice !== voice) {
          console.log("Soundstage | Ignoring ended event for stale occurrence");
          return;
        }
        if (this._repeat === "one") {
          this._playIndex(index);
        } else {
          this._playNext();
        }
      });

      await this.audioEngine.play(voice.instanceId);
      this._state = "playing";
      this._position = 0;
      this._duration = asset.duration || 0;
      return { success: true };
    } catch (error) {
      console.error("Soundstage | Failed to play music:", error);
      this._state = "stopped";
      this._currentVoice = null;
      return { success: false, error: error.message };
    }
  }

  /**
   * Replay the current track (repeat one)
   * @private
   */
  async _playCurrent() {
    if (this._currentEntryIndex < 0) return { success: false, error: "No current entry" };
    return this._playIndex(this._currentEntryIndex);
  }

  /**
   * Pause playback
   * @returns {Promise<void>}
   */
  async pause() {
    if (this._currentVoice && this._state === "playing") {
      // Sound#currentTime is only defined while playing; read it before pausing.
      this._position = Number(this._currentVoice.sound.currentTime) || 0;
      await this.audioEngine.pause(this._currentVoice.instanceId);
      this._state = "paused";
    }
  }

  /**
   * Stop playback
   * @returns {Promise<void>}
   */
  async stop() {
    if (this._currentVoice) {
      await this.audioEngine.stop(this._currentVoice.instanceId);
      this._currentVoice = null;
    }
    this._state = "stopped";
    this._position = 0;
    this._currentEntryIndex = -1;
  }

  /**
   * Skip to next track
   * @returns {Promise<void>}
   */
  async next() {
    if (this._currentVoice) {
      await this.audioEngine.stop(this._currentVoice.instanceId);
      this._currentVoice = null;
    }
    await this._playNext();
  }

  /**
   * Skip to previous track
   * @returns {Promise<void>}
   */
  async previous() {
    if (this._currentVoice) {
      await this.audioEngine.stop(this._currentVoice.instanceId);
      this._currentVoice = null;
    }
    this._currentEntryIndex = Math.max(0, this._currentEntryIndex - 2);
    await this._playNext();
  }

  /**
   * Seek to position (restarts the Sound with an offset; see AudioEngine.seek).
   * @param {number} position
   * @returns {Promise<void>}
   */
  async seek(position) {
    if (!this._currentVoice) return;
    const target = Math.max(0, Number(position) || 0);
    await this.audioEngine.seek(this._currentVoice.instanceId, target);
    this._position = target;
  }

  /**
   * Set shuffle mode
   * @param {boolean} enabled
   * @returns {void}
   */
  setShuffle(enabled) {
    this._shuffle = enabled;
    this._rebuildQueue();
  }

  /**
   * Set repeat mode
   * @param {string} mode
   * @returns {void}
   */
  setRepeat(mode) {
    this._repeat = mode;
  }

  /**
   * Capture checkpoint for combat interruption
   * @returns {Object|null}
   */
  captureCheckpoint() {
    if (!this._currentVoice || this._state !== "playing") return null;

    return {
      playlistId: this._currentPlaylistId,
      entryIndex: this._currentEntryIndex,
      position: this._currentVoice.sound.currentTime || 0,
      occurrenceId: this._queue[this._currentEntryIndex]?.occurrenceId
    };
  }

  /**
   * Restore from checkpoint
   * @param {Object} checkpoint
   * @returns {Promise<void>}
   */
  async restoreCheckpoint(checkpoint) {
    if (!checkpoint) return;

    await this.loadPlaylist(checkpoint.playlistId);
    this._currentEntryIndex = checkpoint.entryIndex - 1;
    
    // Seek to position after starting
    const result = await this._playNext();
    if (result.success && this._currentVoice) {
      await this.seek(checkpoint.position);
    }
  }

  /**
   * Enable music override (manual selection)
   * @returns {void}
   */
  enableOverride() {
    this._musicOverride = true;
  }

  /**
   * Disable music override
   * @returns {void}
   */
  disableOverride() {
    this._musicOverride = false;
  }

  /**
   * Check if override is active
   * @returns {boolean}
   */
  isOverrideActive() {
    return this._musicOverride;
  }

  /**
   * Get current playback state
   * @returns {Object}
   */
  getState() {
    return {
      state: this._state,
      playlistId: this._currentPlaylistId,
      entryIndex: this._currentEntryIndex,
      position: this._position,
      duration: this._duration,
      shuffle: this._shuffle,
      repeat: this._repeat,
      override: this._musicOverride,
      queue: this._queue.map(q => ({ entryId: q.entryId, occurrenceId: q.occurrenceId }))
    };
  }

  /**
   * Stop all music
   * @returns {Promise<void>}
   */
  async stopAll() {
    await this.stop();
    this._queue = [];
    this._checkpoint = null;
  }

  /**
   * Sync state from coordinator (for cross-client sync)
   * @param {Object} state
   * @returns {Promise<void>}
   */
  async syncState(state) {
    if (!state) return;
    
    if (state.playlistId && state.playlistId !== this._currentPlaylistId) {
      await this.loadPlaylist(state.playlistId);
    }
    
    if (state.entryIndex !== undefined && state.entryIndex !== this._currentEntryIndex) {
      this._currentEntryIndex = state.entryIndex - 1;
      await this._playNext();
    }
    
    if (state.position !== undefined && this._currentVoice) {
      await this.seek(state.position);
    }
    
    if (state.shuffle !== undefined) {
      this.setShuffle(state.shuffle);
    }
    
    if (state.repeat !== undefined) {
      this.setRepeat(state.repeat);
    }
    
    if (state.override !== undefined) {
      if (state.override) {
        this.enableOverride();
      } else {
        this.disableOverride();
      }
    }
  }

  /**
   * Broadcast position update to other clients
   * @param {SessionTransport} transport - Session transport instance
   * @returns {void}
   */
  broadcastPosition(transport) {
    if (this._currentVoice && this._state === "playing") {
      this._position = this._currentVoice.sound.currentTime || 0;
      if (transport) {
        transport.broadcastPortrait({
          type: "musicPosition",
          position: this._position,
          playlistId: this._currentPlaylistId,
          entryIndex: this._currentEntryIndex,
          occurrenceId: this._queue[this._currentEntryIndex]?.occurrenceId
        });
      }
    }
  }
}

export default MusicManager;
