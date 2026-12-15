/**
 * Soundstage - Event Observer
 * Observes Foundry events and normalizes them for the automation engine.
 */

export class EventObserver {
  constructor(automationEngine, coordinator) {
    this.automationEngine = automationEngine;
    this.coordinator = coordinator;
    this._connected = false;
    this._handlers = new Map();
  }

  connect() {
    if (this._connected) return;

    this._handlers.set('updateScene', (scene, data) => {
      if (scene.active) {
        this._emitFact({
          type: 'sceneChange',
          sceneId: scene.id,
          timestamp: Date.now()
        });
      }
    });
    Hooks.on('updateScene', this._handlers.get('updateScene'));

    this._handlers.set('combatStart', (combat) => {
      this._emitFact({
        type: 'combatStart',
        combatId: combat.id,
        sceneId: combat.scene?.id,
        timestamp: Date.now()
      });
    });
    Hooks.on('combatStart', this._handlers.get('combatStart'));

    this._handlers.set('combatEnd', (combat) => {
      this._emitFact({
        type: 'combatEnd',
        combatId: combat.id,
        timestamp: Date.now()
      });
    });
    Hooks.on('combatEnd', this._handlers.get('combatEnd'));

    this._handlers.set('deleteCombat', (combat) => {
      this._emitFact({
        type: 'combatEnd',
        combatId: combat.id,
        timestamp: Date.now()
      });
    });
    Hooks.on('deleteCombat', this._handlers.get('deleteCombat'));

    this._handlers.set('playPlaylistSound', (sound) => {
      this._emitFact({
        type: 'nativeMusicPlay',
        soundId: sound.id,
        timestamp: Date.now()
      });
    });
    Hooks.on('playPlaylistSound', this._handlers.get('playPlaylistSound'));

    this._handlers.set('updateUser', (user, data) => {
      if (data.isGM !== undefined) {
        this._emitFact({
          type: 'gmChange',
          userId: user.id,
          isGM: data.isGM,
          timestamp: Date.now()
        });
      }
    });
    Hooks.on('updateUser', this._handlers.get('updateUser'));

    this._connected = true;
    console.log('Soundstage | EventObserver connected');
  }

  disconnect() {

    for (const [hook, handler] of this._handlers.entries()) {
      Hooks.off(hook, handler);
    }
    this._handlers.clear();
    this._connected = false;
    console.log('Soundstage | EventObserver disconnected');
  }

  _emitFact(fact) {
    fact.id = fact.type + '_' + fact.timestamp + '_' + Math.random().toString(36).slice(2, 8);
    this.automationEngine.processFact(fact);
  }
}

export default EventObserver;
