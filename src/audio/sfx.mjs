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
        loop: false,
        volume: 1.0,
        isPreview: options.isPreview === true
      });

      await this.audioEngine.play(voice.instanceId);

      // Track for management
      this._activeVoices.set(voice.instanceId, {
        buttonId,
        generation: voice.generation,
        origin
      });

      // Auto-cleanup on end
      voice.sound?.on?.("ended", () => {
        this._activeVoices.delete(voice.instanceId);
      });

      // If collective, broadcast impulse
      if (origin === "collective" && this.soundstage?.sessionTransport) {
        this.soundstage.sessionTransport.broadcastImpulse({
          type: "sfx",
          buttonId,
          assetId: asset.id,
          locator: asset.locator,
          generation: voice.generation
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
    if (impulse.generation !== this.audioEngine._generation) {
      // Obsolete generation, discard
      return;
    }

    try {
      const voice = await this.audioEngine.createVoice({
        assetId: impulse.assetId,
        locator: impulse.locator,
        origin: "collective",
        loop: false,
        volume: 1.0
      });

      await this.audioEngine.play(voice.instanceId);

      voice.sound?.on?.("ended", () => {
        this._activeVoices.delete(voice.instanceId);
      });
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
  }

  /**
   * Stop all SFX
   * @returns {Promise<void>}
   */
  async stopAll() {
    const toStop = Array.from(this._activeVoices.keys());
    await Promise.all(toStop.map(id => this.audioEngine.stop(id)));
    this._activeVoices.clear();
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
