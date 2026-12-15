/**
 * Soundstage — Player Mixer
 * Composes the four local gains with the collective (GM) mixer gains for this client only.
 *
 * Effective gain resolved per voice (RULES P formula, g_item is applied by AudioEngine as baseGain):
 *   g = g_item × g_canal_GM × g_master_GM × g_canal_local × g_master_local
 * Mute (GM master/channel or local) resolves to 0 without stopping or restarting the transport.
 */

const CHANNELS = ["master", "sfx", "ambience", "music"];

const clamp01 = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.max(0, Math.min(1, number));
};

export class PlayerMixer {
  /**
   * @param {AudioEngine} audioEngine
   */
  constructor(audioEngine) {
    this.audioEngine = audioEngine;

    /** @type {PersonalMix} */
    this._localMix = { master: 1.0, sfx: 1.0, ambience: 1.0, music: 1.0, muted: false };
    this._collectiveMix = { master: 1, sfx: 1, ambience: 1, music: 1, mute: false };

    this._loadPreferences();
    this.audioEngine?.setGainResolver?.((voice) => this.resolveGain(voice));
  }

  _loadPreferences() {
    try {
      const saved = game.settings.get("soundstage", "personalMix");
      if (saved && typeof saved === "object") this._localMix = { ...this._localMix, ...saved };
    } catch (error) {
      console.warn("Soundstage | Could not load personalMix", error);
    }
  }

  async savePreferences() {
    try {
      await game.settings.set("soundstage", "personalMix", this._localMix);
    } catch (error) {
      console.warn("Soundstage | Could not save personalMix", error);
    }
  }

  getLocalMix() {
    return { ...this._localMix };
  }

  getCollectiveMix() {
    return { ...this._collectiveMix };
  }

  /**
   * Update the collective (GM) mixer snapshot. Never writes the world setting from a player.
   * @param {Object|null} gmMixerState
   */
  syncCollectiveMix(gmMixerState) {
    if (!gmMixerState || typeof gmMixerState !== "object") return;
    this._collectiveMix = { ...this._collectiveMix, ...gmMixerState };
    this._applyToVoices();
  }

  setChannelGain(channel, gain) {
    if (!CHANNELS.includes(channel)) return;
    this._localMix[channel] = clamp01(gain);
    this._applyToVoices();
  }

  setMuted(muted) {
    this._localMix.muted = Boolean(muted);
    this._applyToVoices();
  }

  /** Local gain for a channel (GM gains are applied separately by resolveGain). */
  getEffectiveGain(channel, collectiveGain = 1) {
    if (this._localMix.muted) return 0;
    const localChannel = typeof channel === "string" && CHANNELS.includes(channel) ? this._localMix[channel] : 1;
    return clamp01(collectiveGain) * clamp01(this._localMix.master) * clamp01(localChannel);
  }

  /**
   * Resolver installed in AudioEngine: returns the multiplier applied to a voice's baseGain.
   * @param {Object} voice
   * @returns {number}
   */
  resolveGain(voice) {
    if (!voice) return 0;
    const channel = CHANNELS.includes(voice.channel) ? voice.channel : "sfx";
    const collective = this._collectiveMix;

    if (collective.mute) return 0;
    if (collective[`${channel}Mute`]) return 0;

    const collectiveGain = clamp01(collective.master) * clamp01(collective[channel]);
    return this.getEffectiveGain(channel, collectiveGain);
  }

  _applyToVoices() {
    this.audioEngine?.refreshGains?.();
  }

  async reset() {
    this._localMix = { master: 1.0, sfx: 1.0, ambience: 1.0, music: 1.0, muted: false };
    await this.savePreferences();
    this._applyToVoices();
  }
}

export default PlayerMixer;
