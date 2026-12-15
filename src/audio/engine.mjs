/**
 * Soundstage — Audio Engine
 * Creates and manages Sound instances, handles loading, playback, and cleanup.
 */

export class AudioEngine {
  constructor() {
    /** @type {Map<string, Voice>} */
    this._voices = new Map();
    /** @type {number} */
    this._masterGain = 1.0;
    /** @type {AudioContext|null} */
    this._audioContext = null;
    /** @type {GainNode|null} */
    this._masterGainNode = null;
    /** @type {number} */
    this._generation = 0;
  }

  /**
   * Initialize the audio context
   * @returns {Promise<void>}
   */
  async initialize() {
    if (this._audioContext) return;
    
    try {
      this._audioContext = new AudioContext();
      this._masterGainNode = this._audioContext.createGain();
      this._masterGainNode.gain.value = this._masterGain;
      this._masterGainNode.connect(this._audioContext.destination);
      console.log("Soundstage | AudioEngine initialized");
    } catch (error) {
      console.error("Soundstage | Failed to initialize AudioEngine:", error);
    }
  }

  /**
   * Ensure audio context is unlocked (requires user gesture)
   * @returns {Promise<boolean>}
   */
  async ensureUnlocked() {
    if (!this._audioContext) await this.initialize();
    
    if (this._audioContext.state === "suspended") {
      try {
        await this._audioContext.resume();
      } catch (error) {
        console.warn("Soundstage | Could not resume audio context:", error);
        return false;
      }
    }
    
    return this._audioContext.state === "running";
  }

  /**
   * Create a new voice for playback
   * @param {Object} options
   * @param {string} options.assetId
   * @param {string} options.locator
   * @param {string} options.origin
   * @param {boolean} [options.loop=false]
   * @param {number} [options.volume=1]
   * @param {number} [options.offset=0]
   * @param {boolean} [options.isPreview=false]
   * @returns {Promise<Voice>}
   */
  async createVoice(options) {
    await this.ensureUnlocked();
    
    const instanceId = `voice_${++this._generation}_${Date.now()}`;
    
    try {
      const sound = await AudioHelper.create({
        src: options.locator,
        loop: options.loop || false,
        volume: options.volume,
        autoplay: false,
        singleton: false
      });

      if (options.offset > 0) {
        sound.currentTime = options.offset;
      }

      const voice = {
        instanceId,
        assetId: options.assetId,
        origin: options.origin,
        sound,
        isPreview: options.isPreview || false,
        state: "created",
        generation: this._generation,
        createdAt: Date.now()
      };

      this._voices.set(instanceId, voice);
      return voice;
    } catch (error) {
      console.error("Soundstage | Failed to create voice:", error);
      throw error;
    }
  }

  /**
   * Start playback of a voice
   * @param {string} instanceId
   * @returns {Promise<boolean>}
   */
  async play(instanceId) {
    const voice = this._voices.get(instanceId);
    if (!voice) return false;

    try {
      await voice.sound.play();
      voice.state = "playing";
      return true;
    } catch (error) {
      voice.state = "error";
      voice.error = error.message;
      return false;
    }
  }

  /**
   * Pause a voice
   * @param {string} instanceId
   * @returns {Promise<void>}
   */
  async pause(instanceId) {
    const voice = this._voices.get(instanceId);
    if (!voice) return;

    await voice.sound.pause();
    voice.state = "paused";
  }

  /**
   * Stop a voice
   * @param {string} instanceId
   * @param {number} [fadeMs=0]
   * @returns {Promise<void>}
   */
  async stop(instanceId, fadeMs = 0) {
    const voice = this._voices.get(instanceId);
    if (!voice) return;

    try {
      if (fadeMs > 0) {
        await voice.sound.fade(0, { duration: fadeMs });
      }
      await voice.sound.stop();
    } catch (error) {
      console.warn("Soundstage | Error stopping voice:", error);
    } finally {
      voice.state = "stopped";
      this._cleanupVoice(instanceId);
    }
  }

  /**
   * Set volume of a voice
   * @param {string} instanceId
   * @param {number} volume
   * @returns {void}
   */
  setVolume(instanceId, volume) {
    const voice = this._voices.get(instanceId);
    if (!voice) return;

    voice.sound.volume = volume;
  }

  /**
   * Set master gain
   * @param {number} gain
   * @returns {void}
   */
  setMasterGain(gain) {
    this._masterGain = Math.max(0, Math.min(1, gain));
    if (this._masterGainNode) {
      this._masterGainNode.gain.value = this._masterGain;
    }
    // Master gain is applied globally via GainNode, no need to update individual voices
  }

  /**
   * Get voice state
   * @param {string} instanceId
   * @returns {Voice|null}
   */
  getVoice(instanceId) {
    return this._voices.get(instanceId) || null;
  }

  /**
   * Get all active voices
   * @returns {Voice[]}
   */
  getActiveVoices() {
    return Array.from(this._voices.values()).filter(v => v.state === "playing");
  }

  /**
   * Stop all voices of a specific origin
   * @param {string} origin
   * @returns {Promise<void>}
   */
  async stopAllByOrigin(origin) {
    const toStop = Array.from(this._voices.entries())
      .filter(([, v]) => v.origin === origin)
      .map(([id]) => id);

    await Promise.all(toStop.map(id => this.stop(id)));
  }

  /**
   * Invalidate generation (used for Stop All)
   * @returns {void}
   */
  invalidateGeneration() {
    this._generation++;
  }

  /**
   * Clean up a voice
   * @param {string} instanceId
   * @private
   */
  _cleanupVoice(instanceId) {
    const voice = this._voices.get(instanceId);
    if (!voice) return;

    try {
      voice.sound?.destroy?.();
    } catch (e) {}
    
    this._voices.delete(instanceId);
  }

  /**
   * Shutdown engine
   * @returns {Promise<void>}
   */
  async shutdown() {
    const stopPromises = Array.from(this._voices.keys()).map(id => this.stop(id));
    await Promise.all(stopPromises);
    
    if (this._audioContext) {
      await this._audioContext.close();
      this._audioContext = null;
      this._masterGainNode = null;
    }

    console.log("Soundstage | AudioEngine shutdown");
  }
}

export default AudioEngine;
