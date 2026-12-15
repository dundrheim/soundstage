/**
 * Soundstage - Player Mixer UI
 * Personal mixer for each client.
 */

export class PlayerMixerUI {
  constructor(soundstage) {
    this.soundstage = soundstage;
    this._application = null;
  }

  async initialize() {
    console.log('Soundstage | PlayerMixerUI initialized');
  }

  getApplication() {
    return this._application;
  }

  async open() {
    // TODO: Implement player mixer ApplicationV2
  }

  close() {
    if (this._application) {
      this._application.close();
      this._application = null;
    }
  }
}

export default PlayerMixerUI;
