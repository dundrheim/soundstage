#!/usr/bin/env node
/**
 * Soundstage E2E — reusable Playwright script for the authorized development world.
 *
 * Run:  node tests/e2e/soundstage.e2e.mjs
 * Env:  SOUNDSTAGE_URL (default http://localhost:30000)
 *       SOUNDSTAGE_USER (default TestBotGM) / SOUNDSTAGE_PASSWORD (default empty)
 *       SOUNDSTAGE_PLAYWRIGHT (path to the playwright module, if not auto-detected)
 *       SOUNDSTAGE_HEADFUL=1 to watch the browser
 *
 * Notes:
 * - Uses only the dev world (echoes-test) with the dev account; no campaign data.
 * - Generates its own synthetic WAV fixtures at runtime in the OS temp directory (no media in Git).
 * - Validates observable audio-engine state (voices/Sound) and UI state; audibility is not asserted.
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
const USER = process.env.SOUNDSTAGE_USER ?? "TestBotGM";
const PASSWORD = process.env.SOUNDSTAGE_PASSWORD ?? "";
const VIEWPORT = { width: 1440, height: 900 };
const SHORT_FIXTURE = { name: "ss-e2e-beep", seconds: 1.2, freq: 440 };
const LONG_FIXTURE = { name: "ss-e2e-tone-3s", seconds: 3.0, freq: 660 };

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
  return filePath;
}

const { chromium } = loadPlaywright();
const results = { startedAt: new Date().toISOString(), viewport: VIEWPORT, steps: [], errors: [] };
const fixtures = {
  short: writeWav(path.join(tmpdir(), `${SHORT_FIXTURE.name}.wav`), SHORT_FIXTURE.seconds, SHORT_FIXTURE.freq),
  long: writeWav(path.join(tmpdir(), `${LONG_FIXTURE.name}.wav`), LONG_FIXTURE.seconds, LONG_FIXTURE.freq)
};

const browser = await chromium.launch({
  headless: process.env.SOUNDSTAGE_HEADFUL !== "1",
  args: ["--autoplay-policy=no-user-gesture-required"]
});
const context = await browser.newContext({ viewport: VIEWPORT });
const page = await context.newPage();
page.on("pageerror", (error) => results.errors.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") results.errors.push(`console: ${message.text()}`);
});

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

async function openConsole() {
  const tool = page.locator('[data-tool="soundstageOpen"]').first();
  await tool.waitFor({ state: "attached", timeout: 15000 });
  await tool.click();
  await page.waitForFunction(() => {
    const app = globalThis.Soundstage?.consoleUI;
    return app?.rendered && document.querySelector("#soundstage-console .soundstage-console");
  }, null, { timeout: 20000 });
  await page.waitForTimeout(250);
}

async function closeConsoleViaWindowHeader() {
  // Foundry notifications can overlay the window header; dismiss them before clicking.
  await page.evaluate(() => ui.notifications?.clear?.());
  await page.waitForTimeout(150);
  await page.locator('#soundstage-console .window-header [data-action="close"]').click();
  await page.waitForFunction(() => !document.querySelector("#soundstage-console"), null, { timeout: 10000 });
}

const waitReady = () => page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120000 });
const waitSoundstage = () => page.waitForFunction(() => Boolean(globalThis.Soundstage), null, { timeout: 20000 });

async function ensureLibraryOpen() {
  const collapsed = await page.locator("#soundstage-console .ss-library")
    .evaluate((el) => el.classList.contains("collapsed"))
    .catch(() => false);
  if (collapsed) {
    await page.locator('#soundstage-console .ss-panel-header [data-action="libraryToggle"]').click();
    await page.waitForTimeout(200);
  }
}

async function ensureAsset(fixture, filePath) {
  const exists = await page.evaluate((name) => {
    const catalog = game.settings.get("soundstage", "catalog") ?? {};
    return Object.values(catalog.assets ?? {}).some((asset) => asset.name === name);
  }, fixture.name);
  if (!exists) {
    await ensureLibraryOpen();
    await page.locator("#soundstage-console [data-ss-import]").setInputFiles(filePath);
    await page.waitForFunction((name) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return Object.values(catalog.assets ?? {}).some((asset) => asset.name === name);
    }, fixture.name, { timeout: 30000 });
    await page.waitForTimeout(250);
  }
  return exists ? "already-present" : "imported";
}

async function ensureSfxButton(assetName) {
  const state = await page.evaluate((name) => {
    const catalog = game.settings.get("soundstage", "catalog") ?? {};
    const asset = Object.values(catalog.assets ?? {}).find((a) => a.name === name);
    if (!asset) return { error: "asset-missing" };
    const button = Object.values(catalog.sfxButtons ?? {}).find((b) => b.assetId === asset.id);
    return { assetId: asset.id, buttonId: button?.id ?? null };
  }, assetName);
  if (state.error) throw new Error(`asset missing: ${assetName}`);
  if (state.buttonId) return { buttonId: state.buttonId, created: false };

  await ensureLibraryOpen();
  await page.locator(`#soundstage-console [data-action="sfxAdd"][data-asset-id="${state.assetId}"]`).click();
  await page.waitForFunction((assetId) => {
    const catalog = game.settings.get("soundstage", "catalog") ?? {};
    return Object.values(catalog.sfxButtons ?? {}).some((b) => b.assetId === assetId);
  }, state.assetId, { timeout: 15000 });
  await page.waitForTimeout(200);
  const buttonId = await page.evaluate((assetId) => {
    const catalog = game.settings.get("soundstage", "catalog") ?? {};
    return Object.values(catalog.sfxButtons ?? {}).find((b) => b.assetId === assetId)?.id ?? null;
  }, state.assetId);
  return { buttonId, created: true };
}

async function waitVoicesAtLeast(count, timeout = 8000) {
  await page.waitForFunction((n) => (globalThis.Soundstage.audioEngine.getActiveVoices().length >= n), count, { timeout });
}
async function waitVoicesZero(timeout = 8000) {
  await page.waitForFunction(() => globalThis.Soundstage.audioEngine.getActiveVoices().length === 0, null, { timeout });
}

try {
  await step("join dev world and wait for module", async () => {
    await page.goto(`${BASE_URL}/join`, { waitUntil: "domcontentloaded" });
    await page.selectOption("#join-username", USER);
    if (PASSWORD) await page.fill("#join-password", PASSWORD);
    await page.getByRole("button", { name: "Join Game Session" }).click();
    await page.waitForURL("**/game", { timeout: 30000 }).catch(() => {});
    await waitReady();
    await waitSoundstage();
    await page.evaluate(() => ui.notifications?.clear?.());
    return page.evaluate(() => ({
      build: game.release?.build,
      version: game.release?.version,
      world: game.world?.id,
      lang: game.i18n?.lang,
      moduleActive: Boolean(game.modules.get("soundstage")?.active)
    }));
  });

  await step("open Director Console and verify localized title/tabs", async () => {
    await openConsole();
    const state = await page.evaluate(() => ({
      title: document.querySelector("#soundstage-console .window-title")?.textContent,
      tabs: [...document.querySelectorAll("#soundstage-console .ss-tab-btn")].map((b) => b.textContent.trim()),
      libraryTitle: document.querySelector("#soundstage-console .ss-panel-header h2")?.textContent,
      stopAll: document.querySelector("#soundstage-console .ss-stop-all")?.textContent.trim(),
      rawKeys: [...document.querySelectorAll("#soundstage-console *")]
        .filter((el) => el.children.length === 0 && /^SOUNDSTAGE\./.test(el.textContent.trim()))
        .map((el) => el.textContent.trim())
    }));
    assert.equal(state.title, "Soundstage");
    assert.deepEqual(state.tabs, ["SFX", "Ambience", "Music"]);
    assert.equal(state.libraryTitle, "Library");
    assert.equal(state.stopAll, "STOP ALL");
    assert.deepEqual(state.rawKeys, []);
    return state;
  });

  await step("navigate between the three tabs", async () => {
    for (const tab of ["ambience", "music", "sfx"]) {
      await page.locator(`#soundstage-console [data-action="tabChange"][data-tab="${tab}"]`).click();
      await page.waitForFunction((tabId) => {
        const panel = document.querySelector(`#soundstage-console [data-tab-panel="${tabId}"]`);
        return panel && !panel.hidden && document.querySelector(`#soundstage-console .ss-tab-btn[data-tab="${tabId}"]`)?.classList.contains("active");
      }, tab, { timeout: 5000 });
    }
    return "ambience → music → sfx";
  });

  await step("layout has no horizontal overflow and tabs fit", async () => {
    const metrics = await page.evaluate(() => {
      const win = document.querySelector("#soundstage-console");
      const bar = win.querySelector(".ss-tab-bar").getBoundingClientRect();
      const tabs = [...win.querySelectorAll(".ss-tab-btn")].map((b) => {
        const r = b.getBoundingClientRect();
        return { text: b.textContent.trim(), inside: r.left >= bar.left - 1 && r.right <= bar.right + 1 };
      });
      const wrapper = win.querySelector(".soundstage-console");
      return {
        tabs,
        overflow: {
          document: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          application: win.scrollWidth > win.clientWidth,
          wrapper: wrapper.scrollWidth > wrapper.clientWidth
        }
      };
    });
    assert.ok(metrics.tabs.every((t) => t.inside), `tab outside tab bar: ${JSON.stringify(metrics.tabs)}`);
    assert.equal(metrics.overflow.document, false);
    assert.equal(metrics.overflow.application, false);
    assert.equal(metrics.overflow.wrapper, false);
    return metrics;
  });

  let longButton;
  await step("import fixture assets and create SFX buttons", async () => {
    const shortImport = await ensureAsset(SHORT_FIXTURE, fixtures.short);
    const longImport = await ensureAsset(LONG_FIXTURE, fixtures.long);
    const shortButton = await ensureSfxButton(SHORT_FIXTURE.name);
    longButton = await ensureSfxButton(LONG_FIXTURE.name);
    await page.waitForFunction((id) => Boolean(document.querySelector(`#soundstage-console .ss-sfx-btn[data-button-id="${id}"]`)), longButton.buttonId, { timeout: 10000 });
    const btnRect = await page.evaluate((id) => {
      const r = document.querySelector(`#soundstage-console .ss-sfx-btn[data-button-id="${id}"]`).getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    }, longButton.buttonId);
    assert.ok(btnRect.w >= 60 && btnRect.h >= 60, `sfx button too small: ${JSON.stringify(btnRect)}`);
    const catalog = await page.evaluate(() => {
      const c = game.settings.get("soundstage", "catalog") ?? {};
      return { revision: c.revision, assets: Object.keys(c.assets ?? {}).length, buttons: Object.keys(c.sfxButtons ?? {}).length, boards: Object.keys(c.soundboards ?? {}).length };
    });
    return { shortImport, longImport, shortButton, longButton, btnRect, catalog };
  });

  await step("trigger SFX and overlap two instances", async () => {
    await waitVoicesZero(10000).catch(() => {});
    const btn = page.locator(`#soundstage-console .ss-sfx-btn[data-button-id="${longButton.buttonId}"]`);
    await btn.click();
    await waitVoicesAtLeast(1);
    const first = await page.evaluate(() => ({
      voices: globalThis.Soundstage.audioEngine.getActiveVoices().map((v) => ({ id: v.instanceId, state: v.state, playing: v.sound?.playing ?? null })),
      playingDom: Boolean(document.querySelector("#soundstage-console .ss-sfx-btn.playing"))
    }));
    assert.equal(first.voices.length, 1);
    assert.equal(first.voices[0].state, "playing");
    assert.equal(first.playingDom, true);
    await page.waitForTimeout(200);
    await btn.click();
    await waitVoicesAtLeast(2);
    const second = await page.evaluate(() => ({
      voices: globalThis.Soundstage.audioEngine.getActiveVoices().map((v) => ({ id: v.instanceId, state: v.state })),
      playingDom: [...document.querySelectorAll("#soundstage-console .ss-sfx-btn.playing")].length
    }));
    assert.equal(second.voices.length, 2);
    assert.equal(new Set(second.voices.map((v) => v.id)).size, 2);
    assert.ok(second.voices.every((v) => v.state === "playing"));
    return { first, second };
  });

  await step("stop SFX via per-button stop", async () => {
    await page.locator(`#soundstage-console .ss-sfx-stop[data-button-id="${longButton.buttonId}"]`).click();
    await waitVoicesZero();
    const state = await page.evaluate(() => ({
      voices: globalThis.Soundstage.audioEngine.getActiveVoices().length,
      playingDom: Boolean(document.querySelector("#soundstage-console .ss-sfx-btn.playing"))
    }));
    assert.equal(state.voices, 0);
    assert.equal(state.playingDom, false);
    return state;
  });

  await step("change channel volume from the Master Mixer", async () => {
    await page.evaluate(() => {
      const input = document.querySelector('#soundstage-console [data-action="mixerChange"][data-channel="sfx"]');
      input.value = "0.42";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.waitForFunction(() => Math.abs((globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.sfx ?? 1) - 0.42) < 0.001, null, { timeout: 5000 });
    const state = await page.evaluate(() => ({
      sessionSfx: globalThis.Soundstage.sessionCoordinator.getSessionState().gmMixerState.sfx,
      domValue: document.querySelector('#soundstage-console [data-action="mixerChange"][data-channel="sfx"]').value,
      label: document.querySelector('#soundstage-console [data-mixer-value="sfx"]').textContent
    }));
    assert.ok(Math.abs(state.sessionSfx - 0.42) < 0.001);
    assert.equal(state.domValue, "0.42");
    return state;
  });

  await step("mute and unmute preserve playback", async () => {
    const btn = page.locator(`#soundstage-console .ss-sfx-btn[data-button-id="${longButton.buttonId}"]`);
    await btn.click();
    await waitVoicesAtLeast(1);
    try {
      await page.locator('#soundstage-console [data-action="mixerMute"][data-channel="master"]').click();
      await page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.mute === true, null, { timeout: 5000 });
      const muted = await page.evaluate(() => {
        const pm = globalThis.Soundstage.playerMixer;
        const voice = globalThis.Soundstage.audioEngine.getActiveVoices()[0] ?? null;
        return {
          sessionMute: globalThis.Soundstage.sessionCoordinator.getSessionState().gmMixerState.mute,
          collectiveMute: pm.getCollectiveMix().mute,
          resolverGain: voice ? pm.resolveGain(voice) : null,
          voicesPlaying: globalThis.Soundstage.audioEngine.getActiveVoices().length
        };
      });
      assert.equal(muted.sessionMute, true);
      assert.equal(muted.collectiveMute, true);
      assert.equal(muted.resolverGain, 0);
      assert.ok(muted.voicesPlaying >= 1);

      await page.locator('#soundstage-console [data-action="mixerMute"][data-channel="master"]').click();
      await page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.mute === false, null, { timeout: 5000 });
      const unmuted = await page.evaluate(() => {
        const pm = globalThis.Soundstage.playerMixer;
        const voice = globalThis.Soundstage.audioEngine.getActiveVoices()[0] ?? null;
        return {
          sessionMute: globalThis.Soundstage.sessionCoordinator.getSessionState().gmMixerState.mute,
          resolverGain: voice ? pm.resolveGain(voice) : null
        };
      });
      assert.equal(unmuted.sessionMute, false);
      if (unmuted.resolverGain !== null) assert.ok(unmuted.resolverGain > 0);
      return { muted, unmuted };
    } finally {
      await page.locator("#soundstage-console .ss-stop-all").click().catch(() => {});
      await page.waitForTimeout(400);
      await page.locator('#soundstage-console [data-action="releaseSuspension"]').click().catch(() => {});
      await page.waitForTimeout(200);
    }
  });

  await step("Stop All stops playback and suspends automation", async () => {
    const btn = page.locator(`#soundstage-console .ss-sfx-btn[data-button-id="${longButton.buttonId}"]`);
    await btn.click();
    await waitVoicesAtLeast(1);
    await page.locator("#soundstage-console .ss-stop-all").click();
    await waitVoicesZero();
    await page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.suspended === true, null, { timeout: 5000 });
    const state = await page.evaluate(() => ({
      voices: globalThis.Soundstage.audioEngine.getActiveVoices().length,
      suspended: globalThis.Soundstage.sessionCoordinator.getSessionState().suspended,
      badge: document.querySelector("#soundstage-console .ss-status-badge.suspended")?.textContent.trim() ?? null,
      releaseButton: Boolean(document.querySelector('#soundstage-console [data-action="releaseSuspension"]')),
      generation: globalThis.Soundstage.audioEngine.generation
    }));
    assert.equal(state.voices, 0);
    assert.equal(state.suspended, true);
    assert.ok(state.badge && /Suspended/.test(state.badge));
    assert.equal(state.releaseButton, true);
    await page.locator('#soundstage-console [data-action="releaseSuspension"]').click();
    await page.waitForFunction(() => globalThis.Soundstage.sessionCoordinator.getSessionState()?.suspended === false, null, { timeout: 5000 });
    return state;
  });

  await step("library and buttons persist after reload", async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitReady();
    await waitSoundstage();
    await page.waitForTimeout(400);
    await openConsole();
    const state = await page.evaluate(() => {
      const c = game.settings.get("soundstage", "catalog") ?? {};
      return {
        assetsDom: [...document.querySelectorAll("#soundstage-console .ss-asset-name")].map((e) => e.textContent),
        buttonsDom: [...document.querySelectorAll("#soundstage-console .ss-sfx-btn .ss-sfx-name")].map((e) => e.textContent),
        catalog: { revision: c.revision, assets: Object.keys(c.assets ?? {}).length, buttons: Object.keys(c.sfxButtons ?? {}).length }
      };
    });
    assert.ok(state.assetsDom.includes(SHORT_FIXTURE.name));
    assert.ok(state.assetsDom.includes(LONG_FIXTURE.name));
    assert.ok(state.buttonsDom.includes(LONG_FIXTURE.name));
    return state;
  });

  await step("close the console from the window header and reopen it", async () => {
    await closeConsoleViaWindowHeader();
    const closed = await page.evaluate(() => ({
      windowPresent: Boolean(document.querySelector("#soundstage-console")),
      rendered: Boolean(globalThis.Soundstage.consoleUI.rendered)
    }));
    assert.equal(closed.windowPresent, false);
    assert.equal(closed.rendered, false);
    await openConsole();
    const reopened = await page.evaluate(() => ({
      rendered: Boolean(globalThis.Soundstage.consoleUI.rendered),
      wrapper: Boolean(document.querySelector("#soundstage-console .soundstage-console"))
    }));
    assert.equal(reopened.rendered, true);
    assert.equal(reopened.wrapper, true);
    return { closed, reopened };
  });

  await step("resize to 720x520 keeps tabs visible without horizontal overflow", async () => {
    await page.evaluate(async () => { await globalThis.Soundstage.consoleUI.setPosition({ width: 720, height: 520 }); });
    await page.waitForTimeout(400);
    const state = await page.evaluate(() => {
      const win = document.querySelector("#soundstage-console");
      const r = win.getBoundingClientRect();
      const bar = win.querySelector(".ss-tab-bar").getBoundingClientRect();
      const tabs = [...win.querySelectorAll(".ss-tab-btn")].map((b) => {
        const tr = b.getBoundingClientRect();
        return { text: b.textContent.trim(), inside: tr.left >= bar.left - 1 && tr.right <= bar.right + 1, w: Math.round(tr.width) };
      });
      const wrapper = win.querySelector(".soundstage-console");
      return {
        rect: { w: Math.round(r.width), h: Math.round(r.height) },
        tabs,
        overflow: {
          document: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          application: win.scrollWidth > win.clientWidth,
          wrapper: wrapper.scrollWidth > wrapper.clientWidth
        }
      };
    });
    assert.ok(state.rect.w <= 722 && state.rect.w >= 700, `unexpected width ${state.rect.w}`);
    assert.ok(state.tabs.every((t) => t.inside), `tab clipped at 720px: ${JSON.stringify(state.tabs)}`);
    assert.equal(state.overflow.document, false);
    assert.equal(state.overflow.application, false);
    assert.equal(state.overflow.wrapper, false);
    await mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.evaluate(() => game.tooltip?.deactivate?.());
    await page.mouse.move(1300, 820);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "rf02-after-720x520.png") });
    await page.evaluate(async () => { await globalThis.Soundstage.consoleUI.setPosition({ width: 900, height: 600 }); });
    await page.waitForTimeout(300);
    return state;
  });

  await step("take after screenshot at 1440x900", async () => {
    await page.locator('#soundstage-console [data-action="tabChange"][data-tab="sfx"]').click().catch(() => {});
    await page.evaluate(() => game.tooltip?.deactivate?.());
    await page.mouse.move(1300, 820);
    await page.waitForTimeout(800);
    const screenshot = path.join(SCREENSHOT_DIR, "rf02-after-1440x900.png");
    await page.screenshot({ path: screenshot });
    return { screenshot };
  });
} catch (error) {
  results.failure = error.message;
} finally {
  results.errors = [...new Set(results.errors)];
  results.finishedAt = new Date().toISOString();
  await browser.close().catch(() => {});
  console.log(JSON.stringify(results, null, 2));
  if (results.failure || results.errors.length) process.exitCode = 1;
}
