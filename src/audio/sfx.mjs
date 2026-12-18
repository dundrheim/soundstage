/**
 * Soundstage — SFX Manager
 * Handles soundboard button triggering with unique instances per click.
 */

export class SFXManager {
  /**
   * @param {AudioEngine} audioEngine
   * @param {Library} library
   * @param {PermissionManager} permissionManager
   * @param {Object} [soundstage=null] - Reference to main Soundstage instance
   */
  constructor(audioEngine, library, permissionManager, soundstage = null) {
    this.audioEngine = audioEngine;
    this.library = library;
    this.permissionManager = permissionManager;
    this.soundstage = soundstage;
    this._activeVoices = new Map(); // instanceId -> { buttonId, generation }
    /** Optional listener invoked when active SFX state changes (UI refresh). */
    this.onChange = null;
  }

  _notifyChange() {
    try {
      this.onChange?.();
    } catch (error) {
      console.warn("Soundstage | SFX onChange listener failed:", error);
    }
  }

  /**
   * Trigger an SFX button
   * @param {string} buttonId
   * @param {Object} [options={}]
   * @returns {Promise<{success: boolean, instanceId?: string, error?: string}>}
   */
  async triggerButton(buttonId, options = {}) {
    const button = this.library.getButton(buttonId);
    if (!button) {
      return { success: false, error: "Button not found" };
    }

    const asset = this.library.getAsset(button.assetId);
    if (!asset) {
      return { success: false, error: "Asset not found" };
    }

    // Preview is GM-only (R-09) and stays out of the collective state.
    if (options.isPreview && !game.user?.isGM) {
      return { success: false, error: "Permission denied" };
    }

    // Permission is evaluated for the acting user; a denied collective trigger is rejected (it
    // must not silently degrade into a local-only playback — R-26 / AC-15).
    const canPlay = options.isPreview || this.permissionManager.can(
      game.user.id,
      "play",
      "sfx",
      buttonId
    );
    if (!canPlay) {
      return { success: false, error: "Permission denied" };
    }

    const origin = options.isPreview ? "preview" : "collective";
    if (origin === "preview") await this._stopPreviewVoices();

    try {
      const voice = await this.audioEngine.createVoice({
        assetId: asset.id,
        locator: asset.locator,
        origin,
        channel: "sfx",
        loop: false,
        volume: button.gain ?? 1,
        isPreview: options.isPreview === true
      });

      // Track for management and auto-cleanup on natural end.
      this._activeVoices.set(voice.instanceId, {
        buttonId,
        assetId: asset.id,
        generation: voice.generation,
        origin,
        isPreview: options.isPreview === true
      });
      this.audioEngine.onEnded(voice.instanceId, () => {
        this._activeVoices.delete(voice.instanceId);
        this._notifyChange();
      });

      if (!await this.audioEngine.play(voice.instanceId)) {
        this._activeVoices.delete(voice.instanceId);
        this._notifyChange();
        return { success: false, error: "Playback failed" };
      }
      this._notifyChange();

      // If collective, broadcast impulse (impulses are ephemeral; state is not persisted).
      // `stopEpoch` ties the impulse to the session stop generation so receivers discard impulses
      // issued before a Stop All. The server appends the attested sender id on delivery.
      if (origin === "collective" && this.soundstage?.sessionTransport) {
        const session = this.soundstage?.sessionCoordinator?.getSessionState?.();
        this.soundstage.sessionTransport.broadcastImpulse({
          type: "sfx",
          buttonId,
          assetId: asset.id,
          locator: asset.locator,
          generation: voice.generation,
          stopEpoch: Number(session?.stopEpoch) || 0,
          senderId: game.user?.id ?? null
        });
      }

      return { success: true, instanceId: voice.instanceId };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Stop preview voices (GM audition; R-09 keeps at most one preview voice).
   * @private
   */
  async _stopPreviewVoices() {
    const ids = Array.from(this._activeVoices.entries())
      .filter(([, data]) => data.origin === "preview" || data.isPreview === true)
      .map(([id]) => id);
    if (!ids.length) return 0;
    await Promise.all(ids.map((id) => this.audioEngine.stop(id)));
    ids.forEach((id) => this._activeVoices.delete(id));
    this._notifyChange();
    return ids.length;
  }

  /** Stop local collective voices of a button without broadcasting. @private */
  async _stopLocalButton(buttonId) {
    const ids = Array.from(this._activeVoices.entries())
      .filter(([, data]) => data.buttonId === buttonId && data.origin !== "preview" && !data.isPreview)
      .map(([id]) => id);
    if (!ids.length) return 0;
    await Promise.all(ids.map((id) => this.audioEngine.stop(id)));
    ids.forEach((id) => this._activeVoices.delete(id));
    this._notifyChange();
    return ids.length;
  }

  /** Stop all preview voices. */
  async stopPreview() {
    return this._stopPreviewVoices();
  }

  /**
   * GM-only preview of a soundboard button (R-09). No collective state or impulse is touched.
   * @param {string} buttonId
   */
  async previewButton(buttonId) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const button = this.library.getButton?.(buttonId);
    if (!button) return { success: false, error: "Button not found" };
    await this._stopPreviewVoices();
    return this.triggerButton(buttonId, { isPreview: true });
  }

  /**
   * GM-only preview of a library asset (even before it becomes a button).
   * @param {string} assetId
   */
  async previewAsset(assetId) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const asset = this.library.getAsset?.(assetId);
    if (!asset) return { success: false, error: "Asset not found" };
    await this._stopPreviewVoices();
    try {
      const voice = await this.audioEngine.createVoice({
        assetId: asset.id,
        locator: asset.locator,
        origin: "preview",
        channel: "sfx",
        loop: false,
        volume: 1.0,
        isPreview: true
      });
      this._activeVoices.set(voice.instanceId, {
        buttonId: null,
        assetId: asset.id,
        generation: voice.generation,
        origin: "preview",
        isPreview: true
      });
      this.audioEngine.onEnded(voice.instanceId, () => {
        this._activeVoices.delete(voice.instanceId);
        this._notifyChange();
      });
      if (!await this.audioEngine.play(voice.instanceId)) {
        this._activeVoices.delete(voice.instanceId);
        this._notifyChange();
        return { success: false, error: "Playback failed" };
      }
      this._notifyChange();
      return { success: true, instanceId: voice.instanceId };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Stop all collective instances of a button locally and broadcast the stop to other clients.
   * @param {string} buttonId
   * @param {{broadcast?: boolean}} [options]
   */
  async stopButton(buttonId, options = {}) {
    if (!buttonId) return { success: false, error: "Button not found" };
    const allowed = this.permissionManager?.can?.(game.user?.id, "play", "sfx", buttonId) ?? false;
    if (!allowed) return { success: false, error: "Permission denied" };
    const stopped = await this._stopLocalButton(buttonId);
    if (options.broadcast !== false && this.soundstage?.sessionTransport) {
      const session = this.soundstage?.sessionCoordinator?.getSessionState?.();
      this.soundstage.sessionTransport.broadcastImpulse({
        type: "sfxStop",
        buttonId,
        stopEpoch: Number(session?.stopEpoch) || 0,
        senderId: game.user?.id ?? null
      });
    }
    return { success: true, stopped };
  }

  /**
   * Handle incoming collective SFX impulse
   * @param {Object} impulse
   * @returns {Promise<void>}
   */
  async handleImpulse(impulse, attestedSenderId = null) {
    if (!impulse) return;

    const senderId = attestedSenderId ?? impulse.senderId ?? null;
    const session = this.soundstage?.sessionCoordinator?.getSessionState?.() ?? null;

    if (session && impulse.stopEpoch !== undefined) {
      // Session-level stop generation (survives client restarts and is synced via portrait).
      if (Number(impulse.stopEpoch) !== (Number(session.stopEpoch) || 0)) return;
    } else if (impulse.generation !== undefined && impulse.generation !== this.audioEngine.generation) {
      // Fallback for callers without session state: obsolete local generation (K03).
      return;
    }

    if (senderId && senderId === game.user?.id) {
      // The originating client already played this SFX locally.
      return;
    }

    // Defense in depth: the attested sender must be allowed to play this button.
    if (senderId && this.permissionManager?.can && !this.permissionManager.can(senderId, "play", "sfx", impulse.buttonId ?? impulse.assetId ?? null)) {
      return;
    }

    if (impulse.type === "sfxStop") {
      await this._stopLocalButton(impulse.buttonId ?? null);
      return;
    }

    // Resolve the asset from the local catalog when a button id is present (do not trust a
    // locator supplied by the sender). Fall back to explicit asset/locator for direct callers.
    let asset = null;
    if (impulse.buttonId) {
      const button = this.library.getButton?.(impulse.buttonId);
      if (button?.assetId) asset = this.library.getAsset?.(button.assetId) ?? null;
    }
    if (!asset && impulse.assetId) asset = this.library.getAsset?.(impulse.assetId) ?? null;
    const assetId = asset?.id ?? impulse.assetId ?? null;
    const locator = asset?.locator ?? impulse.locator ?? null;
    if (!locator) return;

    try {
      const voice = await this.audioEngine.createVoice({
        assetId,
        locator,
        origin: "collective",
        channel: "sfx",
        loop: false,
        volume: this.library.getButton?.(impulse.buttonId)?.gain ?? 1
      });

      this._activeVoices.set(voice.instanceId, {
        buttonId: impulse.buttonId ?? null,
        assetId,
        generation: voice.generation,
        origin: "collective"
      });
      this.audioEngine.onEnded(voice.instanceId, () => {
        this._activeVoices.delete(voice.instanceId);
        this._notifyChange();
      });

      if (!await this.audioEngine.play(voice.instanceId)) {
        this._activeVoices.delete(voice.instanceId);
        this._notifyChange();
        return { success: false, error: "Playback failed" };
      }
      this._notifyChange();
    } catch (error) {
      console.error("Soundstage | Failed to play collective SFX:", error);
    }
  }

  /**
   * Stop a specific SFX instance
   * @param {string} instanceId
   * @returns {Promise<void>}
   */
  async stopInstance(instanceId) {
    await this.audioEngine.stop(instanceId);
    this._activeVoices.delete(instanceId);
    this._notifyChange();
  }

  /**
   * Stop all SFX
   * @returns {Promise<void>}
   */
  async stopAll() {
    const toStop = Array.from(this._activeVoices.keys());
    await Promise.all(toStop.map(id => this.audioEngine.stop(id)));
    this._activeVoices.clear();
    this._notifyChange();
  }

  /**
   * Get active SFX voices
   * @returns {Array<{instanceId: string, buttonId: string, origin: string}>}
   */
  getActiveVoices() {
    return Array.from(this._activeVoices.entries()).map(([instanceId, data]) => (
      { instanceId, ...data }
    ));
  }
}

export default SFXManager;
