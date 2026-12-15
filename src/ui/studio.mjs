/**
 * Soundstage - Studio UI
 * Studio mode for preparation and editing.
 */

export class StudioUI {
  constructor(soundstage) {
    this.soundstage = soundstage;
    this._application = null;
  }

  async initialize() {
    console.log('Soundstage | StudioUI initialized');
  }

  getApplication() {
    return this._application;
  }

  async open() {
    // TODO: Implement Studio mode ApplicationV2
  }

  close() {
    if (this._application) {
      this._application.close();
      this._application = null;
    }
  }
}

export default StudioUI;
