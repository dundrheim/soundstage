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

    try {
      const voice = await this.audioEngine.createVoice({
        assetId: asset.id,
        locator: asset.locator,
        origin,
        channel: "sfx",
        loop: false,
        volume: 1.0,
        isPreview: options.isPreview === true
      });

      // Track for management and auto-cleanup on natural end.
      this._activeVoices.set(voice.instanceId, {
        buttonId,
        generation: voice.generation,
        origin
      });
      this.audioEngine.onEnded(voice.instanceId, () => {
        this._activeVoices.delete(voice.instanceId);
        this._notifyChange();
      });

      await this.audioEngine.play(voice.instanceId);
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
        volume: 1.0
      });

      this._activeVoices.set(voice.instanceId, {
        buttonId: impulse.buttonId ?? null,
        generation: voice.generation,
        origin: "collective"
      });
      this.audioEngine.onEnded(voice.instanceId, () => {
        this._activeVoices.delete(voice.instanceId);
        this._notifyChange();
      });

      await this.audioEngine.play(voice.instanceId);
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
