/**
 * Soundstage - Player Mixer
 * Composes four local gains with collective gains for personal mix.
 */

export class PlayerMixer {
  /**
   * @param {AudioEngine} audioEngine
   */
  constructor(audioEngine) {
    this.audioEngine = audioEngine;
    
    /** @type {PersonalMix} */
    this._localMix = {
      master: 1.0,
      sfx: 1.0,
      ambience: 1.0,
      music: 1.0,
      muted: false
    };

    // Load saved preferences
    this._loadPreferences();
  }

  /**
   * Load saved personal mix from ClientSettings
   * @private
   */
  _loadPreferences() {
    const saved = game.settings.get("soundstage", "personalMix");
    if (saved) {
      this._localMix = { ...this._localMix, ...saved };
    }
  }

  /**
   * Save personal mix to ClientSettings
   * @returns {Promise<void>}
   */
  async savePreferences() {
    await game.settings.set("soundstage", "personalMix", this._localMix);
  }

  /**
   * Get current local mix
   * @returns {PersonalMix}
   */
  getLocalMix() {
    return { ...this._localMix };
  }

  /**
   * Set a channel gain locally
   * @param {string} channel
   * @param {number} gain
   * @returns {void}
   */
  setChannelGain(channel, gain) {
    if (channel in this._localMix && channel !== "muted") {
      this._localMix[channel] = Math.max(0, Math.min(1, gain));
      this._applyToVoices();
    }
  }

  /**
   * Set mute state
   * @param {boolean} muted
   * @returns {void}
   */
  setMuted(muted) {
    this._localMix.muted = muted;
    this._applyToVoices();
  }

  /**
   * Calculate effective gain for a channel
   * @param {string} channel
   * @param {number} collectiveGain
   * @returns {number}
   */
  getEffectiveGain(channel, collectiveGain) {
    if (this._localMix.muted) return 0;
    return collectiveGain * this._localMix.master * this._localMix[channel];
  }

  /**
   * Apply local mix to all active voices
   * @private
   */
  _applyToVoices() {
    
    const voices = this.audioEngine.getActiveVoices();
    for (const voice of voices) {
      // Determine channel from voice origin or asset type
      // For now, we apply based on the voice's origin
      // In a full implementation, we'd track channel per voice
      const channel = this._getChannelForVoice(voice);
      if (channel) {
        const collectiveGain = 1.0; // Would come from GM mixer
        const effectiveGain = this.getEffectiveGain(channel, collectiveGain);
        this.audioEngine.setVolume(voice.instanceId, effectiveGain);
      }
    }
  }

  /**
   * Determine channel for a voice
   * @param {Object} voice
   * @returns {string|null}
   * @private
   */
  _getChannelForVoice(voice) {
    // This is a simplified version - in reality we'd track channel per voice
    if (voice.origin === "preview") return null; // Preview not affected by local mix
    // For now, assume all collective voices are music
    // A full implementation would track this per voice
    return "music";
  }

  /**
   * Reset to defaults
   * @returns {Promise<void>}
   */
  async reset() {
    this._localMix = {
      master: 1.0,
      sfx: 1.0,
      ambience: 1.0,
      music: 1.0,
      muted: false
    };
    await this.savePreferences();
  }
}

export default PlayerMixer;
