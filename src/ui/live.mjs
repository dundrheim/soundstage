/**
 * Soundstage - Live UI
 * Live mode for session operation.
 */

export class LiveUI {
  constructor(soundstage) {
    this.soundstage = soundstage;
    this._application = null;
  }

  async initialize() {
    console.log('Soundstage | LiveUI initialized');
  }

  getApplication() {
    return this._application;
  }

  async open() {
    // TODO: Implement Live mode ApplicationV2
  }

  close() {
    if (this._application) {
      this._application.close();
      this._application = null;
    }
  }
}

export default LiveUI;
