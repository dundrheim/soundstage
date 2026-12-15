/**
 * Soundstage — Ambience Manager
 * Manages ambient layers with loop, volume, and fade controls.
 */

export class AmbienceManager {
  /**
   * @param {AudioEngine} audioEngine
   * @param {Library} library
   */
  constructor(audioEngine, library) {
    this.audioEngine = audioEngine;
    this.library = library;
    this._activeLayers = new Map(); // layerId -> { voice, mixId, targetGain, fading }
  }

  /**
   * Start an ambient layer
   * @param {string} layerId
   * @param {Object} [options={}]
   * @returns {Promise<{success: boolean, instanceId?: string, error?: string}>}
   */
  async startLayer(layerId, options = {}) {
    const layer = this.library.getLayer(layerId);
    if (!layer) {
      return { success: false, error: "Layer not found" };
    }

    const asset = this.library.getAsset(layer.assetId);
    if (!asset) {
      return { success: false, error: "Asset not found" };
    }

    // Check if already playing
    if (this._activeLayers.has(layerId)) {
      return { success: false, error: "Layer already playing" };
    }

    try {
      const voice = await this.audioEngine.createVoice({
        assetId: asset.id,
        locator: asset.locator,
        origin: "collective",
        channel: "ambience",
        loop: true,
        gain: options.gain ?? 1.0
      });

      this._activeLayers.set(layerId, {
        voice,
        mixId: options.mixId || null,
        targetGain: voice.baseGain,
        fading: false
      });
      this.audioEngine.onEnded(voice.instanceId, () => {
        if (this._activeLayers.get(layerId)?.voice?.instanceId === voice.instanceId) {
          this._activeLayers.delete(layerId);
        }
      });

      await this.audioEngine.play(voice.instanceId, { offset: options.offset || 0 });

      return { success: true, instanceId: voice.instanceId };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Stop an ambient layer
   * @param {string} layerId
   * @param {number} [fadeMs=0]
   * @returns {Promise<void>}
   */
  async stopLayer(layerId, fadeMs = 0) {
    const layerData = this._activeLayers.get(layerId);
    if (!layerData) return;

    await this.audioEngine.stop(layerData.voice.instanceId, fadeMs);
    this._activeLayers.delete(layerId);
  }

  /**
   * Set layer gain with optional fade
   * @param {string} layerId
   * @param {number} gain
   * @param {number} [fadeMs=0]
   * @returns {Promise<void>}
   */
  async setLayerGain(layerId, gain, fadeMs = 0) {
    const layerData = this._activeLayers.get(layerId);
    if (!layerData) return;

    layerData.targetGain = Math.max(0, Math.min(1, Number.isFinite(Number(gain)) ? Number(gain) : 1));
    layerData.fading = fadeMs > 0;
    try {
      // Adjusting a preserved layer never restarts it (R-14): only its base gain changes.
      await this.audioEngine.setBaseGain(layerData.voice.instanceId, layerData.targetGain, { fadeMs });
    } finally {
      layerData.fading = false;
    }
  }

  /**
   * Apply a mix (transition from current layers to mix layers)
   * @param {string} mixId
   * @returns {Promise<void>}
   */
  async applyMix(mixId) {
    const mix = this.library.getMix(mixId);
    if (!mix) return;

    const currentLayerIds = new Set(this._activeLayers.keys());
    const targetLayerIds = new Set(Object.keys(mix.links).filter(k => mix.links[k].active));

    // Layers to stop (in current but not in target)
    const toStop = [...currentLayerIds].filter(id => !targetLayerIds.has(id));
    // Layers to start (in target but not in current)
    const toStart = [...targetLayerIds].filter(id => !currentLayerIds.has(id));
    // Layers to adjust (in both)
    const toAdjust = [...currentLayerIds].filter(id => targetLayerIds.has(id));

    // Stop removed layers
    await Promise.all(toStop.map(id => this.stopLayer(id, mix.links[id]?.fadeOut || 1000)));

    // Start new layers
    for (const layerId of toStart) {
      const link = mix.links[layerId];
      await this.startLayer(layerId, {
        mixId,
        gain: link.gain,
        offset: 0
      });
    }

    // Adjust shared layers (don't restart, just change gain)
    for (const layerId of toAdjust) {
      const link = mix.links[layerId];
      await this.setLayerGain(layerId, link.gain, link.fadeIn || 1000);
    }
  }

  /**
   * Get active layers
   * @returns {Array<{layerId: string, instanceId: string, gain: number}>}
   */
  getActiveLayers() {
    return Array.from(this._activeLayers.entries()).map(([layerId, data]) => ({
      layerId,
      instanceId: data.voice.instanceId,
      gain: data.targetGain
    }));
  }

  /**
   * Stop all ambience
   * @returns {Promise<void>}
   */
  async stopAll() {
    const layerIds = Array.from(this._activeLayers.keys());
    await Promise.all(layerIds.map(id => this.stopLayer(id, 500)));
    this._activeLayers.clear();
  }
}

export default AmbienceManager;
