/**
 * Soundstage — Music Manager
 * Manages playlists, temporary queue, playback, shuffle, repeat, position and session sync.
 *
 * Queue semantics (proposal while Q-05 remains open):
 * - Temporary queue items play before the playlist sequence and are consumed once.
 * - Shuffle orders the saved playlist sequence only; it does not reorder the temporary queue.
 * - Repeat "one" repeats the current occurrence; "all" loops the playlist sequence after the
 *   temporary queue is exhausted; "none" stops at the end.
 */

const REPEAT_MODES = ["none", "one", "all"];

const randomId = () => {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch (error) { /* fallback below */ }
  return `occ_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
};

const clampDuration = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};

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
    this._queue = []; // playlist occurrences: {entryId, assetId, occurrenceId, source}
    this._explicitQueue = []; // temporary queue occurrences
    this._savedOrder = [];
    this._shuffle = false;
    this._repeat = "none"; // none, one, all
    this._state = "stopped"; // stopped, playing, paused
    this._position = 0;
    this._duration = 0;
    this._checkpoint = null; // For combat interruption
    this._musicOverride = false;
    this._currentOccurrence = null; // {entryId, assetId, occurrenceId, source}
    this._applyingSession = false;
    /** Optional change listener used by the coordinator/UI to publish transport state. */
    this.onChange = null;
  }

  _notifyChange() {
    if (this._applyingSession) return;
    try {
      this.onChange?.();
    } catch (error) {
      console.warn("Soundstage | Music onChange listener failed:", error);
    }
  }

  _makeOccurrence(entryId, assetId, source = "playlist", occurrenceId = null) {
    return { entryId, assetId, occurrenceId: occurrenceId ?? randomId(), source };
  }

  /**
   * Detach the current voice/occurrence before an explicit stop. Foundry's Sound may dispatch an
   * end event while stopping; detaching first makes the onEnded callback ignore stale occurrences.
   */
  _detachCurrent() {
    const voice = this._currentVoice;
    this._currentVoice = null;
    this._currentOccurrence = null;
    return voice;
  }

  _rebuildQueue({ preserveEntryId = null } = {}) {
    const entries = this._currentPlaylistId
      ? this.library.getPlaylistEntries(this._currentPlaylistId)
      : [];
    const ordered = [...entries];
    if (this._shuffle) {
      for (let i = ordered.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
      }
    }
    this._queue = ordered.map((entry) => this._makeOccurrence(entry.id, entry.assetId, "playlist"));
    if (preserveEntryId) {
      const index = this._queue.findIndex((item) => item.entryId === preserveEntryId);
      this._currentEntryIndex = index;
    }
  }

  /**
   * Load a playlist (stops the current voice when switching playlists).
   * @param {string} playlistId
   * @returns {Promise<boolean>}
   */
  async loadPlaylist(playlistId) {
    const playlist = this.library.getPlaylist?.(playlistId);
    if (!playlist) return false;

    const voice = this._detachCurrent();
    if (voice) await this.audioEngine.stop(voice.instanceId);
    this._currentPlaylistId = playlistId;
    this._savedOrder = [...(playlist.entryOrder ?? [])];
    this._currentEntryIndex = -1;
    this._state = "stopped";
    this._position = 0;
    this._duration = 0;
    this._rebuildQueue();
    this._notifyChange();
    return true;
  }

  /**
   * Play current or next track (resumes when paused).
   * @returns {Promise<{success: boolean, error?: string}>}
   */
  async play() {
    if (this._state === "playing" && this._currentVoice) {
      return { success: true };
    }

    if (this._state === "paused" && this._currentVoice) {
      const started = await this.audioEngine.play(this._currentVoice.instanceId);
      if (started === false) return { success: false, error: "Playback failed" };
      this._state = "playing";
      this._notifyChange();
      return { success: true };
    }

    return this._playNext();
  }

  /**
   * Play next track: temporary queue first, then playlist sequence (skips missing assets).
   * @private
   */
  async _playNext() {
    if (!this._currentPlaylistId) {
      return { success: false, error: "No playlist loaded" };
    }

    while (this._explicitQueue.length) {
      const item = this._explicitQueue.shift();
      if (item && this.library.getAsset?.(item.assetId)) {
        return this._startOccurrence(item, "queue");
      }
    }

    if (this._queue.length === 0) {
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
          this._currentOccurrence = null;
          this._notifyChange();
          return { success: false, error: "End of playlist" };
        }
      }
      const item = this._queue[index];
      if (item && this.library.getAsset?.(item.assetId)) {
        return this._startOccurrence(item, "playlist", { index });
      }
      index++;
    }

    this._state = "stopped";
    this._currentVoice = null;
    this._currentOccurrence = null;
    this._notifyChange();
    return { success: false, error: "No playable entries" };
  }

  /**
   * Start an occurrence as a new voice. Playlist occurrences update the current playlist index;
   * temporary queue occurrences leave the playlist sequence position untouched.
   * @private
   */
  async _startOccurrence(item, source = "playlist", options = {}) {
    const asset = item ? this.library.getAsset?.(item.assetId) : null;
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

      if (source === "playlist") {
        const index = Number.isInteger(options.index)
          ? options.index
          : this._queue.findIndex((entry) => entry.occurrenceId === item.occurrenceId);
        if (index >= 0) this._currentEntryIndex = index;
      }
      this._currentVoice = voice;
      this._currentOccurrence = {
        entryId: item.entryId,
        assetId: item.assetId,
        occurrenceId: item.occurrenceId,
        source
      };

      this.audioEngine.onEnded(voice.instanceId, () => {
        if (this._currentVoice !== voice) return;
        if (this._currentOccurrence?.occurrenceId !== item.occurrenceId) return;
        this._handleNaturalEnd(item, source);
      });

      const offset = Math.max(0, Number(options.position) || 0);
      const started = await this.audioEngine.play(voice.instanceId, offset > 0 ? { offset } : {});
      if (started === false) {
        if (this._currentVoice === voice) {
          this._currentVoice = null;
          this._currentOccurrence = null;
        }
        this._state = "stopped";
        this._notifyChange();
        return { success: false, error: "Playback failed" };
      }

      this._state = "playing";
      this._position = offset;
      this._duration = clampDuration(voice.sound.duration) || clampDuration(asset.duration);
      if (options.paused) {
        await this.audioEngine.pause(voice.instanceId);
        this._state = "paused";
        this._position = offset;
        this._notifyChange();
      } else {
        this._notifyChange();
      }
      return { success: true, occurrenceId: item.occurrenceId };
    } catch (error) {
      console.error("Soundstage | Failed to play music:", error);
      this._state = "stopped";
      this._currentVoice = null;
      this._currentOccurrence = null;
      this._notifyChange();
      return { success: false, error: error.message };
    }
  }

  /**
   * Natural end validated against the current occurrence; stale voices are ignored.
   * @private
   */
  async _handleNaturalEnd(item, source) {
    if (this._repeat === "one" && (source !== "playlist" || this._queue.some(entry => entry.entryId === item.entryId))) {
      const replay = { ...item, occurrenceId: randomId() };
      if (source === "playlist") {
        const index = this._queue.findIndex((entry) => entry.entryId === item.entryId);
        await this._startOccurrence(replay, "playlist", { index: index >= 0 ? index : this._currentEntryIndex });
      } else {
        await this._startOccurrence(replay, "queue");
      }
      return;
    }
    await this._playNext();
  }

  /**
   * Play a specific playlist entry immediately (manual selection; coordinator marks override).
   * @param {string} playlistId
   * @param {string} entryId
   * @returns {Promise<{success: boolean, error?: string}>}
   */
  async playEntry(playlistId, entryId) {
    if (!playlistId || !entryId) return { success: false, error: "Invalid entry" };
    const playlist = this.library.getPlaylist?.(playlistId);
    if (!playlist) return { success: false, error: "Playlist not found" };
    const entries = this.library.getPlaylistEntries(playlistId);
    const index = entries.findIndex((entry) => entry.id === entryId);
    if (index < 0) return { success: false, error: "Entry not found" };

    if (this._currentPlaylistId !== playlistId) {
      await this.loadPlaylist(playlistId);
    }
    const voice = this._detachCurrent();
    if (voice) await this.audioEngine.stop(voice.instanceId);
    const entry = entries[index];
    const asset = this.library.getAsset?.(entry.assetId);
    if (!asset) return { success: false, error: "Asset not found" };
    const queueIndex = this._queue.findIndex((candidate) => candidate.entryId === entryId);
    const item = this._makeOccurrence(entry.id, entry.assetId, "playlist");
    return this._startOccurrence(item, "playlist", { index: queueIndex >= 0 ? queueIndex : index });
  }

  /**
   * Refresh the current playlist order after catalog edits, preserving the current occurrence.
   */
  refreshCurrentPlaylist() {
    if (!this._currentPlaylistId) return;
    const playlist = this.library.getPlaylist?.(this._currentPlaylistId);
    if (!playlist) {
      this.unload();
      return;
    }
    const order = playlist.entryOrder ?? [];
    if (order.length === this._savedOrder.length && order.every((id,i) => id === this._savedOrder[i])) return;
    const next = this._queue.slice(this._currentEntryIndex + 1).find(item => order.includes(item.entryId));
    this._savedOrder = [...order];
    const preserveEntryId = this._currentOccurrence?.source === "playlist"
      ? this._currentOccurrence.entryId
      : null;
    this._rebuildQueue({ preserveEntryId });
    if (preserveEntryId && !order.includes(preserveEntryId)) {
      this._currentEntryIndex = next
        ? this._queue.findIndex(item => item.entryId === next.entryId) - 1
        : this._queue.length - 1;
    }
    this._notifyChange();
  }

  /** Unload the current playlist and stop local playback (used when the active playlist is deleted). */
  unload() {
    const voice = this._detachCurrent();
    if (voice) this.audioEngine.stop(voice.instanceId).catch(() => {});
    this._currentPlaylistId = null;
    this._currentEntryIndex = -1;
    this._queue = [];
    this._savedOrder = [];
    this._state = "stopped";
    this._position = 0;
    this._duration = 0;
    this._notifyChange();
  }

  /**
   * Pause playback (keeps the position read before pausing).
   * @returns {Promise<void>}
   */
  async pause() {
    if (this._currentVoice && this._state === "playing") {
      // Sound#currentTime is only defined while playing; read it before pausing.
      const read = Number(this._currentVoice.sound.currentTime);
      if (Number.isFinite(read)) this._position = read;
      await this.audioEngine.pause(this._currentVoice.instanceId);
      this._state = "paused";
      this._notifyChange();
    }
  }

  /**
   * Stop playback.
   * @returns {Promise<void>}
   */
  async stop() {
    const voice = this._detachCurrent();
    if (voice) await this.audioEngine.stop(voice.instanceId);
    this._state = "stopped";
    this._position = 0;
    this._currentEntryIndex = -1;
    this._notifyChange();
  }

  /**
   * Skip to next track (temporary queue first).
   * @returns {Promise<void>}
   */
  async next() {
    const voice = this._detachCurrent();
    if (voice) await this.audioEngine.stop(voice.instanceId);
    await this._playNext();
  }

  /**
   * Skip to previous playlist track (restarts the first valid track when at the beginning).
   * @returns {Promise<void>}
   */
  async previous() {
    const voice = this._detachCurrent();
    if (voice) await this.audioEngine.stop(voice.instanceId);
    if (this._currentEntryIndex > 0) this._currentEntryIndex -= 2;
    else this._currentEntryIndex = -1;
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
    this._notifyChange();
  }

  /**
   * Set shuffle mode, preserving the current playlist track index in the new order.
   * @param {boolean} enabled
   */
  setShuffle(enabled) {
    const preserveEntryId = this._currentOccurrence?.source === "playlist"
      ? this._currentOccurrence.entryId
      : null;
    this._shuffle = Boolean(enabled);
    this._rebuildQueue({ preserveEntryId });
    if (!preserveEntryId && this._currentEntryIndex >= 0) this._currentEntryIndex = -1;
    this._notifyChange();
  }

  /**
   * Set repeat mode (none, one, all).
   * @param {string} mode
   */
  setRepeat(mode) {
    if (!REPEAT_MODES.includes(mode)) return;
    this._repeat = mode;
    this._notifyChange();
  }

  /**
   * Append a playlist entry to the temporary playback queue (before the playlist sequence).
   * @param {string} entryId
   * @param {string|null} [playlistId]
   * @returns {{success: boolean, occurrenceId?: string, error?: string}}
   */
  enqueueEntry(entryId, playlistId = this._currentPlaylistId) {
    if (!entryId) return { success: false, error: "Entry not found" };
    const entries = playlistId ? this.library.getPlaylistEntries(playlistId) : [];
    let entry = entries.find((candidate) => candidate.id === entryId);
    if (!entry) {
      // Allow enqueueing an entry id from the catalog even if its playlist is not loaded.
      const catalogEntry = this.library.worldStore?.getCatalog?.().playlistEntries?.[entryId];
      if (catalogEntry) entry = catalogEntry;
    }
    if (!entry) return { success: false, error: "Entry not found" };
    if (!this.library.getAsset?.(entry.assetId)) return { success: false, error: "Asset not found" };
    const item = this._makeOccurrence(entry.id, entry.assetId, "queue");
    this._explicitQueue.push(item);
    this._notifyChange();
    return { success: true, occurrenceId: item.occurrenceId };
  }

  /**
   * Remove an occurrence from the temporary queue.
   * @param {string} occurrenceId
   */
  removeQueued(occurrenceId) {
    const before = this._explicitQueue.length;
    this._explicitQueue = this._explicitQueue.filter((item) => item.occurrenceId !== occurrenceId);
    if (this._explicitQueue.length !== before) this._notifyChange();
    return { success: this._explicitQueue.length !== before };
  }

  /** Clear the temporary queue (saved playlist untouched). */
  clearQueue() {
    if (this._explicitQueue.length) {
      this._explicitQueue = [];
      this._notifyChange();
    }
    return { success: true };
  }

  /**
   * Capture checkpoint for combat interruption (read position before stopping).
   * @returns {Object|null}
   */
  captureCheckpoint() {
    if (!this._currentVoice || this._state !== "playing") return null;
    const time = Number(this._currentVoice.sound.currentTime);
    return {
      playlistId: this._currentPlaylistId,
      entryIndex: this._currentEntryIndex,
      entryId: this._currentOccurrence?.entryId ?? this._queue[this._currentEntryIndex]?.entryId ?? null,
      position: Number.isFinite(time) ? time : this._position,
      occurrenceId: this._currentOccurrence?.occurrenceId ?? this._queue[this._currentEntryIndex]?.occurrenceId
    };
  }

  /**
   * Restore from checkpoint (creates a new occurrence; never resets saved playlist order).
   * @param {Object} checkpoint
   * @returns {Promise<void>}
   */
  async restoreCheckpoint(checkpoint) {
    if (!checkpoint) return;
    const voice = this._detachCurrent();
    if (voice) await this.audioEngine.stop(voice.instanceId);
    await this.loadPlaylist(checkpoint.playlistId);
    let index = this._queue.findIndex((item) => item.entryId === checkpoint.entryId);
    if (index < 0 && Number.isInteger(checkpoint.entryIndex)) index = checkpoint.entryIndex;
    if (index < 0) index = 0;
    this._currentEntryIndex = index - 1;
    const result = await this._playNext();
    if (result.success && this._currentVoice && Number(checkpoint.position) > 0) {
      await this.seek(Number(checkpoint.position));
    }
  }

  /** Enable music override (manual selection blocks music automations only). */
  enableOverride() {
    this._musicOverride = true;
    this._notifyChange();
  }

  /** Disable music override. */
  disableOverride() {
    this._musicOverride = false;
    this._notifyChange();
  }

  /** @returns {boolean} */
  isOverrideActive() {
    return this._musicOverride;
  }

  /**
   * Get current playback state.
   * @returns {Object}
   */
  getState() {
    return {
      state: this._state,
      playlistId: this._currentPlaylistId,
      entryIndex: this._currentEntryIndex,
      entryId: this._currentOccurrence?.entryId ?? null,
      assetId: this._currentOccurrence?.assetId ?? null,
      occurrenceId: this._currentOccurrence?.occurrenceId ?? null,
      currentSource: this._currentOccurrence?.source ?? null,
      position: this._position,
      duration: this._duration,
      shuffle: this._shuffle,
      repeat: this._repeat,
      override: this._musicOverride,
      queue: this._queue.map((q) => ({ entryId: q.entryId, occurrenceId: q.occurrenceId })),
      explicitQueue: this._explicitQueue.map((q) => ({
        entryId: q.entryId,
        assetId: q.assetId,
        occurrenceId: q.occurrenceId
      }))
    };
  }

  /** Serialize the transport for the session portrait (no audio handles). */
  getTransportSnapshot() {
    const state = this.getState();
    return {
      playlistId: state.playlistId,
      entryIndex: state.entryIndex,
      entryId: state.entryId,
      assetId: state.assetId,
      occurrenceId: state.occurrenceId,
      state: state.state,
      position: state.position,
      duration: state.duration,
      shuffle: state.shuffle,
      repeat: state.repeat,
      override: state.override,
      explicitQueue: state.explicitQueue,
      updatedAt: Date.now()
    };
  }

  /**
   * Reconcile local playback with the coordinator's transport snapshot.
   * Idempotent: when the occurrence is already current, only play/pause state is reconciled.
   * @param {Object} transport
   * @param {{suspended?: boolean}} [options]
   */
  async applySessionTransport(transport = {}, options = {}) {
    this._applyingSession = true;
    try {
      const safe = transport && typeof transport === "object" ? transport : {};
      const suspended = Boolean(options.suspended);
      const playlistId = typeof safe.playlistId === "string" ? safe.playlistId : null;
      const desiredShuffle = safe.shuffle === true;
      const desiredRepeat = REPEAT_MODES.includes(safe.repeat) ? safe.repeat : "none";
      const desiredState = ["playing", "paused"].includes(safe.state) ? safe.state : "stopped";

      if (Array.isArray(safe.explicitQueue)) {
        this._explicitQueue = safe.explicitQueue
          .filter((item) => item && typeof item.entryId === "string" && typeof item.assetId === "string")
          .map((item) => ({
            entryId: item.entryId,
            assetId: item.assetId,
            occurrenceId: typeof item.occurrenceId === "string" ? item.occurrenceId : randomId(),
            source: "queue"
          }));
      }
      this._musicOverride = Boolean(safe.override);

      if (playlistId && playlistId !== this._currentPlaylistId) {
        const playlist = this.library.getPlaylist?.(playlistId);
        if (!playlist) {
          await this._stopInternal(false);
          return;
        }
        const oldVoice = this._detachCurrent();
        if (oldVoice) await this.audioEngine.stop(oldVoice.instanceId);
        this._currentPlaylistId = playlistId;
        this._savedOrder = [...(playlist.entryOrder ?? [])];
        this._currentEntryIndex = -1;
      }

      const shuffleChanged = this._shuffle !== desiredShuffle;
      this._shuffle = desiredShuffle;
      this._repeat = desiredRepeat;
      if (playlistId && playlistId === this._currentPlaylistId) {
        const preserveEntryId = this._currentOccurrence?.source === "playlist"
          ? this._currentOccurrence.entryId
          : null;
        if (shuffleChanged || preserveEntryId || this._queue.length === 0) {
          this._rebuildQueue({ preserveEntryId });
        }
      }

      const targetIndex = playlistId && safe.entryId
        ? this._queue.findIndex((item) => item.entryId === safe.entryId)
        : -1;

      if (suspended || desiredState === "stopped" || !playlistId || !safe.entryId) {
        await this._stopInternal(false);
        if (playlistId) this._currentEntryIndex = targetIndex;
        return;
      }

      const desiredOccurrenceId = typeof safe.occurrenceId === "string" ? safe.occurrenceId : null;
      const sameOccurrence = Boolean(
        desiredOccurrenceId
        && this._currentOccurrence?.occurrenceId === desiredOccurrenceId
        && this._currentOccurrence?.entryId === safe.entryId
      );

      if (!sameOccurrence) {
        const oldVoice = this._detachCurrent();
        if (oldVoice) await this.audioEngine.stop(oldVoice.instanceId);
        let assetId = typeof safe.assetId === "string" ? safe.assetId : null;
        if (!assetId) {
          const entry = this.library.getPlaylistEntries?.(playlistId)
            ?.find((candidate) => candidate.id === safe.entryId);
          assetId = entry?.assetId ?? null;
        }
        if (!assetId) {
          await this._stopInternal(false);
          return;
        }
        const item = this._makeOccurrence(
          safe.entryId,
          assetId,
          targetIndex >= 0 ? "playlist" : "queue",
          desiredOccurrenceId ?? randomId()
        );
        await this._startOccurrence(item, item.source, {
          index: targetIndex >= 0 ? targetIndex : undefined,
          position: Math.max(0, Number(safe.position) || 0),
          paused: desiredState === "paused"
        });
        return;
      }

      if (desiredState === "playing" && this._state !== "playing" && this._currentVoice) {
        const resumed = await this.audioEngine.play(this._currentVoice.instanceId);
        if (resumed !== false) {
          this._state = "playing";
          this._position = Math.max(0, Number(safe.position) || this._position);
        }
      } else if (desiredState === "paused" && this._state === "playing") {
        await this.pause();
      }
      if (Number.isInteger(targetIndex) && targetIndex >= 0) this._currentEntryIndex = targetIndex;
    } finally {
      this._applyingSession = false;
    }
  }

  async _stopInternal(notify = false) {
    const voice = this._detachCurrent();
    if (voice) await this.audioEngine.stop(voice.instanceId);
    this._state = "stopped";
    this._position = 0;
    if (notify) this._notifyChange();
  }

  /** Backwards-compatible sync entry (legacy state shape). */
  async syncState(state = {}) {
    const playlistId = state.playlistId ?? this._currentPlaylistId;
    let entryId = state.entryId ?? null;
    if (!entryId && playlistId && Number.isInteger(state.entryIndex)) {
      entryId = this.library.getPlaylistEntries?.(playlistId)?.[state.entryIndex]?.id ?? null;
    }
    return this.applySessionTransport({
      ...state,
      playlistId,
      entryId,
      state: state.state ?? (entryId ? "playing" : "stopped")
    });
  }

  /**
   * Broadcast position update to other clients (legacy helper; transport snapshots are preferred).
   * @param {SessionTransport} transport
   */
  broadcastPosition(transport) {
    if (this._currentVoice && this._state === "playing") {
      const time = Number(this._currentVoice.sound.currentTime);
      if (Number.isFinite(time)) this._position = time;
      if (transport) transport.broadcastPortrait(this.getTransportSnapshot());
    }
  }

  /**
   * Stop all music.
   * @returns {Promise<void>}
   */
  async stopAll() {
    await this._stopInternal(false);
    this._currentEntryIndex = -1;
    this._rebuildQueue();
    this._explicitQueue = [];
    this._checkpoint = null;
    this._notifyChange();
  }
}

export default MusicManager;
