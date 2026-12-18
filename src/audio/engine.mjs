/**
 * Soundstage — Audio Engine (Foundry VTT v14)
 *
 * v14 API notes (foundry.mjs 14.371):
 * - Sound instances come from `game.audio.create({src, singleton:false})` (instance method, synchronous).
 * - `Sound#load()` must resolve before `play()`; play() only acts from LOADED/PAUSED/STOPPING/STOPPED.
 * - `Sound#volume` setter is ignored before a gainNode exists, so the initial volume goes in play({volume}).
 * - `Sound#play(options)` accepts {loop, volume, offset, fade, onended}.
 * - `Sound` has no seek(), no `set currentTime` and no destroy(); seek = stop + play({offset}).
 * - `Sound#currentTime` is undefined unless playing (read it before pause/stop).
 * - `game.audio.unlock` is a Promise; `game.audio.locked` is the flag.
 * - Sound emits "end"/"stop" through EventEmitterMixin (valid names in Sound.emittedEvents).
 */

const clamp01 = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.max(0, Math.min(1, number));
};

export class AudioEngine {
  constructor() {
    /** @type {Map<string, Object>} */
    this._voices = new Map();
    this._masterGain = 1.0;
    this._generation = 0;
    this._voiceSeq = 0;
    this._gainResolver = null;
  }

  /** @returns {number} */
  get generation() {
    return this._generation;
  }

  async initialize() {
    // Foundry owns the audio contexts; no separate AudioContext is created.
  }

  /** Wait briefly for the unlock gesture without blocking indefinitely. */
  async ensureUnlocked() {
    if (!game.audio) return false;
    if (game.audio.locked) {
      try {
        await Promise.race([
          game.audio.unlock,
          new Promise((resolve) => setTimeout(resolve, 0))
        ]);
      } catch (error) {
        console.warn("Soundstage | Audio unlock wait failed:", error);
      }
    }
    return !game.audio.locked;
  }

  /** Install the function that composes local/collective gains for each voice. */
  setGainResolver(resolver) {
    this._gainResolver = typeof resolver === "function" ? resolver : null;
    this.refreshGains();
  }

  /** Create an independent voice (one Sound instance per voice, singleton disabled). */
  async createVoice(options = {}) {
    if (!options.locator) throw new Error("AudioEngine.createVoice: locator is required");
    if (!game.audio?.create) throw new Error("AudioEngine.createVoice: game.audio unavailable");

    const instanceId = `voice_${++this._voiceSeq}`;
    const sound = game.audio.create({ src: options.locator, singleton: false });

    const voice = {
      instanceId,
      assetId: options.assetId ?? null,
      origin: options.origin ?? "collective",
      channel: options.channel ?? "sfx",
      sound,
      isPreview: options.isPreview === true,
      loop: options.loop === true,
      baseGain: clamp01(options.gain ?? options.volume ?? 1),
      state: "created",
      generation: this._generation,
      createdAt: Date.now(),
      occurrenceId: null,
      error: null,
      _endCallbacks: [],
      _endListener: null,
      _loaded: false
    };

    this._voices.set(instanceId, voice);
    return voice;
  }

  /** Register a callback fired once when the voice ends naturally. */
  onEnded(instanceId, callback) {
    const voice = this._voices.get(instanceId);
    if (voice && typeof callback === "function") voice._endCallbacks.push(callback);
  }

  /** Load a voice without starting it (allows callers to cancel pending starts). */
  async loadVoice(instanceId) {
    const voice = this._voices.get(instanceId);
    if (!voice) return false;
    if (voice.generation !== this._generation) {
      this._cleanupVoice(instanceId);
      return false;
    }
    if (voice._loaded) return true;
    try {
      await voice.sound.load();
      if (voice.sound.failed || voice.sound.loaded === false) throw new Error("Audio load failed");
      voice._loaded = true;
      if (voice.generation !== this._generation) {
        this._cleanupVoice(instanceId);
        return false;
      }
      return true;
    } catch (error) {
      voice.state = "error";
      voice.error = error.message;
      console.warn("Soundstage | Failed to load voice:", error);
      return false;
    }
  }

  /** Load and start a voice. options: {offset=0, fadeMs=0}. */
  async play(instanceId, options = {}) {
    const voice = this._voices.get(instanceId);
    if (!voice) return false;

    if (voice.generation !== this._generation) {
      this._cleanupVoice(instanceId);
      return false;
    }

    try {
      if (!voice._loaded) {
        const loaded = await this.loadVoice(instanceId);
        if (!loaded) { this._cleanupVoice(instanceId); return false; }
      }
      if (!this._voices.has(instanceId)) return false;

      if (!voice._endListener) {
        voice._endListener = () => this._handleEnd(instanceId);
        voice.sound.addEventListener("end", voice._endListener);
      }
      voice.sound.loop = voice.loop;

      const playOptions = { volume: this.computeVolume(voice) };
      if (Number.isFinite(options.offset) && options.offset > 0) playOptions.offset = options.offset;
      if (Number.isFinite(options.fadeMs) && options.fadeMs > 0) playOptions.fade = options.fadeMs;

      await voice.sound.play(playOptions);
      if (voice.sound.failed || voice.sound.playing === false) throw new Error("Playback failed");
      voice.state = "playing";
      return true;
    } catch (error) {
      voice.state = "error";
      voice.error = error.message;
      this._cleanupVoice(instanceId);
      console.warn("Soundstage | Failed to play voice:", error);
      return false;
    }
  }

  /** Pause a voice (keeps its timeline in Foundry's Sound). */
  async pause(instanceId) {
    const voice = this._voices.get(instanceId);
    if (!voice) return;
    try {
      voice.sound.pause();
      voice.state = "paused";
    } catch (error) {
      console.warn("Soundstage | Failed to pause voice:", error);
    }
  }

  /** Stop a voice using Sound#stop({fade}). */
  async stop(instanceId, fadeMs = 0) {
    const voice = this._voices.get(instanceId);
    if (!voice) return;

    try {
      const stopOptions = {};
      if (Number.isFinite(fadeMs) && fadeMs > 0) stopOptions.fade = fadeMs;
      await voice.sound.stop(stopOptions);
    } catch (error) {
      console.warn("Soundstage | Error stopping voice:", error);
    } finally {
      voice.state = "stopped";
      this._cleanupVoice(instanceId);
    }
  }

  /**
   * Restart the voice at a position (seconds). Sound has no seek API in v14, so this stops the
   * instance and plays it again with an explicit offset. Accuracy is a runtime question (F2/Q-11).
   */
  async seek(instanceId, position) {
    const voice = this._voices.get(instanceId);
    if (!voice) return false;

    const offset = Math.max(0, Number(position) || 0);
    try {
      const src = voice.sound.src;
      await voice.sound.stop();
      voice.sound = game.audio.create({ src, singleton: false });
      voice._loaded = false;
      voice._endListener = null;
      return await this.play(instanceId, { offset });
    } catch (error) {
      voice.state = "error";
      voice.error = error.message;
      console.warn("Soundstage | Failed to seek voice:", error);
      return false;
    }
  }

  /** Set the item/base gain of a voice; channel gains are composed by the gain resolver. */
  async setBaseGain(instanceId, gain, options = {}) {
    const voice = this._voices.get(instanceId);
    if (!voice) return;

    voice.baseGain = clamp01(gain);
    const target = this.computeVolume(voice);
    const fadeMs = Number(options.fadeMs) || 0;

    if (fadeMs > 0 && voice.sound?.fade) {
      try {
        await voice.sound.fade(target, { duration: fadeMs });
        return;
      } catch (error) {
        console.warn("Soundstage | Fade failed, applying gain directly:", error);
      }
    }
    this._applyGain(voice);
  }

  /** Backwards-compatible alias. */
  setVolume(instanceId, volume) {
    return this.setBaseGain(instanceId, volume);
  }

  /** Set the module master gain (world setting audioMasterGain). */
  setMasterGain(gain) {
    this._masterGain = clamp01(gain);
    this.refreshGains();
  }

  /** Re-apply effective gains to every live voice. */
  refreshGains() {
    for (const voice of this._voices.values()) this._applyGain(voice);
  }

  /** Effective volume = baseGain * resolver(voice) * module master gain. */
  computeVolume(voice) {
    if (voice.isPreview) {
      // GM preview is private and outside the collective/local mix chain.
      return clamp01(voice.baseGain * this._masterGain);
    }
    const resolverGain = this._gainResolver ? this._gainResolver(voice) : 1;
    return clamp01(voice.baseGain * clamp01(resolverGain) * this._masterGain);
  }

  _applyGain(voice) {
    if (!voice.sound) return;
    try {
      voice.sound.volume = this.computeVolume(voice);
    } catch (error) {
      console.warn("Soundstage | Could not apply gain:", error);
    }
  }

  _handleEnd(instanceId) {
    const voice = this._voices.get(instanceId);
    if (!voice) return;
    voice.state = "ended";
    const callbacks = [...voice._endCallbacks];
    this._cleanupVoice(instanceId);
    for (const callback of callbacks) {
      try {
        callback(voice);
      } catch (error) {
        console.error("Soundstage | Voice end callback error:", error);
      }
    }
  }

  getVoice(instanceId) {
    return this._voices.get(instanceId) || null;
  }

  getActiveVoices() {
    return Array.from(this._voices.values()).filter(v => v.state === "playing" || v.state === "paused");
  }

  async stopAllByOrigin(origin) {
    const toStop = Array.from(this._voices.entries())
      .filter(([, voice]) => voice.origin === origin)
      .map(([id]) => id);
    await Promise.all(toStop.map(id => this.stop(id)));
  }

  /** Invalidate the current generation so pending voices are discarded (Stop All / Native). */
  invalidateGeneration() {
    this._generation++;
  }

  _cleanupVoice(instanceId) {
    const voice = this._voices.get(instanceId);
    if (!voice) return;
    if (voice._endListener) {
      try {
        voice.sound?.removeEventListener?.("end", voice._endListener);
      } catch (error) {
        // ignore
      }
      voice._endListener = null;
    }
    this._voices.delete(instanceId);
  }

  async shutdown() {
    const stopPromises = Array.from(this._voices.keys()).map(id => this.stop(id));
    await Promise.all(stopPromises);
    console.log("Soundstage | AudioEngine shutdown");
  }
}

export default AudioEngine;
