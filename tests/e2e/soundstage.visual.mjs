#!/usr/bin/env node
/**
 * Soundstage — visual evidence capture (RF03 UI design implementation).
 *
 * Reuses the same authorized dev-world Playwright environment as soundstage.e2e.mjs:
 *   node tests/e2e/soundstage.visual.mjs
 * Env: SOUNDSTAGE_URL, SOUNDSTAGE_USER, SOUNDSTAGE_PASSWORD, SOUNDSTAGE_PLAYWRIGHT, SOUNDSTAGE_HEADFUL
 *
 * Captures element screenshots of the Director Console in:
 *   - empty catalog (temporary, restored afterwards)
 *   - demo SFX content (idle and playing)
 *   - 900x600, 720x520 and an expanded window (1100x700)
 *   - library/monitors collapsed
 * Also asserts no horizontal overflow, tabs legible inside the tab bar and Stop All visible.
 * Catalog is restored to its previous value in finally; no campaign data is touched.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = path.resolve(__dirname, "../../docs/evidence/screenshots");
const BASE_URL = process.env.SOUNDSTAGE_URL ?? "http://localhost:30000";
const USER = process.env.SOUNDSTAGE_USER ?? "TestBotGM";
const PASSWORD = process.env.SOUNDSTAGE_PASSWORD ?? "";

function loadPlaywright() {
  const candidates = [
    process.env.SOUNDSTAGE_PLAYWRIGHT,
    "/home/crw/Documentos/Echoes System/node_modules/playwright",
    "playwright"
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      return createRequire(import.meta.url)(candidate);
    } catch (error) {
      // try next candidate
    }
  }
  throw new Error("Playwright module not found. Set SOUNDSTAGE_PLAYWRIGHT to a playwright install path.");
}

const { chromium } = loadPlaywright();
const browser = await chromium.launch({
  headless: process.env.SOUNDSTAGE_HEADFUL !== "1",
  args: ["--autoplay-policy=no-user-gesture-required"]
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(`console: ${message.text()}`);
});

const results = { startedAt: new Date().toISOString(), shots: [], metrics: {}, errors };

async function joinAndOpen() {
  await page.goto(`${BASE_URL}/join`, { waitUntil: "domcontentloaded" });
  await page.selectOption("#join-username", USER);
  if (PASSWORD) await page.fill("#join-password", PASSWORD);
  await page.getByRole("button", { name: "Join Game Session" }).click();
  await page.waitForURL("**/game", { timeout: 30000 }).catch(() => {});
  await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120000 });
  await page.waitForFunction(() => Boolean(globalThis.Soundstage), null, { timeout: 20000 });
  await page.evaluate(() => ui.notifications?.clear?.());
  const tool = page.locator('[data-tool="soundstageOpen"]').first();
  await tool.waitFor({ state: "attached", timeout: 15000 });
  await tool.click();
  await page.waitForFunction(() => {
    const app = globalThis.Soundstage?.consoleUI;
    return app?.rendered && document.querySelector("#soundstage-console .soundstage-console");
  }, null, { timeout: 20000 });
  await page.waitForTimeout(350);
}

async function reloadAndOpen() {
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120000 });
  await page.waitForFunction(() => Boolean(globalThis.Soundstage), null, { timeout: 20000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => ui.notifications?.clear?.());
  const tool = page.locator('[data-tool="soundstageOpen"]').first();
  await tool.waitFor({ state: "attached", timeout: 15000 });
  await tool.click();
  await page.waitForFunction(() => {
    const app = globalThis.Soundstage?.consoleUI;
    return app?.rendered && document.querySelector("#soundstage-console .soundstage-console");
  }, null, { timeout: 20000 });
  await page.waitForTimeout(350);
}

async function setSize(width, height) {
  await page.evaluate(async ({ width, height }) => {
    await globalThis.Soundstage.consoleUI.setPosition({ width, height });
  }, { width, height });
  await page.waitForTimeout(350);
}

async function collectMetrics() {
  return page.evaluate(() => {
    const win = document.querySelector("#soundstage-console");
    const wrapper = win.querySelector(".soundstage-console");
    const bar = win.querySelector(".ss-tab-bar").getBoundingClientRect();
    const tabs = [...win.querySelectorAll(".ss-tab-btn")].map((b) => {
      const r = b.getBoundingClientRect();
      const span = b.querySelector("span");
      return {
        text: b.textContent.trim(),
        inside: r.left >= bar.left - 1 && r.right <= bar.right + 1 && r.width > 30,
        truncated: span ? span.scrollWidth > span.clientWidth + 1 : false
      };
    });
    const stop = win.querySelector(".ss-stop-all").getBoundingClientRect();
    const wr = win.getBoundingClientRect();
    const library = win.querySelector(".ss-library");
    const monitors = win.querySelector(".ss-monitors");
    const content = win.querySelector(".ss-tab-panel:not([hidden]) .ss-content");
    const tile = content?.querySelector(".ss-sfx-item");
    let firstTileFullyVisible = null;
    if (content && tile) {
      const tr = tile.getBoundingClientRect();
      const cr = content.getBoundingClientRect();
      firstTileFullyVisible = tr.top >= cr.top - 1 && tr.bottom <= cr.bottom + 1 && tr.left >= cr.left - 1 && tr.right <= cr.right + 1;
    }
    return {
      rect: { w: Math.round(wr.width), h: Math.round(wr.height) },
      tabs,
      firstTileFullyVisible,
      stopAllVisible: stop.width > 0 && stop.height > 0 && stop.right <= wr.right + 1 && stop.bottom <= wr.bottom + 1,
      libraryCollapsed: library.classList.contains("collapsed"),
      monitorsHidden: win.querySelector(".ss-body").classList.contains("no-monitors") || getComputedStyle(monitors).display === "none",
      overflow: {
        document: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        application: win.scrollWidth > win.clientWidth,
        wrapper: wrapper.scrollWidth > wrapper.clientWidth
      }
    };
  });
}

async function shot(name) {
  await page.evaluate(() => game.tooltip?.deactivate?.());
  await page.mouse.move(1380, 860);
  await page.waitForTimeout(250);
  const file = path.join(SCREENSHOT_DIR, name);
  await page.locator("#soundstage-console").screenshot({ path: file });
  results.shots.push(file);
  return file;
}

let originalCatalog = null;
try {
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await joinAndOpen();

  originalCatalog = await page.evaluate(() => game.settings.get("soundstage", "catalog"));
  assert.ok(originalCatalog && originalCatalog.assets, "catalog setting unavailable");

  // Normalize visual preferences for deterministic captures (dev world only).
  await page.evaluate(async () => {
    const layout = game.settings.get("soundstage", "userLayout") ?? {};
    await game.settings.set("soundstage", "userLayout", {
      ...layout,
      activeTab: "sfx",
      libraryCollapsed: true,
      monitorsCollapsed: false,
      gridColumns: 4,
      tileSize: "md"
    });
  });

  // 1. Empty state: temporarily empty the dev-world catalog, then restore.
  const emptyCatalog = await page.evaluate((snapshot) => ({
    ...snapshot,
    revision: 0,
    folders: {},
    assets: {},
    soundboards: {},
    sfxButtons: {},
    ambientLayers: {},
    ambientMixes: {},
    playlists: {},
    playlistEntries: {},
    soundscapes: {},
    sceneLinks: {},
    automations: {},
    tags: {}
  }), originalCatalog);
  await page.evaluate(async (empty) => { await game.settings.set("soundstage", "catalog", empty); }, emptyCatalog);
  await page.waitForTimeout(300);
  await reloadAndOpen();
  await setSize(900, 600);
  results.metrics.empty900 = await collectMetrics();
  assert.ok(results.metrics.empty900.tabs.every((t) => t.inside), "tabs clipped in empty state");
  assert.ok(results.metrics.empty900.stopAllVisible, "Stop All hidden in empty state");
  assert.equal(results.metrics.empty900.libraryCollapsed, false, "empty library should auto-open for import");
  await shot("rf03-empty-900x600.png");

  // 2. Restore catalog and reload.
  await page.evaluate(async (snapshot) => { await game.settings.set("soundstage", "catalog", snapshot); }, originalCatalog);
  await page.waitForTimeout(300);
  await reloadAndOpen();

  // 3. Demo content at 900x600 (idle + playing).
  await setSize(900, 600);
  results.metrics.content900 = await collectMetrics();
  assert.ok(results.metrics.content900.tabs.every((t) => t.inside), "tabs clipped at 900x600");
  assert.ok(results.metrics.content900.stopAllVisible, "Stop All hidden at 900x600");
  assert.equal(results.metrics.content900.overflow.document, false);
  assert.equal(results.metrics.content900.overflow.application, false);
  assert.equal(results.metrics.content900.overflow.wrapper, false);
  assert.equal(results.metrics.content900.libraryCollapsed, true);
  assert.equal(results.metrics.content900.firstTileFullyVisible, true, "first SFX tile clipped at 900x600");
  await shot("rf03-content-900x600.png");

  const sfxButtons = await page.locator("#soundstage-console .ss-sfx-btn").count();
  if (sfxButtons > 0) {
    const toneButton = page.locator("#soundstage-console .ss-sfx-btn", {
      has: page.locator(".ss-sfx-name", { hasText: "ss-e2e-tone-3s" })
    });
    const trigger = (await toneButton.count()) > 0 ? toneButton.first() : page.locator("#soundstage-console .ss-sfx-btn").first();
    await trigger.click();
    await page.waitForFunction(() => {
      return globalThis.Soundstage.audioEngine.getActiveVoices().length >= 1
        && Boolean(document.querySelector("#soundstage-console .ss-sfx-btn.playing"));
    }, null, { timeout: 8000 });
    await page.waitForTimeout(200);
    await shot("rf03-content-active-900x600.png");
    await page.locator("#soundstage-console .ss-stop-all").click().catch(() => {});
    await page.waitForTimeout(300);
    await page.locator('#soundstage-console [data-action="releaseSuspension"]').click().catch(() => {});
    await page.waitForTimeout(250);
  }

  // 4. Library expanded, then panel collapse toggles (functional controls).
  await page.locator('#soundstage-console .ss-panel-header [data-action="libraryToggle"]').click();
  await page.waitForTimeout(250);
  const libraryOpen = await collectMetrics();
  assert.equal(libraryOpen.libraryCollapsed, false);
  assert.ok(libraryOpen.stopAllVisible, "Stop All hidden with library open");
  await shot("rf03-library-open-900x600.png");
  await page.locator('#soundstage-console .ss-panel-header [data-action="libraryToggle"]').click();
  await page.waitForTimeout(200);
  await page.locator('#soundstage-console .ss-monitors-head [data-action="monitorsToggle"]').click();
  await page.waitForTimeout(250);
  results.metrics.collapsed900 = await collectMetrics();
  assert.equal(results.metrics.collapsed900.monitorsHidden, true);
  assert.ok(results.metrics.collapsed900.stopAllVisible, "Stop All hidden with collapsed monitors");
  await shot("rf03-collapsed-900x600.png");
  await page.locator('#soundstage-console .ss-tools [data-action="monitorsToggle"]').click();
  await page.waitForTimeout(250);

  // 5. 720x520.
  await setSize(720, 520);
  results.metrics.content720 = await collectMetrics();
  assert.ok(results.metrics.content720.tabs.every((t) => t.inside), "tabs clipped at 720x520");
  assert.ok(results.metrics.content720.tabs.every((t) => !t.truncated), `tab text truncated at 720x520: ${JSON.stringify(results.metrics.content720.tabs)}`);
  assert.ok(results.metrics.content720.stopAllVisible, "Stop All hidden at 720x520");
  assert.equal(results.metrics.content720.overflow.application, false);
  assert.equal(results.metrics.content720.overflow.wrapper, false);
  assert.equal(results.metrics.content720.firstTileFullyVisible, true, "first SFX tile clipped at 720x520");
  await shot("rf03-content-720x520.png");

  // 6. Expanded window.
  await setSize(1100, 700);
  results.metrics.contentExpanded = await collectMetrics();
  assert.ok(results.metrics.contentExpanded.tabs.every((t) => t.inside), "tabs clipped in expanded window");
  assert.ok(results.metrics.contentExpanded.stopAllVisible, "Stop All hidden in expanded window");
  assert.equal(results.metrics.contentExpanded.overflow.application, false);
  assert.equal(results.metrics.contentExpanded.overflow.wrapper, false);
  assert.equal(results.metrics.contentExpanded.firstTileFullyVisible, true, "first SFX tile clipped in expanded window");
  await shot("rf03-content-expanded-1100x700.png");

  await setSize(900, 600);
  results.ok = true;
} catch (error) {
  results.failure = error.message;
} finally {
  if (originalCatalog) {
    try {
      await page.evaluate(async (snapshot) => { await game.settings.set("soundstage", "catalog", snapshot); }, originalCatalog);
      await page.waitForTimeout(250);
    } catch (error) {
      results.errors.push(`catalog-restore: ${error.message}`);
    }
  }
  results.errors = [...new Set(errors)];
  results.finishedAt = new Date().toISOString();
  await browser.close().catch(() => {});
  console.log(JSON.stringify(results, null, 2));
  if (results.failure || results.errors.length) process.exitCode = 1;
}
