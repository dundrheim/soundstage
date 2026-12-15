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

    // Check permission for collective playback
    const canPlay = this.permissionManager.can(
      game.user.id,
      "play",
      "sfx",
      buttonId
    );

    const origin = options.isPreview ? "preview" : (canPlay ? "collective" : "local");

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

      // If collective, broadcast impulse (impulses are ephemeral; state is not persisted)
      if (origin === "collective" && this.soundstage?.sessionTransport) {
        this.soundstage.sessionTransport.broadcastImpulse({
          type: "sfx",
          buttonId,
          assetId: asset.id,
          locator: asset.locator,
          generation: voice.generation,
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
  async handleImpulse(impulse) {
    if (!impulse || impulse.generation !== this.audioEngine.generation) {
      // Obsolete generation, discard (K03: Stop All / Native invalidated it)
      return;
    }
    if (impulse.senderId && impulse.senderId === game.user?.id) {
      // The originating client already played this SFX locally.
      return;
    }

    try {
      const voice = await this.audioEngine.createVoice({
        assetId: impulse.assetId,
        locator: impulse.locator,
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
