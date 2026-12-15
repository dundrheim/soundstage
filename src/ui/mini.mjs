/**
 * Soundstage - Mini Player UI
 * Compact player shown when console is minimized.
 */

export class MiniPlayerUI {
  constructor(soundstage) {
    this.soundstage = soundstage;
    this._application = null;
  }

  async initialize() {
    console.log('Soundstage | MiniPlayerUI initialized');
  }

  getApplication() {
    return this._application;
  }

  async open() {
    // TODO: Implement mini player ApplicationV2
  }

  close() {
    if (this._application) {
      this._application.close();
      this._application = null;
    }
  }
}

export default MiniPlayerUI;
