#!/usr/bin/env node
/**
 * Soundstage RF06 — Ambience channel complete (reusable E2E, GM + Player contexts).
 *
 * Covers layer creation from library, Ambient Mix CRUD/edit/save with Edit Mode gating,
 * simultaneous loops, per-layer toggle/fluid gain, shared-layer preservation, rapid mix
 * switches, Stop All during transitions, late join/reconnect, GM-only exclusive preview,
 * unauthorized command rejection, temporary operational changes with explicit save,
 * compact monitor control, reload persistence and screenshot capture.
 *
 * Run:  node tests/e2e/soundstage.rf06.mjs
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
  { key: "rain", name: "ss-rf06-rain", seconds: 4, freq: 220 },
  { key: "wind", name: "ss-rf06-wind", seconds: 4, freq: 330 },
  { key: "fire", name: "ss-rf06-fire", seconds: 4, freq: 440 }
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

function writeWav(filePath, seconds, freq, sampleRate = 8000) {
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
    const env = Math.min(1, i / 200, (samples - i) / 200);
    const value = Math.sin((2 * Math.PI * freq * i) / sampleRate) * 0.3 * env;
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
  await page.waitForTimeout(250);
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

async function setRangeValue(page, selector, value, events = ["input", "change"]) {
  await page.evaluate(({ selector, value, events }) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error(`missing input ${selector}`);
    el.value = value;
    for (const name of events) el.dispatchEvent(new Event(name, { bubbles: true }));
  }, { selector, value, events });
}

async function setTextInput(page, selector, value) {
  await page.evaluate(({ selector, value }) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error(`missing input ${selector}`);
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, { selector, value });
}

async function ambienceSnapshot(page) {
  return page.evaluate(() => {
    const ss = globalThis.Soundstage;
    const state = ss.sessionCoordinator.getSessionState();
    const voices = ss.audioEngine.getActiveVoices();
    const cat = game.settings.get("soundstage", "catalog") ?? {};
    return {
      layerState: JSON.parse(JSON.stringify(state?.layerState ?? {})),
      stopEpoch: Number(state?.stopEpoch) || 0,
      suspended: Boolean(state?.suspended),
      active: ss.ambienceManager.getActiveLayers().map((l) => ({
        layerId: l.layerId, instanceId: l.instanceId, gain: l.gain, state: l.state
      })),
      ambienceVoices: voices.filter((v) => v.channel === "ambience").map((v) => ({
        instanceId: v.instanceId,
        assetId: v.assetId,
        origin: v.origin,
        isPreview: Boolean(v.isPreview),
        loop: Boolean(v.loop),
        state: v.state,
        baseGain: v.baseGain,
        soundLoop: v.sound?.loop ?? null,
        playing: Boolean(v.sound?.playing)
      })),
      previewVoices: voices.filter((v) => v.channel === "ambience" && v.origin === "preview").length,
      managerStates: ss.ambienceManager.getLayerStates(),
      catalog: {
        layers: JSON.parse(JSON.stringify(cat.ambientLayers ?? {})),
        mixes: JSON.parse(JSON.stringify(cat.ambientMixes ?? {}))
      }
    };
  });
}

async function waitLayers(page, expectedIds, timeout = 12000) {
  await page.waitForFunction((ids) => {
    const states = globalThis.Soundstage?.ambienceManager?.getLayerStates?.() ?? {};
    const activeIds = Object.values(states)
      .filter((s) => s.active && ["playing", "transitioning"].includes(s.state))
      .map((s) => s.layerId)
      .sort();
    return JSON.stringify(activeIds) === JSON.stringify([...ids].sort());
  }, expectedIds, { timeout });
}

async function waitCatalog(page, predicate, arg, timeout = 8000) {
  await page.waitForFunction(predicate, arg, { timeout });
}

async function ensureFixtureAssets(gmPage) {
  const payloads = FIXTURES.map((fixture) => ({
    ...fixture,
    bytes: writeWav(path.join(tmpdir(), `${fixture.name}.wav`), fixture.seconds, fixture.freq).toString("base64")
  }));
  return gmPage.evaluate(async (specs) => {
    const catalog = () => game.settings.get("soundstage", "catalog") ?? {};
    const out = {};
    for (const spec of specs) {
      let asset = Object.values(catalog().assets ?? {}).find((a) => a.name === spec.name);
      if (!asset) {
        const u8 = Uint8Array.from(atob(spec.bytes), (c) => c.charCodeAt(0));
        const file = new File([u8], `${spec.name}.wav`, { type: "audio/wav" });
        await globalThis.Soundstage.importManager.importFiles([file]);
        asset = Object.values(catalog().assets ?? {}).find((a) => a.name === spec.name);
      }
      if (!asset) throw new Error(`fixture import failed: ${spec.name}`);
      out[spec.key] = { assetId: asset.id, name: spec.name };
    }
    return out;
  }, payloads);
}


async function addLayerFromLibrary(page, assetId) {
  await ensureLibraryOpen(page, true);
  const button = page.locator(`#soundstage-console [data-action="ambienceLayerAdd"][data-asset-id="${assetId}"]`).first();
  await button.waitFor({ state: "visible", timeout: 8000 });
  await button.click();
  await waitCatalog(page, (assetId) => Object.values(game.settings.get("soundstage", "catalog")?.ambientLayers ?? {}).some((l) => l.assetId === assetId), assetId);
  return page.evaluate((assetId) => Object.values(game.settings.get("soundstage", "catalog").ambientLayers).find((l) => l.assetId === assetId).id, assetId);
}

async function createMixViaUi(page, name) {
  await page.waitForFunction(() => Boolean(
    document.querySelector("#soundstage-console [data-ss-amb-new-mix]")
    && document.querySelector('#soundstage-console [data-action="ambienceMixCreate"]')
  ), null, { timeout: 8000 });
  await page.evaluate((name) => {
    const input = document.querySelector("#soundstage-console [data-ss-amb-new-mix]");
    const button = document.querySelector('#soundstage-console [data-action="ambienceMixCreate"]');
    input.value = name;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    button.click();
  }, name);
  await waitCatalog(page, (name) => Object.values(game.settings.get("soundstage", "catalog")?.ambientMixes ?? {}).some((m) => m.name === name), name);
  return page.evaluate((name) => Object.values(game.settings.get("soundstage", "catalog").ambientMixes).find((m) => m.name === name).id, name);
}

async function selectMix(page, mixId) {
  await page.locator('#soundstage-console select[data-action="ambienceMixChange"]').selectOption(mixId);
  await page.waitForFunction((mixId) => globalThis.Soundstage.sessionCoordinator.getSessionState()?.layerState?.activeMixId === mixId, mixId, { timeout: 8000 });
  await page.waitForTimeout(200);
}

async function addMixLinkViaUi(page, mixId, layerId) {
  const button = page.locator(`#soundstage-console .ss-amb-row[data-layer-id="${layerId}"] [data-action="ambienceLinkAdd"]`).first();
  await button.waitFor({ state: "visible", timeout: 8000 });
  await button.click();
  await waitCatalog(page, ({ mixId, layerId }) => Boolean(game.settings.get("soundstage", "catalog")?.ambientMixes?.[mixId]?.links?.[layerId]), { mixId, layerId });
  await page.waitForTimeout(150);
}

async function toggleLayerViaUi(page, layerId) {
  const button = page.locator(`#soundstage-console .ss-amb-row[data-layer-id="${layerId}"] [data-action="ambienceToggle"]`).first();
  await button.waitFor({ state: "visible", timeout: 8000 });
  await button.click();
  await page.waitForTimeout(150);
}

async function saveMixViaUi(page, mixId, expectedLinks = null) {
  await page.locator('#soundstage-console [data-action="ambienceMixSave"]').click();
  await page.waitForTimeout(250);
  if (expectedLinks) {
    await waitCatalog(page, ({ mixId, expectedLinks }) => {
      const mix = game.settings.get("soundstage", "catalog")?.ambientMixes?.[mixId];
      return Boolean(mix?.links) && Object.entries(expectedLinks).every(([id, active]) => Boolean(mix.links[id]?.active) === active);
    }, { mixId, expectedLinks });
  }
}


async function waitEngineAmbience(page, expectedAssetIds, timeout = 15000) {
  await page.waitForFunction((assetIds) => {
    const voices = globalThis.Soundstage.audioEngine.getActiveVoices()
      .filter((v) => v.channel === "ambience" && v.origin === "collective" && v.state === "playing");
    if (voices.length !== assetIds.length) return false;
    return assetIds.every((id) => voices.some((v) => v.assetId === id));
  }, expectedAssetIds, { timeout });
}

let gm;
let player;
let originalCatalog = null;
let originalLayout = null;
let originalPolicy = null;
const fixtures = {};
const layers = {};
const mixIds = {};
results.ambience = { engine: "observed", audibility: "not physically measured" };

try {
  await step("connect GM and snapshot dev catalog/settings for cleanup", async () => {
    gm = await connect(GM_USER);
    await openConsole(gm.page);
    // Remove leftovers of an interrupted previous RF06 run (strictly fixture-prefixed entries only).
    const cleaned = await gm.page.evaluate(async () => {
      const catalog = game.settings.get("soundstage", "catalog");
      if (!catalog) return { changed: false, removedAssets: 0 };
      const fixtureAssetIds = new Set(Object.values(catalog.assets ?? {})
        .filter((asset) => String(asset?.name ?? "").startsWith("ss-rf06-"))
        .map((asset) => asset.id));
      let changed = false;
      for (const [id, mix] of Object.entries(catalog.ambientMixes ?? {})) {
        if (String(mix?.name ?? "").startsWith("RF06 ")) {
          delete catalog.ambientMixes[id];
          changed = true;
        }
      }
      for (const [id, layer] of Object.entries(catalog.ambientLayers ?? {})) {
        if (fixtureAssetIds.has(layer.assetId) || String(layer?.name ?? "").startsWith("ss-rf06-")) {
          delete catalog.ambientLayers[id];
          changed = true;
        }
      }
      for (const id of fixtureAssetIds) {
        delete catalog.assets[id];
        changed = true;
      }
      if (changed) {
        catalog.revision = (Number(catalog.revision) || 0) + 1;
        await game.settings.set("soundstage", "catalog", catalog);
      }
      return { changed, removedAssets: fixtureAssetIds.size };
    });
    await gm.page.waitForTimeout(200);
    originalCatalog = await gm.page.evaluate(() => game.settings.get("soundstage", "catalog"));
    originalLayout = await gm.page.evaluate(() => game.settings.get("soundstage", "userLayout"));
    originalPolicy = await gm.page.evaluate(() => game.settings.get("soundstage", "permissionPolicy"));
    assert.ok(originalCatalog?.assets, "catalog unavailable");
    return {
      build: await gm.page.evaluate(() => game.release?.build),
      world: await gm.page.evaluate(() => game.world?.id),
      revision: originalCatalog.revision,
      cleaned
    };
  });

  await step("import synthetic fixtures, inspect Ambience UI, unlock Edit Mode and create layers from library", async () => {
    await setConsoleSize(gm.page, 900, 600);
    await gm.page.locator('#soundstage-console [data-action="tabChange"][data-tab="ambience"]').click();
    await gm.page.waitForFunction(() => globalThis.Soundstage.consoleUI.activeTab === "ambience");
    Object.assign(fixtures, await ensureFixtureAssets(gm.page));
    await gm.page.evaluate(() => globalThis.Soundstage.consoleUI.render({ force: true }));
    await gm.page.waitForTimeout(250);

    const uiBefore = await gm.page.evaluate(() => ({
      tab: document.querySelector('#soundstage-console .ss-tab-panel[data-tab-panel="ambience"]')?.hidden === false,
      mixSelect: Boolean(document.querySelector('#soundstage-console select[data-action="ambienceMixChange"]')),
      transition: Boolean(document.querySelector("#soundstage-console [data-ss-amb-transition]")),
      editControls: document.querySelectorAll('#soundstage-console [data-action="ambienceMixCreate"]').length,
      accent: getComputedStyle(document.querySelector('#soundstage-console .ss-tab-panel[data-tab-panel="ambience"]')).getPropertyValue("--ss-accent").trim()
    }));
    assert.equal(uiBefore.tab, true);
    assert.equal(uiBefore.mixSelect, true);
    assert.equal(uiBefore.transition, true);
    assert.equal(uiBefore.editControls, 0, "structural mix editing must stay hidden while Edit Mode is locked");
    assert.equal(uiBefore.accent.toLowerCase(), "#38cdbb");

    await gm.page.locator('#soundstage-console [data-action="editUnlock"]').click();
    await gm.page.waitForFunction(() => globalThis.Soundstage.consoleUI._editUnlocked === true);
    await gm.page.waitForFunction(() => Boolean(document.querySelector('#soundstage-console [data-action="ambienceMixCreate"]')));
    await ensureLibraryOpen(gm.page, true);

    for (const key of ["rain", "wind", "fire"]) {
      layers[key] = await addLayerFromLibrary(gm.page, fixtures[key].assetId);
    }
    await gm.page.waitForFunction(() => document.querySelectorAll("#soundstage-console .ss-amb-row").length >= 3);
    await ensureLibraryOpen(gm.page, false);
    return { uiBefore, layers };
  });

  await step("connect player and create/edit/save two Ambient Mixes through the interface", async () => {
    player = await connect(PLAYER_USER);
    await waitCatalog(player.page, ({ layers }) => Object.values(layers).every((id) => Boolean(game.settings.get("soundstage", "catalog")?.ambientLayers?.[id])), { layers });

    mixIds.storm = await createMixViaUi(gm.page, "RF06 Storm");
    await selectMix(gm.page, mixIds.storm);
    await addMixLinkViaUi(gm.page, mixIds.storm, layers.rain);
    await addMixLinkViaUi(gm.page, mixIds.storm, layers.wind);
    await toggleLayerViaUi(gm.page, layers.rain);
    await toggleLayerViaUi(gm.page, layers.wind);
    await waitLayers(gm.page, [layers.rain, layers.wind]);
    await waitLayers(player.page, [layers.rain, layers.wind]);
    await saveMixViaUi(gm.page, mixIds.storm, { [layers.rain]: true, [layers.wind]: true });

    mixIds.camp = await createMixViaUi(gm.page, "RF06 Camp");
    await selectMix(gm.page, mixIds.camp);
    await waitLayers(gm.page, []);
    await addMixLinkViaUi(gm.page, mixIds.camp, layers.rain);
    await addMixLinkViaUi(gm.page, mixIds.camp, layers.fire);
    await toggleLayerViaUi(gm.page, layers.rain);
    await toggleLayerViaUi(gm.page, layers.fire);
    await waitLayers(gm.page, [layers.rain, layers.fire]);
    await waitLayers(player.page, [layers.rain, layers.fire]);
    await saveMixViaUi(gm.page, mixIds.camp, { [layers.rain]: true, [layers.fire]: true });

    await waitCatalog(player.page, ({ storm, camp }) => {
      const mixes = game.settings.get("soundstage", "catalog")?.ambientMixes ?? {};
      return Boolean(mixes[storm]) && Boolean(mixes[camp]);
    }, { storm: mixIds.storm, camp: mixIds.camp });

    const saved = await ambienceSnapshot(gm.page);
    assert.equal(saved.catalog.mixes[mixIds.storm].links[layers.rain].active, true);
    assert.equal(saved.catalog.mixes[mixIds.storm].links[layers.wind].active, true);
    assert.equal(saved.catalog.mixes[mixIds.camp].links[layers.fire].active, true);
    assert.equal(saved.catalog.mixes[mixIds.camp].links[layers.wind], undefined);
    return { mixIds, savedLinks: {
      storm: Object.keys(saved.catalog.mixes[mixIds.storm].links),
      camp: Object.keys(saved.catalog.mixes[mixIds.camp].links)
    } };
  });


  await step("mixes play simultaneous loops, preserve shared layers and stay synced on both clients", async () => {
    await setRangeValue(gm.page, "#soundstage-console [data-ss-amb-transition]", "0.6");
    await gm.page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.layerState?.transitionMs === 600);
    await player.page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.layerState?.transitionMs === 600);

    await selectMix(gm.page, mixIds.storm);
    await waitLayers(gm.page, [layers.rain, layers.wind]);
    await waitLayers(player.page, [layers.rain, layers.wind]);
    const stormAssets = [fixtures.rain.assetId, fixtures.wind.assetId];
    await waitEngineAmbience(gm.page, stormAssets);
    await waitEngineAmbience(player.page, stormAssets);
    const stormGm = await ambienceSnapshot(gm.page);
    const stormPlayer = await ambienceSnapshot(player.page);
    for (const snap of [stormGm, stormPlayer]) {
      assert.equal(snap.ambienceVoices.length, 2);
      assert.ok(snap.ambienceVoices.every((v) => v.loop && v.soundLoop && v.origin === "collective" && v.playing));
    }
    const gmRain = stormGm.active.find((l) => l.layerId === layers.rain).instanceId;
    const playerRain = stormPlayer.active.find((l) => l.layerId === layers.rain).instanceId;

    await selectMix(gm.page, mixIds.camp);
    await waitLayers(gm.page, [layers.rain, layers.fire]);
    await waitLayers(player.page, [layers.rain, layers.fire]);
    const campAssets = [fixtures.rain.assetId, fixtures.fire.assetId];
    await waitEngineAmbience(gm.page, campAssets);
    await waitEngineAmbience(player.page, campAssets);
    const campGm = await ambienceSnapshot(gm.page);
    const campPlayer = await ambienceSnapshot(player.page);
    assert.equal(campGm.active.find((l) => l.layerId === layers.rain).instanceId, gmRain, "shared layer keeps GM voice");
    assert.equal(campPlayer.active.find((l) => l.layerId === layers.rain).instanceId, playerRain, "shared layer keeps player voice");
    assert.equal(campGm.ambienceVoices.some((v) => v.assetId === fixtures.wind.assetId), false, "removed layer stops on GM");
    assert.equal(campPlayer.ambienceVoices.some((v) => v.assetId === fixtures.wind.assetId), false, "removed layer stops on player");
    return { gmRain, playerRain, stormActive: stormGm.active.map((l) => l.layerId), campActive: campGm.active.map((l) => l.layerId) };
  });

  await step("individual layer toggle and fluid gain update both clients without restarting shared voices", async () => {
    const before = await ambienceSnapshot(gm.page);
    const rainBefore = before.active.find((l) => l.layerId === layers.rain).instanceId;
    const fireBefore = before.active.find((l) => l.layerId === layers.fire).instanceId;

    await toggleLayerViaUi(gm.page, layers.rain);
    await waitLayers(gm.page, [layers.fire]);
    await waitLayers(player.page, [layers.fire]);
    await waitEngineAmbience(gm.page, [fixtures.fire.assetId]);
    await waitEngineAmbience(player.page, [fixtures.fire.assetId]);
    const afterOff = await ambienceSnapshot(gm.page);
    assert.equal(afterOff.active.find((l) => l.layerId === layers.fire).instanceId, fireBefore);

    await toggleLayerViaUi(gm.page, layers.rain);
    await waitLayers(gm.page, [layers.rain, layers.fire]);
    await waitLayers(player.page, [layers.rain, layers.fire]);
    await waitEngineAmbience(gm.page, [fixtures.rain.assetId, fixtures.fire.assetId]);
    await waitEngineAmbience(player.page, [fixtures.rain.assetId, fixtures.fire.assetId]);
    const reenabled = await ambienceSnapshot(gm.page);
    const rainReenabled = reenabled.active.find((l) => l.layerId === layers.rain).instanceId;
    assert.notEqual(rainReenabled, rainBefore, "re-enabling creates a fresh voice");

    const selector = `#soundstage-console .ss-amb-row[data-layer-id="${layers.rain}"] [data-action="ambienceGain"]`;
    await gm.page.evaluate((selector) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error("missing ambience gain slider");
      for (const value of [0.95, 0.8, 0.65, 0.55, 0.42, 0.35]) {
        el.value = String(value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, selector);
    await gm.page.waitForFunction((id) => {
      const entry = globalThis.Soundstage.sessionCoordinator.getSessionState()?.layerState?.[id];
      return entry && Math.abs(Number(entry.gain) - 0.35) < 0.001;
    }, layers.rain);
    await player.page.waitForFunction((id) => {
      const entry = globalThis.Soundstage.sessionCoordinator.getSessionState()?.layerState?.[id];
      return entry && Math.abs(Number(entry.gain) - 0.35) < 0.001;
    }, layers.rain);
    await gm.page.waitForFunction((id) => {
      const voice = globalThis.Soundstage.audioEngine.getActiveVoices().find((v) => v.instanceId === id);
      return voice && Math.abs(Number(voice.baseGain) - 0.35) < 0.001;
    }, rainReenabled);
    const afterGain = await ambienceSnapshot(gm.page);
    const afterGainPlayer = await ambienceSnapshot(player.page);
    assert.equal(afterGain.active.find((l) => l.layerId === layers.rain).instanceId, rainReenabled, "gain change must not restart layer");
    assert.equal(afterGain.ambienceVoices.length, 2);
    assert.equal(afterGainPlayer.ambienceVoices.length, 2);
    assert.equal(await gm.page.evaluate(() => globalThis.Soundstage.consoleUI._layerDragId), null);
    return { rainBefore, rainReenabled, fireBefore, gainPlayer: afterGainPlayer.layerState[layers.rain].gain };
  });


  await step("rapid mix switches during fade preserve shared layers and leave no orphan voices", async () => {
    await setRangeValue(gm.page, "#soundstage-console [data-ss-amb-transition]", "1.2");
    await gm.page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.layerState?.transitionMs === 1200);
    await player.page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.layerState?.transitionMs === 1200);

    await selectMix(gm.page, mixIds.storm);
    await waitLayers(gm.page, [layers.rain, layers.wind]);
    await waitLayers(player.page, [layers.rain, layers.wind]);
    const before = await ambienceSnapshot(gm.page);
    const gmRain = before.active.find((l) => l.layerId === layers.rain).instanceId;
    const playerRain = (await ambienceSnapshot(player.page)).active.find((l) => l.layerId === layers.rain).instanceId;

    const rapid = await gm.page.evaluate(async ({ storm, camp }) => {
      const coordinator = globalThis.Soundstage.sessionCoordinator;
      const results = await Promise.all([
        coordinator.submitCommand({ type: "applyMix", mixId: storm }),
        coordinator.submitCommand({ type: "applyMix", mixId: camp }),
        coordinator.submitCommand({ type: "applyMix", mixId: storm }),
        coordinator.submitCommand({ type: "applyMix", mixId: camp })
      ]);
      return results.map((r) => r.success);
    }, { storm: mixIds.storm, camp: mixIds.camp });
    assert.deepEqual(rapid, [true, true, true, true]);

    await waitLayers(gm.page, [layers.rain, layers.fire]);
    await waitLayers(player.page, [layers.rain, layers.fire]);
    await waitEngineAmbience(gm.page, [fixtures.rain.assetId, fixtures.fire.assetId]);
    await waitEngineAmbience(player.page, [fixtures.rain.assetId, fixtures.fire.assetId]);
    await gm.page.waitForTimeout(500);
    const settledGm = await ambienceSnapshot(gm.page);
    const settledPlayer = await ambienceSnapshot(player.page);
    assert.equal(settledGm.ambienceVoices.length, 2, "GM has no orphan voices after rapid switches");
    assert.equal(settledPlayer.ambienceVoices.length, 2, "player has no orphan voices after rapid switches");
    assert.equal(settledGm.active.find((l) => l.layerId === layers.rain).instanceId, gmRain);
    assert.equal(settledPlayer.active.find((l) => l.layerId === layers.rain).instanceId, playerRain);
    assert.equal(settledGm.ambienceVoices.some((v) => v.assetId === fixtures.wind.assetId), false);
    return { rapid, gmVoices: settledGm.ambienceVoices.map((v) => v.assetId) };
  });

  await step("Stop All during a transition stops all ambience on both clients and blocks late playback", async () => {
    await setRangeValue(gm.page, "#soundstage-console [data-ss-amb-transition]", "1.5");
    await gm.page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.layerState?.transitionMs === 1500);
    await player.page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.layerState?.transitionMs === 1500);
    const before = await ambienceSnapshot(gm.page);

    const stopResult = await gm.page.evaluate(async ({ storm }) => {
      const coordinator = globalThis.Soundstage.sessionCoordinator;
      const apply = coordinator.submitCommand({ type: "applyMix", mixId: storm });
      const stop = coordinator.submitCommand({ type: "stopAll" });
      const [a, b] = await Promise.all([apply, stop]);
      return { apply: a, stop: b };
    }, { storm: mixIds.storm });
    assert.equal(stopResult.apply.success, true);
    assert.equal(stopResult.stop.success, true);

    await gm.page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.suspended === true);
    await player.page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.suspended === true);
    await gm.page.waitForFunction(() => globalThis.Soundstage.ambienceManager.getActiveLayers().length === 0);
    await player.page.waitForFunction(() => globalThis.Soundstage.ambienceManager.getActiveLayers().length === 0);
    await waitEngineAmbience(gm.page, []);
    await waitEngineAmbience(player.page, []);
    await gm.page.waitForTimeout(700);
    const stoppedGm = await ambienceSnapshot(gm.page);
    const stoppedPlayer = await ambienceSnapshot(player.page);
    assert.equal(stoppedGm.ambienceVoices.length, 0, "no late GM voice after Stop All");
    assert.equal(stoppedPlayer.ambienceVoices.length, 0, "no late player voice after Stop All");
    assert.equal(stoppedGm.stopEpoch, before.stopEpoch + 1);

    await gm.page.evaluate(() => globalThis.Soundstage.sessionCoordinator.submitCommand({ type: "releaseSuspension" }));
    await gm.page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.suspended === false);
    await player.page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.suspended === false);
    return { stopEpoch: stoppedGm.stopEpoch, suspended: false };
  });


  await step("late join and reconnect during active loops converge to the same active layers", async () => {
    await selectMix(gm.page, mixIds.camp);
    await waitLayers(gm.page, [layers.rain, layers.fire]);
    await waitEngineAmbience(gm.page, [fixtures.rain.assetId, fixtures.fire.assetId]);

    await player.context.close();
    player = await connect(PLAYER_USER);
    await waitLayers(player.page, [layers.rain, layers.fire]);
    await waitEngineAmbience(player.page, [fixtures.rain.assetId, fixtures.fire.assetId]);
    const joined = await ambienceSnapshot(player.page);
    assert.equal(joined.previewVoices, 0);
    assert.ok(joined.ambienceVoices.every((v) => v.loop && v.soundLoop && v.origin === "collective"));

    await player.page.reload({ waitUntil: "domcontentloaded" });
    await player.page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120000 });
    await player.page.waitForFunction(() => Boolean(globalThis.Soundstage?.sessionCoordinator?.getSessionState?.() && globalThis.Soundstage?.sessionTransport?._registered), null, { timeout: 20000 });
    await player.page.mouse.click(VIEWPORT.width - 40, VIEWPORT.height - 40).catch(() => {});
    await player.page.waitForFunction(() => globalThis.game?.audio?.locked === false, null, { timeout: 10000 }).catch(() => {});
    await waitLayers(player.page, [layers.rain, layers.fire]);
    await waitEngineAmbience(player.page, [fixtures.rain.assetId, fixtures.fire.assetId]);
    const reconnected = await ambienceSnapshot(player.page);
    assert.equal(reconnected.previewVoices, 0);
    assert.deepEqual(reconnected.active.map((l) => l.layerId).sort(), [layers.rain, layers.fire].sort());
    return { joined: joined.active.map((l) => l.layerId), reconnected: reconnected.active.map((l) => l.layerId) };
  });

  await step("GM preview is exclusive and isolated from collective playback and player state", async () => {
    const beforePlayer = await ambienceSnapshot(player.page);
    await gm.page.locator(`#soundstage-console .ss-amb-row[data-layer-id="${layers.rain}"] [data-action="ambiencePreview"]`).click();
    await gm.page.waitForFunction(() => {
      const preview = globalThis.Soundstage.audioEngine.getActiveVoices().filter((v) => v.channel === "ambience" && v.origin === "preview");
      return preview.length === 1 && preview[0].isPreview === true && preview[0].sound?.loop === true && preview[0].state === "playing";
    });
    const gmPreview = await ambienceSnapshot(gm.page);
    const playerAfter = await ambienceSnapshot(player.page);
    assert.equal(gmPreview.previewVoices, 1);
    assert.equal(gmPreview.ambienceVoices.filter((v) => v.origin === "collective").length, 2);
    assert.equal(playerAfter.previewVoices, 0);
    assert.equal(playerAfter.ambienceVoices.filter((v) => v.origin === "collective").length, 2);
    assert.deepEqual(playerAfter.layerState, beforePlayer.layerState);
    assert.equal(playerAfter.stopEpoch, beforePlayer.stopEpoch);

    await gm.page.locator(`#soundstage-console .ss-amb-row[data-layer-id="${layers.fire}"] [data-action="ambiencePreview"]`).click();
    await gm.page.waitForFunction(() => {
      const preview = globalThis.Soundstage.audioEngine.getActiveVoices().filter((v) => v.channel === "ambience" && v.origin === "preview" && v.state === "playing");
      return preview.length === 1;
    });
    const exclusive = await ambienceSnapshot(gm.page);
    assert.equal(exclusive.previewVoices, 1, "only one ambience preview voice may exist");

    const playerAttempt = await player.page.evaluate(async (layerId) => {
      const result = await globalThis.Soundstage.ambienceManager.previewLayer(layerId);
      return {
        result,
        previewVoices: globalThis.Soundstage.audioEngine.getActiveVoices().filter((v) => v.channel === "ambience" && v.origin === "preview").length
      };
    }, layers.rain);
    assert.equal(playerAttempt.result.success, false);
    assert.equal(playerAttempt.result.error, "Permission denied");
    assert.equal(playerAttempt.previewVoices, 0);

    await gm.page.evaluate(() => globalThis.Soundstage.ambienceManager.stopPreview());
    await gm.page.waitForFunction(() => globalThis.Soundstage.audioEngine.getActiveVoices().filter((v) => v.channel === "ambience" && v.origin === "preview").length === 0);
    const collectiveAfter = await ambienceSnapshot(gm.page);
    assert.equal(collectiveAfter.ambienceVoices.filter((v) => v.origin === "collective").length, 2);
    return { gmPreviewVoices: gmPreview.previewVoices, exclusive: exclusive.previewVoices, playerAttempt };
  });


  await step("unauthorized ambience commands and structural catalog edits are rejected", async () => {
    const beforeGm = await ambienceSnapshot(gm.page);
    const attempts = await player.page.evaluate(async ({ rain, storm }) => {
      const coordinator = globalThis.Soundstage.sessionCoordinator;
      const importer = globalThis.Soundstage.importManager;
      const commands = await Promise.all([
        coordinator.submitCommand({ type: "setLayerActive", layerId: rain, active: false }),
        coordinator.submitCommand({ type: "setLayerGain", layerId: rain, gain: 0.1 }),
        coordinator.submitCommand({ type: "applyMix", mixId: storm }),
        coordinator.submitCommand({ type: "setAmbienceTransition", transitionMs: 0 })
      ]);
      const structural = {
        createLayer: await importer.createAmbientLayer("nope"),
        createMix: await importer.createAmbientMix("Hacked"),
        updateMix: await importer.updateAmbientMix(storm, { name: "Hacked" }),
        deleteMix: await importer.deleteAmbientMix(storm),
        saveMix: await importer.saveAmbientMix(storm, {}),
        removeLayer: await importer.removeAmbientLayer(rain)
      };
      return { commands, structural };
    }, { rain: layers.rain, storm: mixIds.storm });
    assert.ok(attempts.commands.every((r) => r.success === false && r.error === "Permission denied"));
    assert.ok(Object.values(attempts.structural).every((r) => r.success === false && r.error === "Permission denied"));
    const afterGm = await ambienceSnapshot(gm.page);
    assert.deepEqual(afterGm.layerState, beforeGm.layerState);
    assert.equal(afterGm.catalog.mixes[mixIds.storm].name, "RF06 Storm");
    return { attempts };
  });

  await step("operational changes stay temporary until explicit Save to mix, then rename and monitor control work", async () => {
    const initial = await ambienceSnapshot(gm.page);
    assert.ok(Math.abs(initial.catalog.mixes[mixIds.camp].links[layers.rain].gain - 1) < 0.001,
      "saved mix starts with its persisted value");
    const rainInstance = initial.active.find((l) => l.layerId === layers.rain).instanceId;

    await setRangeValue(gm.page, `#soundstage-console .ss-amb-row[data-layer-id="${layers.rain}"] [data-action="ambienceGain"]`, "0.42");
    await gm.page.waitForFunction((id) => {
      const entry = globalThis.Soundstage.sessionCoordinator.getSessionState()?.layerState?.[id];
      return entry && Math.abs(Number(entry.gain) - 0.42) < 0.001;
    }, layers.rain);
    await player.page.waitForFunction((id) => {
      const entry = globalThis.Soundstage.sessionCoordinator.getSessionState()?.layerState?.[id];
      return entry && Math.abs(Number(entry.gain) - 0.42) < 0.001;
    }, layers.rain);
    const beforeSave = await ambienceSnapshot(gm.page);
    assert.ok(Math.abs(beforeSave.layerState[layers.rain].gain - 0.42) < 0.001);
    assert.ok(Math.abs(beforeSave.catalog.mixes[mixIds.camp].links[layers.rain].gain - 1) < 0.001,
      "saved mix must not change automatically during operational adjustments");

    await saveMixViaUi(gm.page, mixIds.camp);
    await waitCatalog(gm.page, ({ camp, rain }) => {
      const gain = Number(game.settings.get("soundstage", "catalog")?.ambientMixes?.[camp]?.links?.[rain]?.gain);
      return Math.abs(gain - 0.42) < 0.001;
    }, { camp: mixIds.camp, rain: layers.rain });
    await waitCatalog(player.page, ({ camp, rain }) => {
      const gain = Number(game.settings.get("soundstage", "catalog")?.ambientMixes?.[camp]?.links?.[rain]?.gain);
      return Math.abs(gain - 0.42) < 0.001;
    }, { camp: mixIds.camp, rain: layers.rain });
    const afterSave = await ambienceSnapshot(gm.page);
    assert.equal(afterSave.active.find((l) => l.layerId === layers.rain).instanceId, rainInstance, "explicit save must not restart playback");

    await setTextInput(gm.page, "#soundstage-console [data-ss-amb-mix-name]", "RF06 Camp Renamed");
    await gm.page.locator('#soundstage-console [data-action="ambienceMixRename"]').click();
    await waitCatalog(gm.page, ({ camp }) => game.settings.get("soundstage", "catalog")?.ambientMixes?.[camp]?.name === "RF06 Camp Renamed", { camp: mixIds.camp });
    await waitCatalog(player.page, ({ camp }) => game.settings.get("soundstage", "catalog")?.ambientMixes?.[camp]?.name === "RF06 Camp Renamed", { camp: mixIds.camp });

    await gm.page.locator('#soundstage-console [data-action="tabChange"][data-tab="sfx"]').click();
    await gm.page.waitForFunction(() => globalThis.Soundstage.consoleUI.activeTab === "sfx");
    await gm.page.waitForFunction(({ rain, fire }) => {
      const items = [...document.querySelectorAll("#soundstage-console .ss-monitor.ambience .ss-monitor-item")];
      return items.length === 2 && items.some((el) => el.querySelector(`[data-layer-id="${rain}"]`)) && items.some((el) => el.querySelector(`[data-layer-id="${fire}"]`));
    }, { rain: layers.rain, fire: layers.fire });
    await gm.page.locator(`#soundstage-console .ss-monitor.ambience [data-action="ambienceToggle"][data-layer-id="${layers.rain}"]`).click();
    await waitLayers(gm.page, [layers.fire]);
    await waitLayers(player.page, [layers.fire]);
    await waitEngineAmbience(gm.page, [fixtures.fire.assetId]);
    await waitEngineAmbience(player.page, [fixtures.fire.assetId]);

    await gm.page.locator('#soundstage-console [data-action="tabChange"][data-tab="ambience"]').click();
    await gm.page.waitForFunction(() => globalThis.Soundstage.consoleUI.activeTab === "ambience");
    await toggleLayerViaUi(gm.page, layers.rain);
    await waitLayers(gm.page, [layers.rain, layers.fire]);
    await waitLayers(player.page, [layers.rain, layers.fire]);
    return { savedGain: 0.42, renamed: "RF06 Camp Renamed" };
  });


  await step("mix deletion and layer deletion protect references, then reload persists mixes and reapplies them", async () => {
    const tempMix = await createMixViaUi(gm.page, "RF06 Temp");
    await selectMix(gm.page, tempMix);
    await waitLayers(gm.page, []);
    await waitLayers(player.page, []);
    await waitEngineAmbience(gm.page, []);
    await waitEngineAmbience(player.page, []);
    await gm.page.locator('#soundstage-console [data-action="ambienceMixDelete"]').click();
    await waitCatalog(gm.page, (tempMix) => !game.settings.get("soundstage", "catalog")?.ambientMixes?.[tempMix], tempMix);
    await waitCatalog(player.page, (tempMix) => !game.settings.get("soundstage", "catalog")?.ambientMixes?.[tempMix], tempMix);
    const afterMixDelete = await gm.page.evaluate(({ tempMix, rain, fire, fixtures }) => {
      const catalog = game.settings.get("soundstage", "catalog");
      return {
        mixGone: !catalog.ambientMixes?.[tempMix],
        layersKept: [rain, fire].every((id) => Boolean(catalog.ambientLayers?.[id])),
        assetsKept: Object.values(fixtures).every((f) => Boolean(catalog.assets?.[f.assetId]))
      };
    }, { tempMix, rain: layers.rain, fire: layers.fire, fixtures });
    assert.deepEqual(afterMixDelete, { mixGone: true, layersKept: true, assetsKept: true });

    await gm.page.locator(`#soundstage-console .ss-amb-row[data-layer-id="${layers.rain}"] [data-action="ambienceLayerDelete"]`).click();
    await gm.page.waitForTimeout(400);
    const blockedLayer = await gm.page.evaluate((id) => Boolean(game.settings.get("soundstage", "catalog")?.ambientLayers?.[id]), layers.rain);
    assert.equal(blockedLayer, true, "layer referenced by mixes must not be removed");

    await gm.page.evaluate(async ({ camp }) => {
      await globalThis.Soundstage.sessionCoordinator.submitCommand({ type: "applyMix", mixId: camp });
    }, { camp: mixIds.camp });
    await waitLayers(gm.page, [layers.rain, layers.fire]);
    await waitLayers(player.page, [layers.rain, layers.fire]);
    await waitEngineAmbience(gm.page, [fixtures.rain.assetId, fixtures.fire.assetId]);
    await waitEngineAmbience(player.page, [fixtures.rain.assetId, fixtures.fire.assetId]);

    await gm.page.reload({ waitUntil: "domcontentloaded" });
    await gm.page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120000 });
    await gm.page.waitForFunction(() => Boolean(globalThis.Soundstage?.sessionCoordinator?.getSessionState?.() && globalThis.Soundstage?.sessionTransport?._registered), null, { timeout: 20000 });
    await gm.page.mouse.click(VIEWPORT.width - 40, VIEWPORT.height - 40).catch(() => {});
    await gm.page.waitForFunction(() => globalThis.game?.audio?.locked === false, null, { timeout: 10000 }).catch(() => {});
    await openConsole(gm.page);
    await setConsoleSize(gm.page, 900, 600);
    await gm.page.locator('#soundstage-console [data-action="tabChange"][data-tab="ambience"]').click();
    await gm.page.waitForFunction(() => globalThis.Soundstage.consoleUI.activeTab === "ambience");
    const persistedUi = await gm.page.evaluate(() => ({
      mixIds: [...document.querySelectorAll('#soundstage-console select[data-action="ambienceMixChange"] option')]
        .map((o) => o.value).filter(Boolean),
      rows: document.querySelectorAll("#soundstage-console .ss-amb-row").length
    }));
    assert.ok(persistedUi.mixIds.includes(mixIds.storm));
    assert.ok(persistedUi.mixIds.includes(mixIds.camp));
    assert.ok(persistedUi.rows >= 3);
    const persistedGain = await gm.page.evaluate(({ camp, rain }) => Number(game.settings.get("soundstage", "catalog")?.ambientMixes?.[camp]?.links?.[rain]?.gain), { camp: mixIds.camp, rain: layers.rain });
    assert.ok(Math.abs(persistedGain - 0.42) < 0.001);

    await selectMix(gm.page, mixIds.camp);
    await waitLayers(gm.page, [layers.rain, layers.fire]);
    await waitLayers(player.page, [layers.rain, layers.fire]);
    await waitEngineAmbience(gm.page, [fixtures.rain.assetId, fixtures.fire.assetId]);
    await waitEngineAmbience(player.page, [fixtures.rain.assetId, fixtures.fire.assetId]);

    await gm.page.locator('#soundstage-console [data-action="editUnlock"]').click();
    await gm.page.waitForFunction(() => globalThis.Soundstage.consoleUI._editUnlocked === true);
    await ensureLibraryOpen(gm.page, false);
    await shot(gm.page, "rf06-ambience-900x600.png");
    return { persistedUi, persistedGain };
  });

} catch (error) {
  results.failure = error.message;
} finally {
  try {
    if (gm?.page) {
      await gm.page.evaluate(async () => {
        await globalThis.Soundstage?.ambienceManager?.stopPreview?.();
        await globalThis.Soundstage?.ambienceManager?.stopAll?.();
        await globalThis.Soundstage?.sfxManager?.stopPreview?.();
        await globalThis.Soundstage?.sfxManager?.stopAll?.();
      }).catch(() => {});
      if (originalCatalog) {
        await gm.page.evaluate(async (catalog) => { await game.settings.set("soundstage", "catalog", catalog); }, originalCatalog).catch(() => {});
      }
      if (originalPolicy) {
        await gm.page.evaluate(async (policy) => { await game.settings.set("soundstage", "permissionPolicy", policy); }, originalPolicy).catch(() => {});
      }
      if (originalLayout) {
        await gm.page.evaluate(async (layout) => { await game.settings.set("soundstage", "userLayout", layout); }, originalLayout).catch(() => {});
      }
    }
    if (player?.page) {
      await player.page.evaluate(async () => { await globalThis.Soundstage?.ambienceManager?.stopAll?.(); }).catch(() => {});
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
