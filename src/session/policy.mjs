/**
 * Soundstage — Permission Manager
 * Evaluates authorization for collective operations from the separate world-level
 * `permissionPolicy` setting (DATA_MODEL: política protegida em domínio distinto do catálogo).
 *
 * Q-07 is still open: the exact matrix and default grants belong to product decision.
 * Conservative engineering proposal used until Q-07 is decided:
 * - The GM keeps the collective operations the interface exposes (no silent extra grants).
 * - Players have no collective permission unless an explicit rule grants it ("default" or per user).
 * - The originating client never grants itself capabilities; Foundry capabilities are not expanded.
 */

const EMPTY_POLICY = Object.freeze({ revision: 0, rules: {} });

export class PermissionManager {
  /**
   * @param {WorldStore} [worldStore] retained for backwards compatibility; policy lives in settings
   */
  constructor(worldStore = null) {
    this.worldStore = worldStore;
    this._policyCache = null;
    this._cacheRevision = -1;
  }

  /** @returns {{revision: number, rules: Object}} */
  getPolicy() {
    let policy = EMPTY_POLICY;
    try {
      const stored = game.settings?.get?.("soundstage", "permissionPolicy");
      if (stored && typeof stored === "object") policy = stored;
    } catch (error) {
      console.warn("Soundstage | Could not read permissionPolicy", error);
    }

    const revision = Number(policy.revision) || 0;
    if (revision !== this._cacheRevision || !this._policyCache) {
      this._policyCache = { revision, rules: policy.rules ?? {} };
      this._cacheRevision = revision;
    }
    return this._policyCache;
  }

  /**
   * Check if a user has permission for an action on a target.
   * @param {string} userId
   * @param {string} action
   * @param {string} targetType
   * @param {string|null} [targetId]
   * @returns {boolean}
   */
  can(userId, action, targetType, targetId = null) {
    if (!userId || !game.users?.get?.(userId)) return false;
    if (this.isGM(userId)) return true;

    const policy = this.getPolicy();
    const matches = (rules) => {
      const targets = rules?.[action]?.[targetType];
      if (!Array.isArray(targets)) return false;
      return targets.includes("*") || Boolean(targetId && targets.includes(targetId));
    };

    if (matches(policy.rules?.[userId])) return true;
    return matches(policy.rules?.default);
  }

  /** @param {string} userId */
  isGM(userId) {
    const user = game.users?.get?.(userId);
    return user?.isGM === true;
  }

  /** @param {string} userId */
  isActiveGM(userId) {
    return game.user?.id === userId && game.user?.isGM === true;
  }

  /**
   * Check that a claimed sender is a real user known to the world.
   * NOTE (ADR 02 / F3): a module socket message does not prove authorship in Foundry 14.371 by
   * itself; this check is only a membership filter and MUST NOT be described as authenticated
   * origin. Real proof is still an open F3/Q-07 question.
   * @param {string} claimedUserId
   * @param {Object} [_message]
   * @returns {boolean}
   */
  verifySender(claimedUserId, _message) {
    return Boolean(claimedUserId) && Boolean(game.users?.get?.(claimedUserId));
  }

  getUserPermissions(userId) {
    const policy = this.getPolicy();
    return policy.rules?.[userId] ?? {};
  }

  /**
   * Update permission policy (active GM only; world setting write is enforced by Foundry too).
   * @param {{revision: number, rules: Object}} newPolicy
   */
  async updatePolicy(newPolicy) {
    if (!this.isActiveGM(game.user?.id)) {
      return { success: false, error: "Only active GM can update permissions" };
    }
    if (!newPolicy || typeof newPolicy !== "object" || typeof newPolicy.rules !== "object") {
      return { success: false, error: "Invalid policy structure" };
    }

    try {
      const next = {
        revision: (Number(this.getPolicy().revision) || 0) + 1,
        rules: newPolicy.rules
      };
      await game.settings.set("soundstage", "permissionPolicy", next);
      this._policyCache = null;
      this._cacheRevision = -1;
      return { success: true, revision: next.revision };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

export default PermissionManager;
