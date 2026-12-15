/**
 * Soundstage — Permission Manager
 * Evaluates authorization for collective operations.
 */

import { WorldStore } from "../world/store.mjs";

export class PermissionManager {
  /**
   * @param {WorldStore} worldStore
   */
  constructor(worldStore) {
    this.worldStore = worldStore;
    this._policyCache = null;
    this._cacheRevision = -1;
  }

  /**
   * Get current permission policy
   * @returns {PermissionPolicy}
   */
  getPolicy() {
    const catalog = this.worldStore.getCatalog();
    const policy = catalog.permissionPolicy || { revision: 0, rules: {} };
    
    if (policy.revision !== this._cacheRevision) {
      this._policyCache = policy;
      this._cacheRevision = policy.revision;
    }
    
    return this._policyCache;
  }

  /**
   * Check if a user has permission for an action on a target
   * @param {string} userId
   * @param {string} action
   * @param {string} targetType
   * @param {string} [targetId]
   * @returns {boolean}
   */
  can(userId, action, targetType, targetId = null) {
    const policy = this.getPolicy();
    const userRules = policy.rules[userId] || {};
    
    // Check explicit user rules
    const actionRules = userRules[action] || {};
    const targets = actionRules[targetType] || [];
    
    if (targets.includes("*") || (targetId && targets.includes(targetId))) {
      return true;
    }

    // Check default rules
    const defaultRules = policy.rules["default"] || {};
    const defaultActionRules = defaultRules[action] || {};
    const defaultTargets = defaultActionRules[targetType] || [];
    
    return defaultTargets.includes("*") || (targetId && defaultTargets.includes(targetId));
  }

  /**
   * Check if user is GM (has GM capabilities in Foundry)
   * @param {string} userId
   * @returns {boolean}
   */
  isGM(userId) {
    const user = game.users?.get(userId);
    return user?.isGM === true;
  }

  /**
   * Check if user is the active GM
   * @param {string} userId
   * @returns {boolean}
   */
  isActiveGM(userId) {
    return game.user?.id === userId && game.user?.isGM === true;
  }

  /**
   * Verify the sender of a socket message is who they claim to be
   * @param {string} claimedUserId
   * @param {Object} message
   * @returns {boolean}
   */
  verifySender(claimedUserId, message) {
    // In Foundry v14, socket messages include the sender's userId
    // We verify it matches the claimed identity
    return message?.sender === claimedUserId;
  }

  /**
   * Get all permissions for a user (for UI)
   * @param {string} userId
   * @returns {Object}
   */
  getUserPermissions(userId) {
    const policy = this.getPolicy();
    return policy.rules[userId] || {};
  }

  /**
   * Update permission policy (GM only)
   * @param {PermissionPolicy} newPolicy
   * @returns {Promise<{success: boolean, error?: string}>}
   */
  async updatePolicy(newPolicy) {
    if (!this.isActiveGM(game.user?.id)) {
      return { success: false, error: "Only active GM can update permissions" };
    }

    const catalog = this.worldStore.getCatalog();
    const result = await this.worldStore.saveCatalog(
      { ...catalog, permissionPolicy: newPolicy },
      catalog.revision
    );

    if (result.success) {
      this._policyCache = null;
      this._cacheRevision = -1;
    }

    return result;
  }
}

export default PermissionManager;
