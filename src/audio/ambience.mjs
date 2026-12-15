/**
 * Soundstage — Ambience Manager
 * Manages ambient layers with continuous loops, per-layer volume, fade in/out,
 * mixed transitions that preserve shared layers (R-13/R-14), GM-only preview (R-09),
 * and reconciliation of the session desired state on every client.
 *
 * Operational state comes from `SessionCoordinator` layerState:
 *   { activeMixId, transitionMs, [layerId]: { active, gain, fadeIn, fadeOut, fadeMs } }
 * Saved Ambient Mixes in the catalog are never modified by operational changes (R-31).
 */

const RESERVED_STATE_KEYS = new Set(["activeMixId", "transitionMs", "transitionSeq"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const clamp01 = (value, fallback = 1) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(1, number));
};

const nonNegative = (value, fallback = 0) => {
  if (value === undefined || value === null || value === "") return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, number);
};

const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export class AmbienceManager {
  /**
   * @param {AudioEngine} audioEngine
   * @param {Library} library
   */
  constructor(audioEngine, library) {
    this.audioEngine = audioEngine;
    this.library = library;
    /** @type {Map<string, Object>} layerId -> active voice entry */
    this._active = new Map();
    /** @type {Map<string, Object>} layerId -> normalized desired state */
    this._desired = new Map();
    this._layerTokens = new Map();
    this._tokenSeq = 0;
    this._transitionMs = 0;
    this._dirty = false;
    this._runPromise = null;
    this._pendingStops = new Set();
    this._gainFades = new Set();
    this._preview = null;
    this._errors = new Map();
    /** Optional UI refresh listener. */
    this.onChange = null;
  }

  _notify() {
    try {
      this.onChange?.();
    } catch (error) {
      console.warn("Soundstage | Ambience onChange listener failed:", error);
    }
  }

  _nextToken(layerId) {
    const token = ++this._tokenSeq;
    this._layerTokens.set(layerId, token);
    return token;
  }

  _isTokenCurrent(layerId, token) {
    return this._layerTokens.get(layerId) === token;
  }

  _recordError(layerId, message) {
    this._errors.set(layerId, String(message || "Ambience error"));
    this._notify();
  }

  _normalizeDesired(input, options = {}) {
    const map = new Map();
    if (!isPlainObject(input)) return map;
    const fallbackTransition = nonNegative(options.transitionMs, 0);
    for (const [layerId, entry] of Object.entries(input)) {
      if (!layerId || RESERVED_STATE_KEYS.has(layerId) || FORBIDDEN_KEYS.has(layerId)) continue;
      if (!isPlainObject(entry)) continue;
      const fadeIn = nonNegative(entry.fadeIn, nonNegative(entry.fadeMs, fallbackTransition));
      const fadeOut = nonNegative(entry.fadeOut, nonNegative(entry.fadeMs, fallbackTransition));
      const gainFadeMs = nonNegative(
        entry.fadeMs,
        nonNegative(options.gainFadeMs, fallbackTransition)
      );
      map.set(layerId, {
        layerId,
        active: entry.active === true,
        gain: clamp01(entry.gain, 1),
        fadeIn,
        fadeOut,
        gainFadeMs
      });
    }
    return map;
  }

  /** Convert current desired map back to the plain layerState shape (legacy helpers). */
  _desiredToState() {
    const state = {};
    for (const [layerId, entry] of this._desired) {
      state[layerId] = {
        layerId,
        active: entry.active,
        gain: entry.gain,
        fadeIn: entry.fadeIn,
        fadeOut: entry.fadeOut,
        fadeMs: entry.gainFadeMs
      };
    }
    return state;
  }

  /**
   * Reconcile the local audio graph with the session desired layer state.
   * Idempotent: shared active layers keep their voice and only adjust gain (never restart).
   * @param {Object} layerState
   * @param {{transitionMs?: number, gainFadeMs?: number}} [options]
   * @returns {Promise<void>}
   */
  applyDesiredState(layerState = {}, options = {}) {
    const normalized = this._normalizeDesired(layerState, options);
    const previous = this._desired;

    const allIds = new Set([
      ...previous.keys(),
      ...normalized.keys(),
      ...this._active.keys()
    ]);
    for (const layerId of allIds) {
      const wasActive = previous.get(layerId)?.active === true;
      const isActive = normalized.get(layerId)?.active === true;
      if (!isActive || !wasActive) this._nextToken(layerId);
    }

    this._desired = normalized;
    this._transitionMs = nonNegative(options.transitionMs, 0);
    this._dirty = true;
    return this._startDrain();
  }

  _startDrain() {
    if (!this._runPromise) {
      this._runPromise = (async () => {
        try {
          while (this._dirty) {
            this._dirty = false;
            await this._reconcileOnce();
          }
        } finally {
          this._runPromise = null;
          if (this._dirty) this._startDrain();
        }
      })();
    }
    return this._runPromise;
  }

  async _reconcileOnce() {
    const ids = new Set([...this._desired.keys(), ...this._active.keys()]);
    const tasks = [];
    for (const layerId of ids) {
      const want = this._desired.get(layerId);
      if (want?.active) {
        tasks.push(this._ensureActive(layerId).catch((error) => this._recordError(layerId, error?.message ?? error)));
      } else {
        tasks.push(this._ensureInactive(layerId, want).catch((error) => {
          console.warn("Soundstage | Ambience stop failed:", error);
        }));
      }
    }
    await Promise.all(tasks);
  }

  _safeStop(instanceId, fadeMs = 0) {
    const promise = (async () => {
      try {
        await this.audioEngine.stop(instanceId, nonNegative(fadeMs, 0));
      } catch (error) {
        console.warn("Soundstage | Ambience stop failed:", error);
      }
    })();
    this._pendingStops.add(promise);
    promise.finally(() => this._pendingStops.delete(promise));
    return promise;
  }

  async _ensureActive(layerId) {
    let entry = this._active.get(layerId);

    if (entry && entry.state === "playing") {
      const voice = this.audioEngine.getVoice?.(entry.instanceId) ?? entry.voice;
      if (!voice || voice.state === "stopped" || voice.state === "ended") {
        this._active.delete(layerId);
        entry = null;
      }
    }

    if (entry && entry.state === "playing") {
      const desiredNow = this._desired.get(layerId);
      if (!desiredNow?.active) return;
      if (Math.abs(entry.targetGain - desiredNow.gain) > 0.0005) {
        // Preserved layer: only its base gain changes; the voice is never restarted (R-14).
        entry.targetGain = desiredNow.gain;
        if (desiredNow.gainFadeMs > 0) {
          entry.fading = true;
          this._notify();
          const fadePromise = this.audioEngine.setBaseGain(entry.instanceId, desiredNow.gain, {
            fadeMs: desiredNow.gainFadeMs
          }).catch((error) => {
            console.warn("Soundstage | Ambience gain fade failed:", error);
          }).finally(() => {
            if (this._active.get(layerId) === entry) {
              entry.fading = false;
              this._notify();
            }
          });
          this._gainFades?.add(fadePromise);
          fadePromise.finally(() => this._gainFades?.delete(fadePromise));
          return;
        }
        entry.fading = false;
        await this.audioEngine.setBaseGain(entry.instanceId, desiredNow.gain, { fadeMs: 0 });
      }
      return;
    }

    if (entry && entry.state === "starting") {
      // The in-flight starter reads the latest desired gain/token before playing.
      return;
    }

    if (entry) this._active.delete(layerId);

    const layer = this.library.getLayer?.(layerId);
    if (!layer) {
      this._recordError(layerId, "Layer not found");
      return;
    }
    const asset = this.library.getAsset?.(layer.assetId);
    if (!asset?.locator) {
      this._recordError(layerId, "Asset not found");
      return;
    }
    const initial = this._desired.get(layerId);
    if (!initial?.active) return;

    const token = this._nextToken(layerId);
    this._errors.delete(layerId);

    let voice;
    try {
      voice = await this.audioEngine.createVoice({
        assetId: asset.id,
        locator: asset.locator,
        origin: "collective",
        channel: "ambience",
        loop: true,
        gain: initial.gain
      });
    } catch (error) {
      this._recordError(layerId, error?.message ?? error);
      return;
    }

    if (!this._isTokenCurrent(layerId, token) || !this._desired.get(layerId)?.active) {
      await this._safeStop(voice.instanceId, 0);
      return;
    }

    entry = {
      layerId,
      instanceId: voice.instanceId,
      voice,
      targetGain: initial.gain,
      state: "starting",
      token,
      fading: initial.fadeIn > 0,
      fadeTimer: null
    };
    this._active.set(layerId, entry);
    this.audioEngine.onEnded(voice.instanceId, () => {
      if (this._active.get(layerId)?.instanceId === voice.instanceId) {
        this._active.delete(layerId);
        this._notify();
      }
    });
    this._notify(); // loading feedback

    const loaded = this.audioEngine.loadVoice
      ? await this.audioEngine.loadVoice(voice.instanceId)
      : true;
    if (!loaded) {
      if (this._active.get(layerId)?.instanceId === voice.instanceId) this._active.delete(layerId);
      if (this._isTokenCurrent(layerId, token) && this._desired.get(layerId)?.active) {
        this._recordError(layerId, "Failed to load layer");
      }
      return;
    }

    const beforePlay = this._desired.get(layerId);
    if (!this._isTokenCurrent(layerId, token) || !beforePlay?.active) {
      if (this._active.get(layerId)?.instanceId === voice.instanceId) this._active.delete(layerId);
      await this._safeStop(voice.instanceId, 0);
      return;
    }

    if (Math.abs(voice.baseGain - beforePlay.gain) > 0.0005) {
      await this.audioEngine.setBaseGain(voice.instanceId, beforePlay.gain);
    }
    entry.targetGain = beforePlay.gain;

    const started = await this.audioEngine.play(voice.instanceId, { fadeMs: beforePlay.fadeIn });
    if (!started) {
      if (this._active.get(layerId)?.instanceId === voice.instanceId) this._active.delete(layerId);
      await this._safeStop(voice.instanceId, 0);
      if (this._isTokenCurrent(layerId, token) && this._desired.get(layerId)?.active) {
        this._recordError(layerId, "Failed to play layer");
      }
      return;
    }

    const afterPlay = this._desired.get(layerId);
    if (!this._isTokenCurrent(layerId, token) || !afterPlay?.active) {
      if (this._active.get(layerId)?.instanceId === voice.instanceId) this._active.delete(layerId);
      await this._safeStop(voice.instanceId, afterPlay?.fadeOut ?? 0);
      return;
    }

    entry.state = "playing";
    entry.targetGain = afterPlay.gain;
    if (Math.abs(voice.baseGain - afterPlay.gain) > 0.0005) {
      await this.audioEngine.setBaseGain(voice.instanceId, afterPlay.gain, {
        fadeMs: afterPlay.gainFadeMs
      });
    }
    if (beforePlay.fadeIn > 0) {
      entry.fadeTimer = setTimeout(() => {
        const current = this._active.get(layerId);
        if (current === entry) {
          entry.fading = false;
          this._notify();
        }
      }, beforePlay.fadeIn);
      entry.fadeTimer?.unref?.();
    } else {
      entry.fading = false;
    }
    this._notify();
  }

  async _ensureInactive(layerId, want) {
    const entry = this._active.get(layerId);
    if (!entry) return;
    this._active.delete(layerId);
    this._nextToken(layerId);
    if (entry.fadeTimer) {
      clearTimeout(entry.fadeTimer);
      entry.fadeTimer = null;
    }
    const fadeOut = want ? want.fadeOut : this._transitionMs;
    this._safeStop(entry.instanceId, fadeOut);
    this._notify();
  }

  /**
   * Legacy helper: start an ambient layer through the desired-state reconciler.
   * @param {string} layerId
   * @param {Object} [options={}]
   */
  async startLayer(layerId, options = {}) {
    const layer = this.library.getLayer?.(layerId);
    if (!layer) return { success: false, error: "Layer not found" };
    const asset = this.library.getAsset?.(layer.assetId);
    if (!asset) return { success: false, error: "Asset not found" };
    if (this._active.has(layerId)) return { success: false, error: "Layer already playing" };

    const state = this._desiredToState();
    state[layerId] = {
      layerId,
      active: true,
      gain: clamp01(options.gain, 1),
      fadeIn: nonNegative(options.fadeIn, nonNegative(options.fadeMs, 0)),
      fadeOut: nonNegative(options.fadeOut, nonNegative(options.fadeMs, 0)),
      fadeMs: 0
    };
    await this.applyDesiredState(state, {
      transitionMs: nonNegative(options.fadeIn, nonNegative(options.fadeMs, 0))
    });
    const entry = this._active.get(layerId);
    if (entry) return { success: true, instanceId: entry.instanceId };
    return { success: false, error: this._errors.get(layerId) ?? "Failed to start layer" };
  }

  /**
   * Legacy helper: stop an ambient layer.
   * @param {string} layerId
   * @param {number} [fadeMs=0]
   */
  async stopLayer(layerId, fadeMs = 0) {
    if (!this._active.has(layerId)) return;
    const state = this._desiredToState();
    const previous = state[layerId] ?? { layerId, active: false, gain: 1, fadeIn: 0, fadeOut: 0 };
    state[layerId] = { ...previous, active: false, fadeOut: nonNegative(fadeMs, 0), fadeMs: 0 };
    await this.applyDesiredState(state, { transitionMs: nonNegative(fadeMs, 0) });
  }

  /**
   * Set the base gain of an active layer (or its desired entry); never restarts the voice.
   * @param {string} layerId
   * @param {number} gain
   * @param {number} [fadeMs=0]
   */
  async setLayerGain(layerId, gain, fadeMs = 0) {
    const state = this._desiredToState();
    const previous = state[layerId];
    const active = previous ? previous.active : this._active.has(layerId);
    state[layerId] = {
      layerId,
      active,
      gain: clamp01(gain, 1),
      fadeIn: previous?.fadeIn ?? 0,
      fadeOut: previous?.fadeOut ?? 0,
      fadeMs: nonNegative(fadeMs, 0)
    };
    await this.applyDesiredState(state, {
      transitionMs: this._transitionMs,
      gainFadeMs: nonNegative(fadeMs, 0)
    });
  }

  /**
   * Apply a saved Ambient Mix (legacy/direct call path). Shared layers are preserved.
   * @param {string} mixId
   * @param {{transitionMs?: number}} [options]
   */
  async applyMix(mixId, options = {}) {
    const mix = this.library.getMix?.(mixId);
    if (!mix) return false;
    const transitionMs = nonNegative(options.transitionMs, 1000);
    const desired = { activeMixId: mixId, transitionMs };
    for (const [key, link] of Object.entries(mix.links ?? {})) {
      if (!isPlainObject(link)) continue;
      const layerId = link.layerId || key;
      desired[layerId] = {
        layerId,
        active: Boolean(link.active),
        gain: clamp01(link.gain, 1),
        fadeIn: nonNegative(link.fadeIn, transitionMs),
        fadeOut: nonNegative(link.fadeOut, transitionMs)
      };
    }
    await this.applyDesiredState(desired, { transitionMs });
    return true;
  }


  /**
   * @returns {Array<{layerId: string, instanceId: string, gain: number, state: string}>}
   */
  getActiveLayers() {
    return Array.from(this._active.entries()).map(([layerId, entry]) => ({
      layerId,
      instanceId: entry.instanceId,
      gain: entry.targetGain,
      state: entry.state
    }));
  }

  /**
   * Snapshot for UI indicators (playing/loading/transitioning/error/stopped).
   * @returns {Object<string, {layerId: string, state: string, active: boolean, desiredActive: boolean, gain: number, error: string|null}>}
   */
  getLayerStates() {
    const out = {};
    const ids = new Set([...this._desired.keys(), ...this._active.keys(), ...this._errors.keys()]);
    for (const layerId of ids) {
      const entry = this._active.get(layerId);
      const want = this._desired.get(layerId);
      let state = "stopped";
      if (this._errors.has(layerId)) state = "error";
      else if (entry?.state === "starting") state = "loading";
      else if (entry?.state === "playing") state = entry.fading ? "transitioning" : "playing";
      else if (want?.active) state = "pending";
      out[layerId] = {
        layerId,
        state,
        active: Boolean(entry),
        desiredActive: Boolean(want?.active),
        gain: entry?.targetGain ?? want?.gain ?? 1,
        error: this._errors.get(layerId) ?? null,
        preview: this._preview?.layerId === layerId
      };
    }
    return out;
  }

  getErrors() {
    return Object.fromEntries(this._errors.entries());
  }

  /** GM-only exclusive preview of an ambient layer (R-09); never touches collective state. */
  async previewLayer(layerId) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const layer = this.library.getLayer?.(layerId);
    if (!layer) return { success: false, error: "Layer not found" };
    const asset = this.library.getAsset?.(layer.assetId);
    if (!asset?.locator) return { success: false, error: "Asset not found" };
    return this._playPreview({ assetId: asset.id, locator: asset.locator, layerId });
  }

  /** GM-only exclusive preview of a library asset as an ambient loop. */
  async previewAsset(assetId) {
    if (!game.user?.isGM) return { success: false, error: "Permission denied" };
    const asset = this.library.getAsset?.(assetId);
    if (!asset?.locator) return { success: false, error: "Asset not found" };
    return this._playPreview({ assetId: asset.id, locator: asset.locator, layerId: null });
  }

  async _playPreview({ assetId, locator, layerId }) {
    await this._stopPreview();
    try {
      const voice = await this.audioEngine.createVoice({
        assetId,
        locator,
        origin: "preview",
        channel: "ambience",
        loop: true,
        volume: 1.0,
        isPreview: true
      });
      this._preview = { voice, instanceId: voice.instanceId, assetId, layerId };
      this.audioEngine.onEnded(voice.instanceId, () => {
        if (this._preview?.instanceId === voice.instanceId) {
          this._preview = null;
          this._notify();
        }
      });
      await this.audioEngine.play(voice.instanceId);
      this._notify();
      return { success: true, instanceId: voice.instanceId };
    } catch (error) {
      this._preview = null;
      return { success: false, error: error?.message ?? error };
    }
  }

  async _stopPreview() {
    const preview = this._preview;
    if (!preview) return 0;
    this._preview = null;
    await this._safeStop(preview.instanceId, 0);
    this._notify();
    return 1;
  }

  async stopPreview() {
    return this._stopPreview();
  }

  isPreviewing(layerId = undefined) {
    if (!this._preview) return false;
    return layerId === undefined ? true : this._preview.layerId === layerId;
  }

  /**
   * Stop every collective ambient voice (and local preview) with a fade, invalidating pending starts.
   * @param {number} [fadeMs=500]
   */
  async stopAll(fadeMs = 500) {
    const ids = new Set([...this._desired.keys(), ...this._active.keys()]);
    for (const layerId of ids) this._nextToken(layerId);
    for (const entry of this._active.values()) {
      if (entry.fadeTimer) {
        clearTimeout(entry.fadeTimer);
        entry.fadeTimer = null;
      }
    }

    this._desired = new Map();
    this._transitionMs = 0;
    this._dirty = false;
    this._errors.clear();

    const entries = [...this._active.values()];
    this._active.clear();
    const stops = entries.map((entry) => this._safeStop(entry.instanceId, fadeMs));

    const preview = this._preview;
    this._preview = null;
    if (preview) stops.push(this._safeStop(preview.instanceId, fadeMs));

    this._notify();
    await Promise.all(stops);
  }
}

export default AmbienceManager;
