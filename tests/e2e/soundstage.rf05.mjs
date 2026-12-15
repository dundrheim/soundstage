#!/usr/bin/env node
/**
 * Soundstage RF05 — SFX Soundboard complete (reusable E2E, GM + Player contexts).
 *
 * Covers: Live edit unlock gating, button personalization (name/icon/image/color), groups,
 * tags/favorites/search/filter, Drag & Drop + keyboard reorder, GM-only private preview
 * isolation, collective per-button stop, logical button/asset removal without deleting files,
 * persistence after reload and catalog propagation to a connected player.
 *
 * Run:  node tests/e2e/soundstage.rf05.mjs
 * Env:  SOUNDSTAGE_URL, SOUNDSTAGE_GM, SOUNDSTAGE_PLAYER, SOUNDSTAGE_PASSWORD,
 *       SOUNDSTAGE_PLAYWRIGHT, SOUNDSTAGE_HEADFUL=1
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = path.resolve(__dirname, "../../docs/evidence/screenshots");
const BASE_URL = process.env.SOUNDSTAGE_URL ?? "http://localhost:30000";
const GM_USER = process.env.SOUNDSTAGE_GM ?? "TestBotGM";
const PLAYER_USER = process.env.SOUNDSTAGE_PLAYER ?? "TestBotPlayer";
const PASSWORD = process.env.SOUNDSTAGE_PASSWORD ?? "";
const VIEWPORT = { width: 1440, height: 900 };
const FIXTURES = [
  { key: "alpha", name: "ss-rf05-alpha", seconds: 10.0, freq: 440, label: "RF05 Alpha Hit", color: "#22aa66" },
  { key: "beta", name: "ss-rf05-beta", seconds: 10.0, freq: 660, label: "RF05 Beta Tone", color: "#aa3366" }
];

function loadPlaywright() {
  const candidates = [
    process.env.SOUNDSTAGE_PLAYWRIGHT,
    "/home/crw/Documentos/Echoes System/node_modules/playwright",
    "playwright"
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      return createRequire(import.meta.url)(candidate);
    } catch (error) { /* next */ }
  }
  throw new Error("Playwright module not found. Set SOUNDSTAGE_PLAYWRIGHT to a playwright install path.");
}

function writeWav(filePath, seconds, freq) {
  const sampleRate = 22050;
  const samples = Math.floor(sampleRate * seconds);
  const dataSize = samples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples; i++) {
    const env = Math.min(1, i / 400, (samples - i) / 400);
    const value = Math.sin((2 * Math.PI * freq * i) / sampleRate) * 0.35 * env;
    buf.writeInt16LE(Math.round(value * 32767), 44 + i * 2);
  }
  writeFileSync(filePath, buf);
  return buf;
}

const { chromium } = loadPlaywright();
const browser = await chromium.launch({
  headless: process.env.SOUNDSTAGE_HEADFUL !== "1",
  args: ["--autoplay-policy=no-user-gesture-required"]
});
const results = { startedAt: new Date().toISOString(), steps: [], shots: [], errors: [] };

async function step(name, fn) {
  try {
    const detail = await fn();
    results.steps.push({ name, ok: true, detail: detail ?? null });
    return detail;
  } catch (error) {
    results.steps.push({ name, ok: false, error: error.message });
    throw error;
  }
}

async function connect(username) {
  const context = await browser.newContext({ viewport: VIEWPORT });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`${username} pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${username} console: ${message.text()}`);
  });
  await page.goto(`${BASE_URL}/join`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction((name) => [...document.querySelectorAll("#join-username option")].some((o) => !o.disabled && o.textContent.trim() === name), username, { timeout: 30000 });
  await page.selectOption("#join-username", { label: username });
  if (PASSWORD) await page.fill("#join-password", PASSWORD);
  await page.getByRole("button", { name: "Join Game Session" }).click();
  await page.waitForURL("**/game", { timeout: 30000 }).catch(() => {});
  await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120000 });
  await page.waitForFunction(() => Boolean(globalThis.Soundstage?.sessionCoordinator?.getSessionState?.() && globalThis.Soundstage?.sessionTransport?._registered), null, { timeout: 20000 });
  await page.evaluate(() => ui.notifications?.clear?.());
  await page.mouse.click(VIEWPORT.width - 40, VIEWPORT.height - 40).catch(() => {});
  await page.waitForTimeout(150);
  return { context, page, errors, username };
}

const waitReady = (page) => page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120000 });
const waitSoundstage = (page) => page.waitForFunction(() => Boolean(globalThis.Soundstage?.sessionCoordinator?.getSessionState?.()), null, { timeout: 20000 });

async function openConsole(page) {
  const tool = page.locator('[data-tool="soundstageOpen"]').first();
  await tool.waitFor({ state: "attached", timeout: 15000 });
  if (!(await page.locator("#soundstage-console .soundstage-console").count())) await tool.click();
  await page.waitForFunction(() => globalThis.Soundstage?.consoleUI?.rendered && document.querySelector("#soundstage-console .soundstage-console"), null, { timeout: 20000 });
  await page.waitForTimeout(250);
}

async function setConsoleSize(page, width, height) {
  await page.evaluate(async ({ width, height }) => {
    await globalThis.Soundstage.consoleUI.setPosition({ width, height });
  }, { width, height });
  await page.waitForTimeout(300);
}

async function ensureLibraryOpen(page, open = true) {
  const collapsed = await page.locator("#soundstage-console .ss-library").evaluate((el) => el.classList.contains("collapsed")).catch(() => false);
  if (open && collapsed) {
    await page.locator('#soundstage-console .ss-panel-header [data-action="libraryToggle"]').click();
    await page.waitForTimeout(200);
  } else if (!open && !collapsed) {
    await page.locator('#soundstage-console .ss-panel-header [data-action="libraryToggle"]').click();
    await page.waitForTimeout(150);
  }
}

async function snapshot(page) {
  return page.evaluate(() => {
    const catalog = game.settings.get("soundstage", "catalog");
    const ss = globalThis.Soundstage;
    return {
      catalogRevision: catalog?.revision ?? null,
      buttonIds: [...(catalog?.soundboards?.default?.buttonIds ?? [])],
      buttons: JSON.parse(JSON.stringify(catalog?.sfxButtons ?? {})),
      assets: JSON.parse(JSON.stringify(catalog?.assets ?? {})),
      groups: JSON.parse(JSON.stringify(catalog?.soundboards?.default?.groups ?? {})),
      gmMixerState: { ...(ss.sessionCoordinator.getSessionState()?.gmMixerState ?? {}) },
      stopEpoch: Number(ss.sessionCoordinator.getSessionState()?.stopEpoch) || 0,
      voices: ss.audioEngine.getActiveVoices().length,
      previewVoices: ss.sfxManager.getActiveVoices().filter((v) => v.origin === "preview").length
    };
  });
}

async function ensureFixtureButton(gmPage, fixture) {
  const wavPath = path.join(tmpdir(), `${fixture.name}.wav`);
  const bytes = writeWav(wavPath, fixture.seconds, fixture.freq).toString("base64");
  return gmPage.evaluate(async ({ name, bytes }) => {
    const catalog = () => game.settings.get("soundstage", "catalog") ?? {};
    const findAsset = () => Object.values(catalog().assets ?? {}).find((a) => a.name === name) ?? null;
    let asset = findAsset();
    let imported = false;
    if (!asset) {
      const u8 = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
      const file = new File([u8], `${name}.wav`, { type: "audio/wav" });
      await globalThis.Soundstage.importManager.importFiles([file]);
      imported = true;
      asset = findAsset();
      if (!asset) throw new Error(`fixture import failed: ${name}`);
    }
    const existing = Object.values(catalog().sfxButtons ?? {}).find((b) => b.assetId === asset.id);
    if (existing) return { assetId: asset.id, buttonId: existing.id, imported, created: false };
    const added = await globalThis.Soundstage.importManager.addAssetToSoundboard(asset.id);
    if (!added.success) throw new Error(`addAssetToSoundboard failed: ${added.error}`);
    return { assetId: asset.id, buttonId: added.buttonId, imported, created: true };
  }, { name: fixture.name, bytes });
}

async function shot(page, name) {
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.evaluate(() => game.tooltip?.deactivate?.());
  await page.mouse.move(1380, 860);
  await page.waitForTimeout(250);
  const file = path.join(SCREENSHOT_DIR, name);
  await page.locator("#soundstage-console").screenshot({ path: file });
  results.shots.push(name);
  return file;
}

async function setInputValue(page, selector, value, eventName = "change") {
  await page.evaluate(({ selector, value, eventName }) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error(`missing input ${selector}`);
    el.value = value;
    el.dispatchEvent(new Event(eventName, { bubbles: true }));
  }, { selector, value, eventName });
}

async function setSelectValue(page, selector, value, eventName = "change") {
  await page.evaluate(({ selector, value, eventName }) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error(`missing select ${selector}`);
    el.value = value;
    el.dispatchEvent(new Event(eventName, { bubbles: true }));
  }, { selector, value, eventName });
}

async function waitCatalog(page, predicate, arg, timeout = 8000) {
  await page.waitForFunction(predicate, arg, { timeout });
}

let gm;
let player;
let originalCatalog = null;
let originalFavorites = null;
let originalSfxFavorites = null;
let originalLayout = null;
const fixtures = {};

try {
  await step("connect GM and snapshot dev catalog for cleanup", async () => {
    gm = await connect(GM_USER);
    await openConsole(gm.page);
    originalCatalog = await gm.page.evaluate(() => game.settings.get("soundstage", "catalog"));
    originalFavorites = await gm.page.evaluate(() => game.settings.get("soundstage", "userFavorites"));
    originalSfxFavorites = await gm.page.evaluate(() => game.settings.get("soundstage", "sfxFavorites"));
    originalLayout = await gm.page.evaluate(() => game.settings.get("soundstage", "userLayout"));
    assert.ok(originalCatalog?.assets, "catalog unavailable");
    return {
      build: await gm.page.evaluate(() => game.release?.build),
      world: await gm.page.evaluate(() => game.world?.id),
      revision: originalCatalog.revision
    };
  });

  await step("ensure two fixture assets/buttons exist (alpha/beta)", async () => {
    for (const fixture of FIXTURES) {
      fixtures[fixture.key] = await ensureFixtureButton(gm.page, fixture);
      fixtures[fixture.key].name = fixture.name;
    }
    assert.ok(fixtures.alpha.buttonId && fixtures.beta.buttonId);
    gm.page.evaluate(() => globalThis.Soundstage.consoleUI.render()).catch(() => {});
    await gm.page.waitForFunction(({ alpha, beta }) => Boolean(document.querySelector(`.ss-sfx-item[data-button-id="${alpha}"]`) && document.querySelector(`.ss-sfx-item[data-button-id="${beta}"]`)), { alpha: fixtures.alpha.buttonId, beta: fixtures.beta.buttonId }, { timeout: 10000 });
    return fixtures;
  });

  await step("connect player in independent context and verify initial catalog visibility", async () => {
    player = await connect(PLAYER_USER);
    const state = await player.page.evaluate(({ alpha, beta }) => ({
      hasConsoleTool: Boolean(document.querySelector('[data-tool="soundstageOpen"]')),
      alphaVisible: Boolean(globalThis.Soundstage.library.getButton(alpha)),
      betaVisible: Boolean(globalThis.Soundstage.library.getButton(beta)),
      isGM: Boolean(game.user?.isGM)
    }), { alpha: fixtures.alpha.buttonId, beta: fixtures.beta.buttonId });
    assert.equal(state.isGM, false);
    assert.equal(state.hasConsoleTool, false);
    assert.equal(state.alphaVisible, true);
    assert.equal(state.betaVisible, true);
    return state;
  });

  await step("locked Live mode hides structural edit affordances and keeps operation available", async () => {
    await setConsoleSize(gm.page, 900, 600);
    const state = await gm.page.evaluate(() => ({
      editUnlocked: globalThis.Soundstage.consoleUI._editUnlocked,
      inspector: Boolean(document.querySelector("#soundstage-console [data-inspector]")),
      editButtons: document.querySelectorAll("#soundstage-console .ss-sfx-edit-btn").length,
      draggable: document.querySelectorAll('#soundstage-console .ss-sfx-item[draggable="true"]').length,
      saveButton: Boolean(document.querySelector('#soundstage-console [data-action="sfxSave"]')),
      triggerButton: Boolean(document.querySelector('#soundstage-console .ss-sfx-btn'))
    }));
    assert.equal(state.editUnlocked, false);
    assert.equal(state.inspector, false);
    assert.equal(state.editButtons, 0);
    assert.equal(state.draggable, 0);
    assert.equal(state.saveButton, false);
    assert.equal(state.triggerButton, true);

    const alphaSel = `.ss-sfx-item[data-button-id="${fixtures.alpha.buttonId}"] .ss-sfx-btn`;
    await gm.page.locator(alphaSel).click();
    await gm.page.waitForFunction(({ id }) => (globalThis.Soundstage.sfxManager.getActiveVoices().filter((v) => v.buttonId === id && v.origin === "collective" && globalThis.Soundstage.audioEngine.getVoice(v.instanceId)?.state === "playing").length >= 1), { id: fixtures.alpha.buttonId });
    await gm.page.locator(alphaSel).click();
    await gm.page.waitForFunction(({ id }) => (globalThis.Soundstage.sfxManager.getActiveVoices().filter((v) => v.buttonId === id && v.origin === "collective" && globalThis.Soundstage.audioEngine.getVoice(v.instanceId)?.state === "playing").length >= 2), { id: fixtures.alpha.buttonId });
    await player.page.waitForFunction(({ id }) => (globalThis.Soundstage.sfxManager.getActiveVoices().filter((v) => v.buttonId === id && v.origin === "collective" && globalThis.Soundstage.audioEngine.getVoice(v.instanceId)?.state === "playing").length >= 2), { id: fixtures.alpha.buttonId });
    const tile = await gm.page.evaluate(({ id }) => {
      const item = document.querySelector(`.ss-sfx-item[data-button-id="${id}"]`);
      return {
        instances: item?.dataset.instances,
        stateText: item?.querySelector(".ss-sfx-state")?.textContent ?? "",
        playingClass: item?.querySelector(".ss-sfx-btn")?.classList.contains("playing") ?? false
      };
    }, { id: fixtures.alpha.buttonId });
    assert.equal(tile.instances, "2");
    assert.ok(tile.stateText.includes("2"), `overlap feedback missing: ${tile.stateText}`);
    assert.equal(tile.playingClass, true);

    // Per-button stop must now be collective across clients.
    await gm.page.locator(`.ss-sfx-stop[data-button-id="${fixtures.alpha.buttonId}"]`).click();
    await gm.page.waitForFunction(() => globalThis.Soundstage.sfxManager.getActiveVoices().length === 0);
    await player.page.waitForFunction(() => globalThis.Soundstage.sfxManager.getActiveVoices().length === 0);
    return { ...state, tile, collectiveStop: { gm: 0, player: 0 } };
  });

  await step("unlock Live edit and create organization group", async () => {
    await gm.page.locator('#soundstage-console [data-action="editUnlock"]').click();
    await gm.page.waitForFunction(() => globalThis.Soundstage.consoleUI._editUnlocked === true && document.querySelector("#soundstage-console .ss-edit-bar"));
    await gm.page.waitForFunction(() => document.querySelectorAll("#soundstage-console .ss-sfx-edit-btn").length >= 2);
    const draggable = await gm.page.locator('#soundstage-console .ss-sfx-item[draggable="true"]').count();
    assert.ok(draggable >= 2, `expected draggable tiles, got ${draggable}`);

    await setInputValue(gm.page, "#soundstage-console [data-ss-group-name]", "RF05 Combat", "input");
    await gm.page.locator('#soundstage-console [data-action="groupCreate"]').click();
    await waitCatalog(gm.page, () => Object.values(game.settings.get("soundstage", "catalog")?.soundboards?.default?.groups ?? {}).some((g) => g.name === "RF05 Combat"));
    const groupId = await gm.page.evaluate(() => Object.values(game.settings.get("soundstage", "catalog").soundboards.default.groups).find((g) => g.name === "RF05 Combat")?.id ?? null);
    assert.ok(groupId, "group id missing");
    fixtures.groupId = groupId;
    return { draggable, groupId };
  });

  await step("personalize button name/icon/image/color/group/tags and propagate to player catalog", async () => {
    const alpha = fixtures.alpha;
    await gm.page.locator(`#soundstage-console .ss-sfx-edit-btn[data-button-id="${alpha.buttonId}"]`).click();
    await gm.page.waitForFunction(({ id }) => Boolean(document.querySelector("#soundstage-console [data-inspector]")) && globalThis.Soundstage.consoleUI._selectedButtonId === id, { id: alpha.buttonId });

    const fixtureConfig = FIXTURES.find((f) => f.key === "alpha");
    await setInputValue(gm.page, "#soundstage-console [data-ss-inspector-label]", fixtureConfig.label, "input");
    await setSelectValue(gm.page, "#soundstage-console [data-ss-inspector-icon]", "fa-burst", "change");
    await setInputValue(gm.page, "#soundstage-console [data-ss-inspector-image]", "icons/svg/aura.svg", "input");
    await gm.page.evaluate(({ color }) => {
      const el = document.querySelector("#soundstage-console [data-ss-inspector-color]");
      el.value = color;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, { color: fixtureConfig.color });
    await setSelectValue(gm.page, "#soundstage-console [data-ss-inspector-group]", fixtures.groupId, "change");
    await setInputValue(gm.page, "#soundstage-console [data-ss-inspector-tags]", "combat, boss", "input");

    await gm.page.locator('#soundstage-console [data-action="sfxSave"]').click();
    await waitCatalog(gm.page, ({ id, label, color, groupId }) => {
      const c = game.settings.get("soundstage", "catalog");
      const b = c?.sfxButtons?.[id];
      const asset = c?.assets?.[b?.assetId];
      return b?.label === label && b?.presentation?.icon === "fa-burst" && b?.presentation?.image === "icons/svg/aura.svg"
        && b?.presentation?.color === color && b?.groupId === groupId && asset?.tags?.includes("combat") && asset?.tags?.includes("boss");
    }, { id: alpha.buttonId, label: fixtureConfig.label, color: fixtureConfig.color, groupId: fixtures.groupId });

    // Player library must receive the catalog edit through updateSetting.
    await player.page.waitForFunction(({ id, label, color }) => {
      const b = globalThis.Soundstage.library.getButton(id);
      return b?.label === label && b?.presentation?.icon === "fa-burst" && b?.presentation?.color === color;
    }, { id: alpha.buttonId, label: fixtureConfig.label, color: fixtureConfig.color }, { timeout: 10000 });
    const playerAssetTags = await player.page.evaluate(({ assetId }) => globalThis.Soundstage.library.getAsset(assetId)?.tags ?? [], { assetId: alpha.assetId });
    assert.ok(playerAssetTags.includes("combat") && playerAssetTags.includes("boss"), `player tags not synced: ${playerAssetTags}`);

    const dom = await gm.page.evaluate(({ id }) => {
      const item = document.querySelector(`.ss-sfx-item[data-button-id="${id}"]`);
      const img = item?.querySelector("img.ss-sfx-image");
      return {
        label: item?.querySelector(".ss-sfx-name")?.textContent ?? "",
        imgSrc: img?.getAttribute("src") ?? null,
        accent: item?.style.getPropertyValue("--ss-btn-color") ?? "",
        selected: item?.classList.contains("selected") ?? false,
        inspectorLabel: document.querySelector("#soundstage-console [data-ss-inspector-label]")?.value ?? ""
      };
    }, { id: alpha.buttonId });
    assert.equal(dom.label, fixtureConfig.label);
    assert.equal(dom.imgSrc, "icons/svg/aura.svg");
    assert.equal(dom.accent.toLowerCase(), fixtureConfig.color);
    assert.equal(dom.selected, true);
    assert.equal(dom.inspectorLabel, fixtureConfig.label);
    return { catalogSyncedToPlayer: true, playerAssetTags, dom };
  });

  await step("GM preview is private, exclusive and never touches player state", async () => {
    const alpha = fixtures.alpha;
    const beta = fixtures.beta;
    await ensureLibraryOpen(gm.page, true);
    const beforePlayer = await snapshot(player.page);
    const beforeGm = await snapshot(gm.page);

    await gm.page.locator(`#soundstage-console [data-action="sfxPreview"][data-asset-id="${beta.assetId}"]`).first().click();
    await gm.page.waitForFunction(() => globalThis.Soundstage.sfxManager.getActiveVoices().some((v) => v.origin === "preview" && globalThis.Soundstage.audioEngine.getVoice(v.instanceId)?.state === "playing"));
    const afterPreviewGm = await snapshot(gm.page);
    const afterPreviewPlayer = await snapshot(player.page);
    results.previewDebug = { beforeGm, beforePlayer, afterPreviewGm, afterPreviewPlayer };
    assert.equal(afterPreviewGm.previewVoices, 1);
    assert.equal(afterPreviewGm.voices, 1);
    assert.equal(afterPreviewPlayer.voices, 0, "player must not hear GM preview");
    assert.equal(afterPreviewPlayer.previewVoices, 0);
    assert.deepEqual(afterPreviewPlayer.gmMixerState, beforePlayer.gmMixerState);
    assert.equal(afterPreviewPlayer.stopEpoch, beforePlayer.stopEpoch);
    const previewTilePlaying = await gm.page.locator("#soundstage-console .ss-sfx-btn.playing").count();
    assert.equal(previewTilePlaying, 0, "preview must not look like collective playback");

    await gm.page.locator(`#soundstage-console [data-action="sfxPreview"][data-button-id="${alpha.buttonId}"]`).first().click();
    await gm.page.waitForFunction(({ id }) => globalThis.Soundstage.sfxManager.getActiveVoices().some((v) => v.origin === "preview" && v.buttonId === id && globalThis.Soundstage.audioEngine.getVoice(v.instanceId)?.state === "playing"), { id: alpha.buttonId });
    const exclusive = await snapshot(gm.page);
    assert.equal(exclusive.previewVoices, 1, "only one preview voice may exist");

    const playerAttempt = await player.page.evaluate(async ({ assetId }) => {
      const result = await globalThis.Soundstage.sfxManager.previewAsset(assetId);
      return { result, voices: globalThis.Soundstage.sfxManager.getActiveVoices().length, engineVoices: globalThis.Soundstage.audioEngine.getActiveVoices().length };
    }, { assetId: beta.assetId });
    assert.equal(playerAttempt.result.success, false);
    assert.equal(playerAttempt.result.error, "Permission denied");
    assert.equal(playerAttempt.voices, 0);
    assert.equal(playerAttempt.engineVoices, 0);

    await gm.page.evaluate(() => globalThis.Soundstage.sfxManager.stopPreview());
    await gm.page.waitForFunction(() => globalThis.Soundstage.sfxManager.getActiveVoices().length === 0);
    assert.equal(beforeGm.stopEpoch, (await snapshot(gm.page)).stopEpoch);
    return { beforePlayerVoices: beforePlayer.voices, afterPreviewGm, afterPreviewPlayer, exclusivePreviewVoices: exclusive.previewVoices, playerAttempt };
  });

  await step("favorites and favorites-only filters for buttons and library assets", async () => {
    const alpha = fixtures.alpha;
    const beta = fixtures.beta;
    await gm.page.locator(`#soundstage-console .ss-sfx-fav[data-button-id="${alpha.buttonId}"]`).click();
    await waitCatalog(gm.page, ({ id }) => (game.settings.get("soundstage", "sfxFavorites") ?? []).includes(id), { id: alpha.buttonId });
    await ensureLibraryOpen(gm.page, true);
    await gm.page.locator(`#soundstage-console [data-action="assetFavorite"][data-asset-id="${beta.assetId}"]`).click();
    await waitCatalog(gm.page, ({ id }) => (game.settings.get("soundstage", "userFavorites") ?? []).includes(id), { id: beta.assetId });

    await gm.page.locator('#soundstage-console [data-action="sfxFavoriteFilter"]').click();
    await gm.page.waitForFunction(({ id }) => {
      const items = [...document.querySelectorAll("#soundstage-console .ss-sfx-item")];
      return items.length === 1 && items[0].dataset.buttonId === id;
    }, { id: alpha.buttonId });
    const favButtonState = await gm.page.evaluate(({ id }) => ({
      active: document.querySelector(`.ss-sfx-fav[data-button-id="${id}"]`)?.classList.contains("active") ?? false,
      pressed: document.querySelector(`.ss-sfx-fav[data-button-id="${id}"]`)?.getAttribute("aria-pressed") ?? null
    }), { id: alpha.buttonId });
    assert.equal(favButtonState.active, true);
    assert.equal(favButtonState.pressed, "true");
    await gm.page.locator('#soundstage-console [data-action="sfxFavoriteFilter"]').click();
    await gm.page.waitForFunction(() => document.querySelectorAll("#soundstage-console .ss-sfx-item").length >= 2);

    await gm.page.locator('#soundstage-console [data-action="assetFavoritesFilter"]').click();
    await gm.page.waitForFunction(({ id }) => {
      const rows = [...document.querySelectorAll("#soundstage-console .ss-asset-row")];
      return rows.length === 1 && rows[0].dataset.assetId === id;
    }, { id: beta.assetId });
    await gm.page.locator('#soundstage-console [data-action="assetFavoritesFilter"]').click();
    await gm.page.waitForFunction(({ id }) => document.querySelectorAll("#soundstage-console .ss-asset-row").length > 1 && Boolean(document.querySelector(`.ss-asset-row[data-asset-id="${id}"]`)), { id: alpha.assetId });

    const persisted = await gm.page.evaluate(({ buttonId, assetId }) => ({
      sfxFavorites: game.settings.get("soundstage", "sfxFavorites") ?? [],
      userFavorites: game.settings.get("soundstage", "userFavorites") ?? [],
      buttonId,
      assetId
    }), { buttonId: alpha.buttonId, assetId: beta.assetId });
    assert.ok(persisted.sfxFavorites.includes(alpha.buttonId));
    assert.ok(persisted.userFavorites.includes(beta.assetId));
    return { favButtonState, persisted };
  });

  await step("search, group filter and tag filter organize buttons and library", async () => {
    const alpha = fixtures.alpha;
    const fixtureConfig = FIXTURES.find((f) => f.key === "alpha");

    await setInputValue(gm.page, "#soundstage-console [data-ss-button-search]", "RF05 Alpha", "change");
    await gm.page.waitForFunction(({ id }) => {
      const items = [...document.querySelectorAll("#soundstage-console .ss-sfx-item")];
      return items.length === 1 && items[0].dataset.buttonId === id;
    }, { id: alpha.buttonId });
    await setInputValue(gm.page, "#soundstage-console [data-ss-button-search]", "", "change");
    await gm.page.waitForFunction(() => document.querySelectorAll("#soundstage-console .ss-sfx-item").length >= 2);

    await setSelectValue(gm.page, "#soundstage-console [data-ss-group-filter]", fixtures.groupId, "change");
    await gm.page.waitForFunction(({ id }) => {
      const items = [...document.querySelectorAll("#soundstage-console .ss-sfx-item")];
      return items.length === 1 && items[0].dataset.buttonId === id;
    }, { id: alpha.buttonId });
    await setSelectValue(gm.page, "#soundstage-console [data-ss-group-filter]", "", "change");
    await gm.page.waitForFunction(() => document.querySelectorAll("#soundstage-console .ss-sfx-item").length >= 2);

    await ensureLibraryOpen(gm.page, true);
    await setSelectValue(gm.page, "#soundstage-console [data-ss-tag-filter]", "combat", "change");
    await gm.page.waitForFunction(({ assetId }) => {
      const rows = [...document.querySelectorAll("#soundstage-console .ss-asset-row")];
      return rows.length === 1 && rows[0].dataset.assetId === assetId;
    }, { assetId: alpha.assetId });
    const tagBadge = await gm.page.evaluate(({ assetId }) => document.querySelector(`.ss-asset-row[data-asset-id="${assetId}"] .ss-asset-tag`)?.textContent ?? "", { assetId: alpha.assetId });
    assert.ok(tagBadge.includes("combat") && tagBadge.includes("boss"));
    await setSelectValue(gm.page, "#soundstage-console [data-ss-tag-filter]", "", "change");
    await gm.page.waitForFunction(() => document.querySelectorAll("#soundstage-console .ss-asset-row").length > 1);
    return { filterLabel: fixtureConfig.label, tagBadge };
  });

  await step("Drag & Drop and keyboard move reorder buttons and persist the board order", async () => {
    const before = await snapshot(gm.page);
    assert.ok(before.buttonIds.length >= 2);
    const firstId = before.buttonIds[0];
    const secondId = before.buttonIds[1];

    // Drag the second tile onto the left half of the first tile (drop before).
    const source = gm.page.locator(`.ss-sfx-item[data-button-id="${secondId}"]`);
    const target = gm.page.locator(`.ss-sfx-item[data-button-id="${firstId}"]`);
    const targetBox = await target.boundingBox();
    await source.dragTo(target, { targetPosition: { x: Math.max(8, targetBox.width * 0.15), y: targetBox.height / 2 } });
    await waitCatalog(gm.page, ({ secondId, firstId }) => {
      const order = game.settings.get("soundstage", "catalog")?.soundboards?.default?.buttonIds ?? [];
      return order[0] === secondId && order[1] === firstId;
    }, { secondId, firstId });
    const afterDrag = await snapshot(gm.page);
    assert.equal(afterDrag.buttonIds[0], secondId);
    assert.equal(afterDrag.buttonIds.length, before.buttonIds.length);
    assert.deepEqual(new Set(afterDrag.buttonIds), new Set(before.buttonIds));
    const domOrder = await gm.page.evaluate(() => [...document.querySelectorAll("#soundstage-console .ss-sfx-item")].map((el) => el.dataset.buttonId));
    assert.deepEqual(domOrder.slice(0, 2), [secondId, firstId]);

    // Keyboard-accessible alternative: select the first button and move it later.
    await gm.page.locator(`#soundstage-console .ss-sfx-edit-btn[data-button-id="${secondId}"]`).click();
    await gm.page.waitForFunction(({ id }) => globalThis.Soundstage.consoleUI._selectedButtonId === id && Boolean(document.querySelector("#soundstage-console [data-inspector]")), { id: secondId });
    await gm.page.locator('#soundstage-console [data-action="sfxMove"][data-direction="down"]').click();
    await waitCatalog(gm.page, ({ secondId, firstId }) => {
      const order = game.settings.get("soundstage", "catalog")?.soundboards?.default?.buttonIds ?? [];
      return order[0] === firstId && order[1] === secondId;
    }, { secondId, firstId });
    const afterMove = await snapshot(gm.page);
    assert.deepEqual(afterMove.buttonIds.slice(0, 2), [firstId, secondId]);
    return { before: before.buttonIds, afterDrag: afterDrag.buttonIds, afterMove: afterMove.buttonIds, domOrder: domOrder.slice(0, 2) };
  });

  await step("removing buttons/assets respects references and never deletes physical files", async () => {
    const alpha = fixtures.alpha;
    const beta = fixtures.beta;
    await ensureLibraryOpen(gm.page, true);
    const betaLocator = await gm.page.evaluate(({ assetId }) => game.settings.get("soundstage", "catalog").assets[assetId]?.locator ?? null, { assetId: beta.assetId });
    const headOk = async (locator) => gm.page.evaluate(async (loc) => {
      try {
        const url = new URL(loc.startsWith("/") ? loc : `/${loc}`, location.origin).href;
        const response = await fetch(url, { method: "HEAD" });
        return response.ok;
      } catch (error) {
        return false;
      }
    }, locator);
    const fileBefore = betaLocator ? await headOk(betaLocator) : null;

    // Referenced asset deletion is blocked and the asset stays in the catalog.
    await gm.page.locator(`#soundstage-console [data-action="assetDelete"][data-asset-id="${alpha.assetId}"]`).click();
    await gm.page.waitForTimeout(400);
    const stillReferenced = await gm.page.evaluate(({ assetId }) => Boolean(game.settings.get("soundstage", "catalog").assets[assetId]), { assetId: alpha.assetId });
    assert.equal(stillReferenced, true);

    // Remove beta button through Inspector; asset and physical file must remain.
    await gm.page.locator(`#soundstage-console .ss-sfx-edit-btn[data-button-id="${beta.buttonId}"]`).click();
    await gm.page.waitForFunction(({ id }) => globalThis.Soundstage.consoleUI._selectedButtonId === id && Boolean(document.querySelector("#soundstage-console [data-inspector]")), { id: beta.buttonId });
    await gm.page.locator('#soundstage-console [data-action="sfxDelete"]').click();
    await waitCatalog(gm.page, ({ buttonId, assetId }) => {
      const c = game.settings.get("soundstage", "catalog");
      return !c.sfxButtons?.[buttonId] && Boolean(c.assets?.[assetId]);
    }, { buttonId: beta.buttonId, assetId: beta.assetId });
    const fileAfterButton = betaLocator ? await headOk(betaLocator) : null;

    // Now beta asset has no references: logical removal succeeds; physical file stays.
    await ensureLibraryOpen(gm.page, true);
    await gm.page.locator(`#soundstage-console [data-action="assetDelete"][data-asset-id="${beta.assetId}"]`).click();
    await waitCatalog(gm.page, ({ assetId, buttonId }) => {
      const c = game.settings.get("soundstage", "catalog");
      return !c.assets?.[assetId] && Boolean(c.sfxButtons?.[buttonId]);
    }, { assetId: beta.assetId, buttonId: alpha.buttonId });
    const fileAfterAsset = betaLocator ? await headOk(betaLocator) : null;

    if (betaLocator) {
      assert.equal(fileBefore, true, "fixture file must exist before removal");
      assert.equal(fileAfterButton, true, "button removal must not delete the audio file");
      assert.equal(fileAfterAsset, true, "logical asset removal must not delete the audio file");
    }
    await player.page.waitForFunction(({ assetId, buttonId }) => (
      !globalThis.Soundstage.library.getAsset(assetId) && !globalThis.Soundstage.library.getButton(buttonId)
    ), { assetId: beta.assetId, buttonId: beta.buttonId }, { timeout: 10000 });
    const syncPlayer = await player.page.evaluate(({ assetId, buttonId }) => ({
      assetRemoved: !globalThis.Soundstage.library.getAsset(assetId),
      buttonRemoved: !globalThis.Soundstage.library.getButton(buttonId)
    }), { assetId: beta.assetId, buttonId: beta.buttonId });
    return { stillReferenced, betaLocator, fileBefore, fileAfterButton, fileAfterAsset, syncPlayer };
  });

  await step("reload persists personalization/order/favorites and edit unlocks only explicitly", async () => {
    const alpha = fixtures.alpha;
    const beforeReload = await snapshot(gm.page);
    const expectedOrder = [...beforeReload.buttonIds];

    await gm.page.reload({ waitUntil: "domcontentloaded" });
    await waitReady(gm.page);
    await waitSoundstage(gm.page);
    await gm.page.waitForFunction(() => Boolean(globalThis.Soundstage?.sessionTransport?._registered), null, { timeout: 20000 });
    await openConsole(gm.page);
    await setConsoleSize(gm.page, 900, 600);
    await ensureLibraryOpen(gm.page, false);

    const lockedAfterReload = await gm.page.evaluate(() => ({
      editUnlocked: globalThis.Soundstage.consoleUI._editUnlocked,
      inspector: Boolean(document.querySelector("#soundstage-console [data-inspector]")),
      draggable: document.querySelectorAll('#soundstage-console .ss-sfx-item[draggable="true"]').length
    }));
    assert.equal(lockedAfterReload.editUnlocked, false);
    assert.equal(lockedAfterReload.inspector, false);
    assert.equal(lockedAfterReload.draggable, 0);

    const persisted = await gm.page.evaluate(({ id, assetId }) => {
      const catalog = game.settings.get("soundstage", "catalog");
      const button = catalog.sfxButtons[id];
      const asset = catalog.assets[assetId];
      const item = document.querySelector(`.ss-sfx-item[data-button-id="${id}"]`);
      return {
        buttonLabel: button?.label,
        presentation: button?.presentation,
        groupId: button?.groupId,
        tags: asset?.tags,
        order: catalog.soundboards.default.buttonIds,
        favButtons: game.settings.get("soundstage", "sfxFavorites") ?? [],
        favAssets: game.settings.get("soundstage", "userFavorites") ?? [],
        domLabel: item?.querySelector(".ss-sfx-name")?.textContent ?? "",
        domImage: item?.querySelector("img.ss-sfx-image")?.getAttribute("src") ?? null,
        domAccent: item?.style.getPropertyValue("--ss-btn-color") ?? "",
        domFavorite: item?.querySelector(".ss-sfx-fav")?.classList.contains("active") ?? false
      };
    }, { id: alpha.buttonId, assetId: alpha.assetId });
    const fixtureConfig = FIXTURES.find((f) => f.key === "alpha");
    assert.equal(persisted.buttonLabel, fixtureConfig.label);
    assert.equal(persisted.presentation.icon, "fa-burst");
    assert.equal(persisted.presentation.image, "icons/svg/aura.svg");
    assert.equal(persisted.presentation.color, fixtureConfig.color);
    assert.equal(persisted.groupId, fixtures.groupId);
    assert.ok(persisted.tags.includes("combat") && persisted.tags.includes("boss"));
    assert.deepEqual(persisted.order, expectedOrder);
    assert.ok(persisted.favButtons.includes(alpha.buttonId));
    assert.ok(persisted.favAssets.includes(fixtures.beta.assetId));
    assert.equal(persisted.domLabel, fixtureConfig.label);
    assert.equal(persisted.domImage, "icons/svg/aura.svg");
    assert.equal(persisted.domAccent.toLowerCase(), fixtureConfig.color);
    assert.equal(persisted.domFavorite, true);
    results.persistence = { lockedAfterReload, persisted: { ...persisted, presentation: persisted.presentation } };
  });

  await step("capture operation and editing screenshots (900x600 and 720x520)", async () => {
    const alpha = fixtures.alpha;
    // Operation screenshot (locked Live with personalized tile and overlap feedback).
    await gm.page.locator(`.ss-sfx-item[data-button-id="${alpha.buttonId}"] .ss-sfx-btn`).click();
    await gm.page.waitForFunction(({ id }) => (globalThis.Soundstage.sfxManager.getActiveVoices().filter((v) => v.buttonId === id && v.origin === "collective" && globalThis.Soundstage.audioEngine.getVoice(v.instanceId)?.state === "playing").length >= 1), { id: alpha.buttonId });
    await gm.page.locator(`.ss-sfx-item[data-button-id="${alpha.buttonId}"] .ss-sfx-btn`).click();
    await gm.page.waitForFunction(({ id }) => (globalThis.Soundstage.sfxManager.getActiveVoices().filter((v) => v.buttonId === id && v.origin === "collective" && globalThis.Soundstage.audioEngine.getVoice(v.instanceId)?.state === "playing").length >= 2), { id: alpha.buttonId });
    await shot(gm.page, "rf05-operation-900x600.png");
    await gm.page.locator(`.ss-sfx-stop[data-button-id="${alpha.buttonId}"]`).click();
    await gm.page.waitForFunction(() => globalThis.Soundstage.sfxManager.getActiveVoices().length === 0);

    // Edit screenshot with Inspector + library open.
    await gm.page.locator('#soundstage-console [data-action="editUnlock"]').click();
    await gm.page.waitForFunction(() => globalThis.Soundstage.consoleUI._editUnlocked === true);
    await gm.page.locator(`#soundstage-console .ss-sfx-edit-btn[data-button-id="${alpha.buttonId}"]`).click();
    await gm.page.waitForFunction(({ id }) => globalThis.Soundstage.consoleUI._selectedButtonId === id && Boolean(document.querySelector("#soundstage-console [data-inspector]")), { id: alpha.buttonId });
    await ensureLibraryOpen(gm.page, true);
    await setConsoleSize(gm.page, 900, 600);
    await shot(gm.page, "rf05-edit-inspector-900x600.png");

    await setConsoleSize(gm.page, 720, 520);
    const layout720 = await gm.page.evaluate(() => {
      const win = document.querySelector("#soundstage-console");
      const wrapper = win.querySelector(".soundstage-console");
      const inspector = win.querySelector(".ss-inspector");
      const actions = win.querySelector(".ss-inspector-actions");
      return {
        inspectorVisible: Boolean(inspector && inspector.getBoundingClientRect().height > 0),
        actionsVisible: Boolean(actions && actions.getBoundingClientRect().height > 0),
        overflow: {
          document: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          application: win.scrollWidth > win.clientWidth,
          wrapper: wrapper.scrollWidth > wrapper.clientWidth
        }
      };
    });
    assert.equal(layout720.inspectorVisible, true);
    assert.equal(layout720.actionsVisible, true);
    assert.equal(layout720.overflow.document, false);
    assert.equal(layout720.overflow.application, false);
    assert.equal(layout720.overflow.wrapper, false);
    await shot(gm.page, "rf05-edit-720x520.png");
    await setConsoleSize(gm.page, 900, 600);
    return { layout720, shots: results.shots.slice() };
  });
} catch (error) {
  results.failure = error.message;
} finally {
  try {
    if (gm?.page) {
      await gm.page.evaluate(async () => {
        await globalThis.Soundstage?.sfxManager?.stopPreview?.();
        await globalThis.Soundstage?.sfxManager?.stopAll?.();
      }).catch(() => {});
      if (originalCatalog) {
        await gm.page.evaluate(async (snapshot) => {
          await game.settings.set("soundstage", "catalog", snapshot);
        }, originalCatalog).catch(() => {});
      }
      if (originalFavorites) {
        await gm.page.evaluate(async (value) => { await game.settings.set("soundstage", "userFavorites", value); }, originalFavorites).catch(() => {});
      }
      if (originalSfxFavorites) {
        await gm.page.evaluate(async (value) => { await game.settings.set("soundstage", "sfxFavorites", value); }, originalSfxFavorites).catch(() => {});
      }
      if (originalLayout) {
        await gm.page.evaluate(async (value) => { await game.settings.set("soundstage", "userLayout", value); }, originalLayout).catch(() => {});
      }
    }
    if (player?.page) {
      await player.page.evaluate(async () => { await globalThis.Soundstage?.sfxManager?.stopAll?.(); }).catch(() => {});
    }
  } catch (error) {
    results.cleanupError = error.message;
  }
  results.errors = [...new Set([...(gm?.errors ?? []), ...(player?.errors ?? [])])];
  results.finishedAt = new Date().toISOString();
  results.stepsSummary = {
    total: results.steps.length,
    passed: results.steps.filter((s) => s.ok).length,
    failed: results.steps.filter((s) => !s.ok).length
  };
  await browser.close().catch(() => {});
  console.log(JSON.stringify(results, null, 2));
  if (results.failure || results.errors.length) process.exitCode = 1;
}
