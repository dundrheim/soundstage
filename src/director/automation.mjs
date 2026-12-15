/**
 * Soundstage — Automation Engine
 * Converts observed events into context changes and deduplicated actions.
 */

export class AutomationEngine {
  /**
   * @param {SoundscapeDirector} director
   * @param {PermissionManager} permissionManager
   * @param {SessionCoordinator} coordinator
   */
  constructor(director, permissionManager, coordinator) {
    this.director = director;
    this.permissionManager = permissionManager;
    this.coordinator = coordinator;
    this._lastProcessedFacts = new Map(); // factKey -> timestamp
  }

  /**
   * Process a normalized fact from event observer
   * @param {Object} fact
   * @returns {Promise<void>}
   */
  async processFact(fact) {
    const sessionState = this.coordinator.getSessionState();
    if (!sessionState || sessionState.suspended) return;

    // Deduplication: check if we recently processed this fact
    const factKey = `${fact.type}:${fact.id}:${fact.timestamp || Date.now()}`;
    const lastTime = this._lastProcessedFacts.get(factKey);
    const now = Date.now();

    if (lastTime && (now - lastTime) < 1000) {
      return; // Duplicate within 1 second
    }
    this._lastProcessedFacts.set(factKey, now);

    // Clean old entries
    if (this._lastProcessedFacts.size > 100) {
      const cutoff = now - 60000;
      for (const [key, time] of this._lastProcessedFacts.entries()) {
        if (time < cutoff) this._lastProcessedFacts.delete(key);
      }
    }

    // Get matching automations
    const automations = this.director.library.getAutomationsForFact(fact.type);
    
    for (const automation of automations) {
      // Check context selector
      if (!this._matchesContext(automation.contextSelector, fact)) continue;

      // Execute action
      await this._executeAction(automation, fact);
    }
  }

  /**
   * Check if fact matches context selector
   * @param {Object} selector
   * @param {Object} fact
   * @returns {boolean}
   * @private
   */
  _matchesContext(selector, fact) {
    if (!selector) return true;

    const sessionState = this.coordinator.getSessionState();
    if (!sessionState) return false;

    // Check scene
    if (selector.sceneId && selector.sceneId !== sessionState.activeSceneId) return false;

    // Check soundscape
    if (selector.soundscapeId && selector.soundscapeId !== sessionState.activeSoundscapeId) return false;

    // Check combat state
    if (selector.combatActive !== undefined) {
      const hasCombat = !!sessionState.activeCombatId;
      if (selector.combatActive !== hasCombat) return false;
    }

    return true;
  }

  /**
   * Execute an automation action
   * @param {Object} automation
   * @param {Object} fact
   * @private
   */
  async _executeAction(automation, fact) {
    const sessionState = this.coordinator.getSessionState();
    if (!sessionState) return;

    switch (automation.action) {
      case "applySoundscape":
        await this.director.applySoundscape(automation.targetId);
        break;
      case "startCombat":
        await this.director.handleCombatStart(fact.combatId, fact.sceneId);
        break;
      case "endCombat":
        await this.director.handleCombatEnd(fact.combatId);
        break;
      case "changeScene":
        await this.director.handleSceneChange(fact.sceneId);
        break;
      case "stopAll":
        await this.director.stopAll();
        break;
      case "releaseSuspension":
        await this.director.releaseSuspension();
        break;
      case "releaseMusicOverride":
        await this.director.releaseMusicOverride();
        break;
      default:
        console.warn(`Soundstage | Unknown automation action: ${automation.action}`);
    }
  }
}

export default AutomationEngine;
