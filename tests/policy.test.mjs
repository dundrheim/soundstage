import test from "node:test";
import assert from "node:assert/strict";

import { installFakeFoundry } from "./helpers/fake-foundry.mjs";
import { PermissionManager } from "../src/session/policy.mjs";

const { settingsStore } = installFakeFoundry();

test("GM is allowed by default; players are denied without an explicit grant", () => {
  settingsStore.set("soundstage.permissionPolicy", { revision: 0, rules: {} });
  const policy = new PermissionManager();

  assert.equal(policy.can("gm1", "play", "sfx", "button-1"), true);
  assert.equal(policy.can("player1", "play", "sfx", "button-1"), false);
  assert.equal(policy.can("ghost", "play", "sfx", "button-1"), false);
});

test("Explicit per-user and default rules grant targets by ID or wildcard", () => {
  settingsStore.set("soundstage.permissionPolicy", {
    revision: 3,
    rules: {
      player1: { play: { sfx: ["button-1"] } },
      default: { play: { ambience: ["*"] } }
    }
  });
  const policy = new PermissionManager();

  assert.equal(policy.can("player1", "play", "sfx", "button-1"), true);
  assert.equal(policy.can("player1", "play", "sfx", "button-2"), false);
  assert.equal(policy.can("player2", "play", "ambience", "layer-x"), true);
  assert.equal(policy.can("player2", "play", "music", "entry-x"), false);
});

test("Policy cache refreshes when the setting revision changes", () => {
  settingsStore.set("soundstage.permissionPolicy", { revision: 1, rules: {} });
  const policy = new PermissionManager();
  assert.equal(policy.can("player1", "play", "sfx", "b1"), false);

  settingsStore.set("soundstage.permissionPolicy", {
    revision: 2,
    rules: { player1: { play: { sfx: ["b1"] } } }
  });
  assert.equal(policy.can("player1", "play", "sfx", "b1"), true);
});

test("Only the active GM can update the policy; revision increases", async () => {
  settingsStore.set("soundstage.permissionPolicy", { revision: 4, rules: {} });
  const policy = new PermissionManager();

  globalThis.game.user = { id: "player1", isGM: false };
  const denied = await policy.updatePolicy({ rules: { player1: { play: { sfx: ["*"] } } } });
  assert.equal(denied.success, false);

  globalThis.game.user = { id: "gm1", isGM: true };
  const saved = await policy.updatePolicy({ rules: { player1: { play: { sfx: ["b1"] } } } });
  assert.equal(saved.success, true);
  assert.equal(saved.revision, 5);
  assert.deepEqual(settingsStore.get("soundstage.permissionPolicy").revision, 5);
  assert.equal(policy.can("player1", "play", "sfx", "b1"), true);
});

test("verifySender is only a membership filter, not proof of authorship", () => {
  const policy = new PermissionManager();
  assert.equal(policy.verifySender("gm1", {}), true);
  assert.equal(policy.verifySender("ghost", {}), false);
  assert.equal(policy.verifySender(null, {}), false);
});
