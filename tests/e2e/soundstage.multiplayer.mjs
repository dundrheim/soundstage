#!/usr/bin/env node
/**
 * Soundstage RF04 — reusable multi-client E2E on the authorized Foundry VTT v14 dev world.
 * Two independent Playwright contexts: GM (TestBotGM) and Player (TestBotPlayer).
 * Validates coordinator election, portrait convergence, simultaneous SFX playback,
 * volume/mute/Stop All propagation, permissions/spoofing rejection, duplicate commands/impulses,
 * reconnect/reload recovery and slider fluidity under propagation.
 *
 * Run:  node tests/e2e/soundstage.multiplayer.mjs
 * Env:  SOUNDSTAGE_URL, SOUNDSTAGE_GM, SOUNDSTAGE_PLAYER, SOUNDSTAGE_PASSWORD (default empty),
 *       SOUNDSTAGE_PLAYWRIGHT, SOUNDSTAGE_HEADFUL=1
 *
 * Dev world only; synthetic WAV fixture at runtime. Asserts observable engine/UI/session state;
 * physical audibility is NOT asserted. Restores permissionPolicy/mixer/suspension in finally.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const BASE_URL = process.env.SOUNDSTAGE_URL ?? "http://localhost:30000";
const GM_USER = process.env.SOUNDSTAGE_GM ?? "TestBotGM";
const PLAYER_USER = process.env.SOUNDSTAGE_PLAYER ?? "TestBotPlayer";
const PASSWORD = process.env.SOUNDSTAGE_PASSWORD ?? "";
const VIEWPORT = { width: 1280, height: 800 };
const FIXTURE = { name: "ss-rf04-tone-10s", seconds: 10.0, freq: 660 };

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
  return buf;
}

const { chromium } = loadPlaywright();
const browser = await chromium.launch({
  headless: process.env.SOUNDSTAGE_HEADFUL !== "1",
  args: ["--autoplay-policy=no-user-gesture-required"]
});
const results = {
  startedAt: new Date().toISOString(),
  viewport: VIEWPORT,
  environment: {},
  steps: [],
  latencySamples: {},
  audibility: "not measured (headless browser; engine/UI state observed only)",
  errors: []
};
const clients = {};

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

function addSample(kind, value) {
  if (!Number.isFinite(value)) return;
  (results.latencySamples[kind] ??= []).push(Math.round(value * 10) / 10);
}

function summarizeSamples(samples) {
  if (!samples || !samples.length) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    median: sorted[Math.floor(sorted.length / 2)],
    mean: Math.round((sum / sorted.length) * 10) / 10
  };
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
  await page.waitForFunction((name) => {
    const options = [...document.querySelectorAll("#join-username option")];
    return options.some((option) => !option.disabled && option.textContent.trim() === name);
  }, username, { timeout: 30000 });
  await page.selectOption("#join-username", { label: username });
  if (PASSWORD) await page.fill("#join-password", PASSWORD);
  await page.getByRole("button", { name: "Join Game Session" }).click();
  await page.waitForURL("**/game", { timeout: 30000 }).catch(() => {});
  await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120000 });
  await page.waitForFunction(() => Boolean(globalThis.Soundstage), null, { timeout: 20000 });
  await page.waitForFunction(() => {
    const ss = globalThis.Soundstage;
    return Boolean(ss?.sessionCoordinator?.getSessionState?.() && ss?.sessionTransport?._registered);
  }, null, { timeout: 20000 });
  await page.evaluate(() => ui.notifications?.clear?.());

  // Simulate a normal user gesture so Foundry audio is unlocked on this client.
  await page.mouse.click(VIEWPORT.width - 40, VIEWPORT.height - 40).catch(() => {});
  await page.waitForTimeout(150);
  return { context, page, errors, username };
}

const waitReady = (page) => page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120000 });
const waitSoundstage = (page) => page.waitForFunction(
  () => Boolean(globalThis.Soundstage?.sessionCoordinator?.getSessionState?.()),
  null,
  { timeout: 20000 }
);

function sessionSnapshot(page) {
  return page.evaluate(() => {
    const ss = globalThis.Soundstage;
    const state = ss.sessionCoordinator.getSessionState();
    const voices = ss.audioEngine.getActiveVoices().map((v) => ({
      instanceId: v.instanceId,
      buttonId: ss.sfxManager?._activeVoices?.get?.(v.instanceId)?.buttonId ?? v.buttonId ?? null,
      origin: v.origin,
      channel: v.channel,
      state: v.state,
      soundPlaying: v.sound?.playing ?? null,
      baseGain: v.baseGain
    }));
    return {
      userId: game.user?.id ?? null,
      userName: game.user?.name ?? null,
      isGM: Boolean(game.user?.isGM),
      isCoordinator: Boolean(ss.sessionCoordinator.isCoordinator?.()),
      coordinatorId: ss.sessionCoordinator.getCoordinatorId?.() ?? null,
      mandateRevision: state?.mandateRevision ?? null,
      sessionId: state?.sessionId ?? null,
      suspended: Boolean(state?.suspended),
      stopEpoch: Number(state?.stopEpoch) || 0,
      gmMixerState: { ...(state?.gmMixerState ?? {}) },
      collectiveMix: ss.playerMixer?.getCollectiveMix?.() ?? null,
      voices,
      generation: ss.audioEngine.generation,
      audioLocked: Boolean(game.audio?.locked)
    };
  });
}

async function waitSession(page, predicate, arg = null, timeout = 6000) {
  await page.waitForFunction(predicate, arg, { timeout });
}

async function openConsole(page) {
  const tool = page.locator('[data-tool="soundstageOpen"]').first();
  await tool.waitFor({ state: "attached", timeout: 15000 });
  if (!(await page.locator("#soundstage-console .soundstage-console").count())) {
    await tool.click();
  }
  await page.waitForFunction(() => {
    const app = globalThis.Soundstage?.consoleUI;
    return app?.rendered && document.querySelector("#soundstage-console .soundstage-console");
  }, null, { timeout: 20000 });
  await page.waitForTimeout(200);
}

async function ensureLibraryOpen(page) {
  const collapsed = await page.locator("#soundstage-console .ss-library")
    .evaluate((el) => el.classList.contains("collapsed"))
    .catch(() => false);
  if (collapsed) {
    await page.locator('#soundstage-console .ss-panel-header [data-action="libraryToggle"]').click();
    await page.waitForTimeout(150);
  }
}

async function ensureFixtureButton(gmPage, wavPath) {
  return gmPage.evaluate(async ({ name, bytes }) => {
    const catalog = () => game.settings.get("soundstage", "catalog") ?? {};
    const findAsset = () => Object.values(catalog().assets ?? {}).find((a) => a.name === name) ?? null;
    let asset = findAsset();
    let imported = false;
    if (!asset) {
      const u8 = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
      const file = new File([u8], `${name}.wav`, { type: "audio/wav" });
      const res = await globalThis.Soundstage.importManager.importFiles([file]);
      imported = true;
      asset = findAsset();
      if (!asset) throw new Error(`fixture import failed: ${JSON.stringify(res)}`);
    }
    const existing = Object.values(catalog().sfxButtons ?? {}).find((b) => b.assetId === asset.id);
    if (existing) {
      return { assetId: asset.id, buttonId: existing.id, imported, created: false };
    }
    const added = await globalThis.Soundstage.importManager.addAssetToSoundboard(asset.id);
    if (!added.success) throw new Error(`addAssetToSoundboard failed: ${added.error}`);
    return { assetId: asset.id, buttonId: added.buttonId, imported, created: true };
  }, { name: FIXTURE.name, bytes: writeWav(wavPath, FIXTURE.seconds, FIXTURE.freq).toString("base64") });
}

async function setMixerViaUi(gmPage, channel, value) {
  await gmPage.evaluate(({ channelId, val }) => {
    const input = document.querySelector(`#soundstage-console [data-action="mixerChange"][data-channel="${channelId}"]`);
    if (!input) throw new Error(`mixer input not found for ${channelId}`);
    input.value = String(val);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, { channelId: channel, val: value });
}

async function installMixerProbe(gmPage, channel) {
  await gmPage.evaluate((channelId) => {
    const app = globalThis.Soundstage.consoleUI;
    const coord = globalThis.Soundstage.sessionCoordinator;
    if (!window.__mixerProbeOrig) {
      window.__mixerProbeOrig = {
        render: app.render.bind(app),
        submit: coord.submitCommand.bind(coord),
        broadcast: coord.transport.broadcastPortrait.bind(coord.transport),
        settingsSet: game.settings.set.bind(game.settings)
      };
      app.render = (...args) => {
        if (window.__mixerProbe) window.__mixerProbe.stats.render++;
        return window.__mixerProbeOrig.render(...args);
      };
      coord.submitCommand = (command) => {
        if (window.__mixerProbe) window.__mixerProbe.stats.submit++;
        return window.__mixerProbeOrig.submit(command);
      };
      coord.transport.broadcastPortrait = (portrait) => {
        if (window.__mixerProbe) {
          window.__mixerProbe.stats.broadcast++;
          window.__mixerProbe.stats.lastBroadcast = JSON.parse(JSON.stringify(portrait?.gmMixerState ?? null));
        }
        return window.__mixerProbeOrig.broadcast(portrait);
      };
      game.settings.set = (...args) => {
        if (window.__mixerProbe) window.__mixerProbe.stats.settings++;
        return window.__mixerProbeOrig.settingsSet(...args);
      };
    }
    const el = document.querySelector(`#soundstage-console [data-action="mixerChange"][data-channel="${channelId}"]`);
    const output = el.closest(".ss-channel-row").querySelector(".ss-mixer-value");
    const probe = {
      channel: channelId,
      stats: { render: 0, submit: 0, broadcast: 0, settings: 0, inputs: 0, changes: 0, outMismatch: 0, fillMismatch: 0, focusLost: 0, detached: 0, lastBroadcast: null },
      trace: []
    };
    probe.onInput = () => {
      const stats = probe.stats;
      stats.inputs++;
      const pct = `${Math.round(Number(el.value) * 100)}%`;
      if (output.textContent !== pct) stats.outMismatch++;
      if (el.style.getPropertyValue("--ss-fill") !== pct) stats.fillMismatch++;
      if (document.activeElement !== el) stats.focusLost++;
      if (!el.isConnected) stats.detached++;
      probe.trace.push(Number(el.value));
    };
    probe.onChange = () => { probe.stats.changes++; };
    el.addEventListener("input", probe.onInput);
    el.addEventListener("change", probe.onChange);
    probe.el = el;
    window.__mixerProbe = probe;
    window.__userLayoutBefore = JSON.stringify(game.settings.get("soundstage", "userLayout") ?? null);
  }, channel);
}

function readMixerProbe(gmPage) {
  return gmPage.evaluate(() => {
    const probe = window.__mixerProbe;
    const el = probe.el;
    const current = document.querySelector(`#soundstage-console [data-action="mixerChange"][data-channel="${probe.channel}"]`);
    const mixer = globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState ?? {};
    return {
      channel: probe.channel,
      stats: { ...probe.stats },
      uniqueValues: new Set(probe.trace).size,
      finalInput: Number(current.value),
      finalOut: current.closest(".ss-channel-row").querySelector(".ss-mixer-value").textContent,
      finalFill: current.style.getPropertyValue("--ss-fill"),
      sessionValue: mixer[probe.channel] ?? null,
      collectiveValue: globalThis.Soundstage.playerMixer.getCollectiveMix()?.[probe.channel] ?? null,
      sameNode: current === el,
      connected: el.isConnected,
      activeIsInput: document.activeElement === el,
      userLayoutUnchanged: JSON.stringify(game.settings.get("soundstage", "userLayout") ?? null) === window.__userLayoutBefore
    };
  });
}

async function readPolicy(gmPage) {
  return gmPage.evaluate(() => game.settings.get("soundstage", "permissionPolicy"));
}

async function writePolicy(gmPage, policy) {
  return gmPage.evaluate(async (p) => {
    await game.settings.set("soundstage", "permissionPolicy", p);
    return game.settings.get("soundstage", "permissionPolicy");
  }, policy);
}

async function stopAllVoicesBoth(gmPage, playerPage) {
  await gmPage.evaluate(async () => {
    await globalThis.Soundstage.sfxManager.stopAll();
    const state = globalThis.Soundstage.sessionCoordinator.getSessionState();
    if (state?.suspended) {
      await globalThis.Soundstage.sessionCoordinator.submitCommand({ type: "releaseSuspension" });
    }
  }).catch(() => {});
  await playerPage.evaluate(async () => {
    await globalThis.Soundstage.sfxManager.stopAll();
  }).catch(() => {});
}

/** Latency measured between in-page timestamps (GM broadcast vs player receipt). */
async function measurePortraitLatency(gmPage, playerPage, selector) {
  const gmAt = await gmPage.evaluate((sel) => {
    const rows = window.__ssBroadcastLog ?? [];
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      if (sel.kind === "mixer") {
        if (Math.abs((row.mixer?.[sel.key] ?? -1) - sel.value) < 0.001) return row.at;
      } else if (sel.kind === "suspended") {
        if (row.suspended === sel.value) return row.at;
      } else if (sel.kind === "stopEpoch") {
        if (row.stopEpoch === sel.value) return row.at;
      }
    }
    return null;
  }, selector);
  if (gmAt === null) return null;
  const playerAt = await playerPage.evaluate((sel) => {
    const rows = window.__ssPortraitLog ?? [];
    for (const row of rows) {
      if (row.at < sel.afterAt - 5) continue;
      if (sel.kind === "mixer") {
        if (Math.abs((row.mixer?.[sel.key] ?? -1) - sel.value) < 0.001) return row.at;
      } else if (sel.kind === "suspended") {
        if (row.suspended === sel.value) return row.at;
      } else if (sel.kind === "stopEpoch") {
        if (row.stopEpoch === sel.value) return row.at;
      }
    }
    return null;
  }, { ...selector, afterAt: gmAt });
  if (playerAt === null) return null;
  return Math.max(0, playerAt - gmAt);
}

let gm;
let player;
let fixture;
let originalPolicy;
let gmUserId;
let playerUserId;
let buttonId;

try {
  await step("connect GM in its own browser context", async () => {
    gm = clients.gm = await connect(GM_USER);
    const snap = await sessionSnapshot(gm.page);
    gmUserId = snap.userId;
    const info = await gm.page.evaluate(() => ({
      build: game.release?.build,
      version: game.release?.version,
      world: game.world?.id,
      system: game.system?.id,
      moduleActive: Boolean(game.modules.get("soundstage")?.active),
      activeGM: game.users.activeGM?.id ?? null
    }));
    results.environment = info;
    assert.equal(info.moduleActive, true, "soundstage module inactive");
    assert.equal(snap.isGM, true, "GM account has no GM role");
    assert.equal(snap.isCoordinator, true, "GM is not the coordinator");
    assert.equal(snap.coordinatorId, gmUserId);
    originalPolicy = await readPolicy(gm.page);
    return { ...info, snapshot: { ...snap, userId: snap.userName } };
  });

  await step("ensure reusable SFX fixture button in dev catalog", async () => {
    const wavPath = path.join(tmpdir(), `${FIXTURE.name}.wav`);
    fixture = await ensureFixtureButton(gm.page, wavPath);
    buttonId = fixture.buttonId;
    assert.ok(buttonId, "fixture button id missing");
    return { ...fixture, buttonId };
  });

  await step("connect player in a second context and verify coordinator election", async () => {
    player = clients.player = await connect(PLAYER_USER);
    const snap = await sessionSnapshot(player.page);
    playerUserId = snap.userId;
    assert.equal(snap.isGM, false, "player account has GM role");
    assert.equal(snap.isCoordinator, false, "player elected itself coordinator");
    assert.equal(snap.coordinatorId, gmUserId, "player coordinator differs from GM");
    assert.equal(snap.sessionId, (await sessionSnapshot(gm.page)).sessionId, "initial portrait not synced");
    return {
      userName: snap.userName,
      isCoordinator: snap.isCoordinator,
      coordinatorIdIsGM: snap.coordinatorId === gmUserId,
      mandatesMatch: snap.mandateRevision === (await sessionSnapshot(gm.page)).mandateRevision,
      audioLocked: snap.audioLocked
    };
  });

  await step("open GM Director Console and install latency probes on both clients", async () => {
    await openConsole(gm.page);
    await gm.page.evaluate(() => {
      window.__ssBroadcastLog = [];
      window.__ssImpulseBroadcastLog = [];
      const coord = globalThis.Soundstage.sessionCoordinator;
      const transport = coord.transport;
      const origPortrait = transport.broadcastPortrait.bind(transport);
      transport.broadcastPortrait = (portrait) => {
        window.__ssBroadcastLog.push({
          at: Date.now(),
          mixer: JSON.parse(JSON.stringify(portrait?.gmMixerState ?? {})),
          suspended: Boolean(portrait?.suspended),
          stopEpoch: Number(portrait?.stopEpoch) || 0
        });
        return origPortrait(portrait);
      };
      const origImpulse = transport.broadcastImpulse.bind(transport);
      transport.broadcastImpulse = (impulse) => {
        window.__ssImpulseBroadcastLog.push({ at: Date.now(), buttonId: impulse?.buttonId ?? null });
        return origImpulse(impulse);
      };
    });
    await player.page.evaluate(() => {
      window.__ssLatency = [];
      window.__ssPortraitLog = [];
      window.__ssImpulseRecvAt = [];
      const coord = globalThis.Soundstage.sessionCoordinator;
      coord.subscribeToPortraits((state) => {
        if (state?.type === "impulse") return;
        window.__ssPortraitLog.push({
          at: Date.now(),
          mixer: JSON.parse(JSON.stringify(state?.gmMixerState ?? {})),
          suspended: Boolean(state?.suspended),
          stopEpoch: Number(state?.stopEpoch) || 0
        });
      });
      const transport = coord.transport;
      const origHandle = transport._handleMessage.bind(transport);
      transport._handleMessage = (data, senderId) => {
        if (data?.type === "impulse") window.__ssImpulseRecvAt.push({ at: Date.now(), buttonId: data?.payload?.buttonId ?? null });
        return origHandle(data, senderId);
      };
      const sfx = globalThis.Soundstage.sfxManager;
      const original = sfx.handleImpulse.bind(sfx);
      sfx.handleImpulse = async (impulse, senderId) => {
        const receivedAt = Date.now();
        const before = globalThis.Soundstage.audioEngine.getActiveVoices().length;
        const result = await original(impulse, senderId);
        const after = globalThis.Soundstage.audioEngine.getActiveVoices().length;
        if (after > before) window.__ssLatency.push({ receivedAt, playedAt: Date.now(), buttonId: impulse?.buttonId ?? null });
        return result;
      };
    });
    return { consoleOpen: true, probes: ["gm.broadcastPortrait", "gm.broadcastImpulse", "player.portraitLog", "player.impulseRecv", "player.handleImpulse"] };
  });

  await step("propagate GM channel volume to player session and personal mixer", async () => {
    const samples = [];
    for (const value of [0.42, 0.65, 0.3]) {
      await setMixerViaUi(gm.page, "sfx", value);
      await waitSession(player.page, (v) => Math.abs((globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.sfx ?? -1) - v) < 0.001, value);
      const playerState = await sessionSnapshot(player.page);
      const latency = await measurePortraitLatency(gm.page, player.page, { kind: "mixer", key: "sfx", value });
      samples.push(latency);
      addSample("portraitVolumeGmBroadcastToPlayerMs", latency);
      assert.ok(Math.abs(playerState.gmMixerState.sfx - value) < 0.001, "player session value diverged");
      assert.ok(Math.abs(playerState.collectiveMix.sfx - value) < 0.001, "player personal mixer not updated");
      assert.ok(Math.abs(playerState.gmMixerState.master - (await sessionSnapshot(gm.page)).gmMixerState.master) < 0.001);
    }
    // Restore sfx to a known value for the next step and let it propagate.
    await setMixerViaUi(gm.page, "sfx", 1);
    await waitSession(player.page, () => Math.abs((globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.sfx ?? -1) - 1) < 0.001);
    return { samples, finalPlayerMixer: (await sessionSnapshot(player.page)).gmMixerState };
  });

  await step("GM slider drag stays fluid and propagates final value to player", async () => {
    await gm.page.evaluate(async () => { await globalThis.Soundstage.consoleUI.setPosition({ width: 900, height: 600 }); });
    await gm.page.waitForTimeout(300);
    await installMixerProbe(gm.page, "master");
    const input = gm.page.locator('#soundstage-console [data-action="mixerChange"][data-channel="master"]');
    const box = await input.boundingBox();
    const intentAt = Date.now();
    await gm.page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
    await gm.page.mouse.down();
    for (let i = 1; i <= 18; i++) {
      await gm.page.mouse.move(box.x + box.width * (0.2 + 0.6 * i / 18), box.y + box.height / 2);
      await gm.page.waitForTimeout(25);
    }
    await gm.page.mouse.up();
    await waitSession(gm.page, () => {
      const el = document.querySelector('#soundstage-console [data-action="mixerChange"][data-channel="master"]');
      const state = globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.master ?? 1;
      return Math.abs(state - Number(el.value)) < 0.011;
    });
    await gm.page.waitForTimeout(150);
    const probe = await readMixerProbe(gm.page);
    assert.equal(probe.stats.render, 0, "console re-rendered during drag");
    assert.equal(probe.stats.detached, 0, "slider detached during drag");
    assert.equal(probe.stats.focusLost, 0, "slider lost focus during drag");
    assert.equal(probe.stats.outMismatch, 0);
    assert.equal(probe.stats.fillMismatch, 0);
    assert.equal(probe.stats.settings, 0, "settings written during drag");
    assert.equal(probe.userLayoutUnchanged, true);
    assert.ok(probe.stats.inputs >= 8, `too few inputs: ${probe.stats.inputs}`);
    assert.ok(probe.uniqueValues >= 6, `slider did not move continuously: ${probe.uniqueValues}`);
    assert.ok(probe.stats.submit >= 1 && probe.stats.submit <= probe.stats.inputs + 1);
    assert.equal(probe.stats.broadcast, probe.stats.submit);
    assert.equal(probe.sameNode, true);
    assert.equal(probe.connected, true);
    assert.ok(Math.abs(probe.finalInput - probe.sessionValue) < 0.001);
    const finalMaster = probe.finalInput;
    await waitSession(player.page, (v) => Math.abs((globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.master ?? -1) - v) < 0.001, finalMaster);
    const playerSnap = await sessionSnapshot(player.page);
    const propagateMs = await measurePortraitLatency(gm.page, player.page, { kind: "mixer", key: "master", value: finalMaster });
    addSample("portraitSliderFinalGmBroadcastToPlayerMs", propagateMs);
    assert.ok(Math.abs(playerSnap.gmMixerState.master - finalMaster) < 0.001, "player did not receive final slider value");
    assert.ok(Math.abs(playerSnap.collectiveMix.master - finalMaster) < 0.001, "player mixer master not synced");
    const pct = `${Math.round(finalMaster * 100)}%`;
    assert.equal(probe.finalOut, pct);
    assert.equal(probe.finalFill, pct);
    return { probe, finalMaster, propagateMs, playerMaster: playerSnap.gmMixerState.master, audioLocked: { gm: (await sessionSnapshot(gm.page)).audioLocked, player: playerSnap.audioLocked } };
  });

  await step("mute and unmute propagate without stopping player playback", async () => {
    await stopAllVoicesBoth(gm.page, player.page);
    const btn = gm.page.locator(`#soundstage-console .ss-sfx-btn[data-button-id="${buttonId}"]`);
    await btn.click();
    await waitSession(gm.page, () => globalThis.Soundstage.audioEngine.getActiveVoices().length >= 1);
    await waitSession(player.page, () => globalThis.Soundstage.audioEngine.getActiveVoices().length >= 1);

    await gm.page.locator('#soundstage-console [data-action="mixerMute"][data-channel="master"]').click();
    await waitSession(player.page, () => globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.mute === true);
    addSample("portraitMuteGmBroadcastToPlayerMs", await measurePortraitLatency(gm.page, player.page, { kind: "mixer", key: "mute", value: true }));
    const muted = await player.page.evaluate(() => {
      const voices = globalThis.Soundstage.audioEngine.getActiveVoices();
      const voice = voices[0] ?? null;
      return {
        voices: voices.length,
        soundPlaying: voice?.sound?.playing ?? null,
        state: voice?.state ?? null,
        gain: voice ? globalThis.Soundstage.playerMixer.resolveGain(voice) : null,
        collectiveMute: globalThis.Soundstage.playerMixer.getCollectiveMix().mute
      };
    });
    assert.equal(muted.collectiveMute, true);
    assert.equal(muted.voices >= 1, true, "voice stopped instead of muted");
    assert.equal(muted.gain, 0, "muted player gain is not zero");
    assert.equal(muted.soundPlaying, true, "muted voice is not still playing");
    assert.equal((await sessionSnapshot(gm.page)).gmMixerState.mute, true);

    await gm.page.locator('#soundstage-console [data-action="mixerMute"][data-channel="master"]').click();
    await waitSession(player.page, () => globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.mute === false);
    addSample("portraitUnmuteGmBroadcastToPlayerMs", await measurePortraitLatency(gm.page, player.page, { kind: "mixer", key: "mute", value: false }));
    const unmuted = await player.page.evaluate(() => {
      const voices = globalThis.Soundstage.audioEngine.getActiveVoices();
      const voice = voices[0] ?? null;
      return {
        voices: voices.length,
        gain: voice ? globalThis.Soundstage.playerMixer.resolveGain(voice) : null,
        collectiveMute: globalThis.Soundstage.playerMixer.getCollectiveMix().mute
      };
    });
    assert.equal(unmuted.collectiveMute, false);
    if (unmuted.gain !== null) assert.ok(unmuted.gain > 0, "unmuted gain did not return");
    await stopAllVoicesBoth(gm.page, player.page);
    return { muted, unmuted };
  });

  await step("simultaneous SFX playback and overlap on GM and player with latency", async () => {
    await stopAllVoicesBoth(gm.page, player.page);
    await player.page.evaluate(() => { window.__ssLatency = []; });
    const btn = gm.page.locator(`#soundstage-console .ss-sfx-btn[data-button-id="${buttonId}"]`);
    const latencies = [];

    for (let click = 1; click <= 2; click++) {
      await btn.click();
      await waitSession(gm.page, (n) => globalThis.Soundstage.audioEngine.getActiveVoices().length >= n, click);
      await waitSession(player.page, (n) => globalThis.Soundstage.audioEngine.getActiveVoices().length >= n, click);
      const gmBroadcastAt = await gm.page.evaluate(() => window.__ssImpulseBroadcastLog.at(-1)?.at ?? null);
      const playerRecvAt = await player.page.evaluate((afterAt) => (window.__ssImpulseRecvAt ?? []).find((r) => r.at >= afterAt - 5)?.at ?? null, gmBroadcastAt);
      const playerLat = await player.page.evaluate(() => window.__ssLatency.slice());
      const latest = playerLat[playerLat.length - 1];
      assert.ok(latest, "player latency probe recorded no play");
      assert.ok(gmBroadcastAt !== null && playerRecvAt !== null, "impulse transport timestamp missing");
      const transportMs = Math.max(0, playerRecvAt - gmBroadcastAt);
      const playOpenMs = Math.max(0, latest.playedAt - latest.receivedAt);
      latencies.push({ transportMs, playOpenMs });
      addSample("impulseGmBroadcastToPlayerReceiveMs", transportMs);
      addSample("playerImpulseReceiveToVoicePlayingMs", playOpenMs);
      await gm.page.waitForTimeout(150);
    }

    const gmSnap = await sessionSnapshot(gm.page);
    const playerSnap = await sessionSnapshot(player.page);
    assert.equal(gmSnap.voices.length, 2, `GM expected 2 overlapping voices, got ${gmSnap.voices.length}`);
    assert.equal(playerSnap.voices.length, 2, `player expected 2 overlapping voices, got ${playerSnap.voices.length}`);
    assert.equal(new Set(gmSnap.voices.map((v) => v.instanceId)).size, 2);
    assert.equal(new Set(playerSnap.voices.map((v) => v.instanceId)).size, 2);
    assert.ok(gmSnap.voices.every((v) => v.buttonId === buttonId && v.state === "playing"));
    assert.ok(playerSnap.voices.every((v) => v.buttonId === buttonId && v.state === "playing" && v.origin === "collective"));
    assert.ok(playerSnap.voices.every((v) => v.soundPlaying === true), "player Sound not playing");
    return {
      latencies,
      gmVoices: gmSnap.voices,
      playerVoices: playerSnap.voices,
      audioLocked: { gm: gmSnap.audioLocked, player: playerSnap.audioLocked }
    };
  });

  await step("Stop All stops SFX on both clients, suspends session and invalidates stale impulses", async () => {
    // Ensure at least one collective voice exists on both clients.
    if ((await sessionSnapshot(gm.page)).voices.length === 0) {
      await gm.page.locator(`#soundstage-console .ss-sfx-btn[data-button-id="${buttonId}"]`).click();
      await waitSession(gm.page, () => globalThis.Soundstage.audioEngine.getActiveVoices().length >= 1);
      await waitSession(player.page, () => globalThis.Soundstage.audioEngine.getActiveVoices().length >= 1);
    }
    const before = await sessionSnapshot(gm.page);
    const oldEpoch = before.stopEpoch;
    await gm.page.locator("#soundstage-console .ss-stop-all").click();
    await waitSession(gm.page, () => globalThis.Soundstage.sessionCoordinator.getSessionState()?.suspended === true);
    await waitSession(player.page, () => globalThis.Soundstage.sessionCoordinator.getSessionState()?.suspended === true);
    await waitSession(gm.page, () => globalThis.Soundstage.audioEngine.getActiveVoices().length === 0);
    await waitSession(player.page, () => globalThis.Soundstage.audioEngine.getActiveVoices().length === 0);
    const stopMs = await measurePortraitLatency(gm.page, player.page, { kind: "stopEpoch", value: oldEpoch + 1 });
    addSample("portraitStopAllGmBroadcastToPlayerMs", stopMs);

    const gmSnap = await sessionSnapshot(gm.page);
    const playerSnap = await sessionSnapshot(player.page);
    assert.equal(gmSnap.voices.length, 0, `gm voices ${gmSnap.voices.length}`);
    assert.equal(playerSnap.voices.length, 0, `player voices ${playerSnap.voices.length}`);
    assert.equal(gmSnap.suspended, true, `gm suspended ${gmSnap.suspended}`);
    assert.equal(playerSnap.suspended, true, `player suspended ${playerSnap.suspended}`);
    assert.equal(gmSnap.stopEpoch, oldEpoch + 1, `gm stopEpoch ${gmSnap.stopEpoch} old ${oldEpoch}`);
    assert.equal(playerSnap.stopEpoch, oldEpoch + 1, `player stopEpoch ${playerSnap.stopEpoch} old ${oldEpoch}`);

    // A stale impulse (old stopEpoch) sent directly by the GM must be ignored by the player.
    await gm.page.evaluate(({ buttonId: bid, assetId, stopEpoch }) => {
      game.socket.emit("module.soundstage", {
        type: "impulse",
        impulseId: `stale-${Date.now()}`,
        timestamp: Date.now(),
        payload: { type: "sfx", buttonId: bid, assetId, stopEpoch, senderId: game.user.id }
      });
    }, { buttonId, assetId: fixture.assetId, stopEpoch: oldEpoch });
    await player.page.waitForTimeout(700);
    const afterStale = await sessionSnapshot(player.page);
    assert.equal(afterStale.voices.length, 0, "stale impulse played on player");
    assert.equal((await sessionSnapshot(gm.page)).voices.length, 0);

    await gm.page.locator('#soundstage-console [data-action="releaseSuspension"]').click({ timeout: 8000 });
    await waitSession(gm.page, () => globalThis.Soundstage.sessionCoordinator.getSessionState()?.suspended === false);
    await waitSession(player.page, () => globalThis.Soundstage.sessionCoordinator.getSessionState()?.suspended === false);
    const releaseMs = await measurePortraitLatency(gm.page, player.page, { kind: "suspended", value: false });
    addSample("portraitReleaseSuspensionGmBroadcastToPlayerMs", releaseMs);
    return {
      stopMs,
      oldEpoch,
      gmStopEpoch: gmSnap.stopEpoch,
      playerStopEpoch: playerSnap.stopEpoch,
      playerGeneration: playerSnap.generation,
      afterStaleVoices: afterStale.voices.length
    };
  });

  await step("permissions: unauthorized player trigger and direct command are rejected", async () => {
    await stopAllVoicesBoth(gm.page, player.page);
    const baseRevision = Number(originalPolicy?.revision) || 0;
    await writePolicy(gm.page, { revision: baseRevision + 10, rules: {} });
    await waitSession(player.page, ({ userId, bid }) => globalThis.Soundstage.permissionManager.can(userId, "play", "sfx", bid) === false, { userId: playerUserId, bid: buttonId });

    const before = await sessionSnapshot(gm.page);
    const trigger = await player.page.evaluate(async (bid) => {
      try {
        return await globalThis.Soundstage.sfxManager.triggerButton(bid);
      } catch (error) {
        return { success: false, error: error.message };
      }
    }, buttonId);
    assert.equal(trigger.success, false);
    assert.equal(trigger.error, "Permission denied");
    await player.page.waitForTimeout(250);
    assert.equal((await sessionSnapshot(gm.page)).voices.length, 0, "unauthorized trigger played on GM");
    assert.equal((await sessionSnapshot(player.page)).voices.length, 0, "unauthorized trigger played locally");

    const intentAt = Date.now();
    const commandResult = await player.page.evaluate(() => globalThis.Soundstage.sessionCoordinator.submitCommand({
      type: "setMixerState",
      gmMixerState: { master: 0.2, sfx: 0.2, ambience: 1, music: 0.2, mute: false }
    }));
    const commandMs = Date.now() - intentAt;
    addSample("playerCommandRejectResponseMs", commandMs);
    assert.equal(commandResult.success, false);
    assert.equal(commandResult.error, "Permission denied");
    const after = await sessionSnapshot(gm.page);
    assert.deepEqual(after.gmMixerState, before.gmMixerState, "unauthorized command mutated GM mixer");
    assert.equal((await sessionSnapshot(player.page)).gmMixerState.master, before.gmMixerState.master);
    return { trigger, commandResult, commandMs };
  });

  await step("permissions: forged authorship and forged impulse are rejected using attested sender", async () => {
    const before = await sessionSnapshot(gm.page);
    await player.page.evaluate(() => {
      window.__ssResponses = [];
      if (!window.__ssResponseProbe) {
        window.__ssResponseProbe = true;
        game.socket.on("module.soundstage", (data, senderId) => {
          if (data?.type === "response") {
            window.__ssResponses.push({ responseTo: data.responseTo, payload: data.payload, senderId });
          }
        });
      }
    });

    const forgedId = `forged-${Date.now()}`;
    await player.page.evaluate(({ gmId, cmdId }) => {
      game.socket.emit("module.soundstage", {
        type: "command",
        commandId: cmdId,
        timestamp: Date.now(),
        userId: gmId,
        payload: {
          type: "setMixerState",
          authorId: gmId,
          gmMixerState: { master: 0.11, sfx: 0.11, ambience: 1, music: 1, mute: false }
        }
      });
    }, { gmId: gmUserId, cmdId: forgedId });
    await player.page.waitForFunction(({ cmdId, gmId }) => (window.__ssResponses ?? []).some((r) => r.responseTo === cmdId && r.senderId === gmId), { cmdId: forgedId, gmId: gmUserId }, { timeout: 5000 });
    const forgedResponse = await player.page.evaluate((cmdId) => {
      const rows = (window.__ssResponses ?? []).filter((r) => r.responseTo === cmdId);
      return rows.map((r) => ({ senderIsGm: r.senderId === globalThis.game.users.activeGM?.id, success: r.payload?.success, error: r.payload?.error }));
    }, forgedId);
    const fromCoordinator = forgedResponse.find((r) => r.senderIsGm);
    assert.ok(fromCoordinator, "no response from elected coordinator");
    assert.equal(fromCoordinator.success, false, "forged command was accepted");
    assert.equal(fromCoordinator.error, "Author mismatch");
    assert.deepEqual((await sessionSnapshot(gm.page)).gmMixerState, before.gmMixerState, "forged command mutated state");

    // Envelope claim only (no payload.authorId) must be evaluated as the attested player.
    const forgedId2 = `forged-envelope-${Date.now()}`;
    await player.page.evaluate(({ gmId, cmdId }) => {
      game.socket.emit("module.soundstage", {
        type: "command",
        commandId: cmdId,
        timestamp: Date.now(),
        userId: gmId,
        payload: { type: "setMixerState", gmMixerState: { master: 0.12, sfx: 0.12, ambience: 1, music: 1, mute: false } }
      });
    }, { gmId: gmUserId, cmdId: forgedId2 });
    await player.page.waitForFunction(({ cmdId, gmId }) => (window.__ssResponses ?? []).some((r) => r.responseTo === cmdId && r.senderId === gmId), { cmdId: forgedId2, gmId: gmUserId }, { timeout: 5000 });
    const envelopeResponse = await player.page.evaluate((cmdId) => {
      const r = (window.__ssResponses ?? []).find((row) => row.responseTo === cmdId && row.senderId === globalThis.game.users.activeGM?.id);
      return r?.payload ?? null;
    }, forgedId2);
    assert.equal(envelopeResponse.success, false);
    assert.equal(envelopeResponse.error, "Permission denied");
    assert.deepEqual((await sessionSnapshot(gm.page)).gmMixerState, before.gmMixerState);

    // Forged collective impulse from a player without SFX permission must not play anywhere.
    const epoch = before.stopEpoch;
    await player.page.evaluate(({ gmId, bid, assetId, stopEpoch }) => {
      game.socket.emit("module.soundstage", {
        type: "impulse",
        impulseId: `forged-impulse-${Date.now()}`,
        timestamp: Date.now(),
        userId: gmId,
        payload: { type: "sfx", buttonId: bid, assetId, locator: "sounds/hit.ogg", stopEpoch, senderId: gmId }
      });
    }, { gmId: gmUserId, bid: buttonId, assetId: fixture.assetId, stopEpoch: epoch });
    await gm.page.waitForTimeout(800);
    assert.equal((await sessionSnapshot(gm.page)).voices.length, 0, "forged impulse played on GM");
    assert.equal((await sessionSnapshot(player.page)).voices.length, 0, "forged impulse played on player");
    return { forgedResponse, envelopeResponse };
  });

  await step("permissions: explicit grant authorizes collective SFX and revocation denies again", async () => {
    await stopAllVoicesBoth(gm.page, player.page);
    const currentPolicy = await readPolicy(gm.page);
    const grantRevision = (Number(currentPolicy?.revision) || 0) + 1;
    await writePolicy(gm.page, {
      revision: grantRevision,
      rules: { [playerUserId]: { play: { sfx: [buttonId] } } }
    });
    await waitSession(player.page, ({ userId, bid }) => globalThis.Soundstage.permissionManager.can(userId, "play", "sfx", bid) === true, { userId: playerUserId, bid: buttonId });

    const policyCheck = await player.page.evaluate(({ userId, bid }) => ({
      granted: globalThis.Soundstage.permissionManager.can(userId, "play", "sfx", bid),
      otherTarget: globalThis.Soundstage.permissionManager.can(userId, "play", "sfx", "other-button-id"),
      stopAll: globalThis.Soundstage.permissionManager.can(userId, "stopAll", "global", null)
    }), { userId: playerUserId, bid: buttonId });
    assert.equal(policyCheck.granted, true);
    assert.equal(policyCheck.otherTarget, false);
    assert.equal(policyCheck.stopAll, false);

    const intentAt = Date.now();
    const trigger = await player.page.evaluate(async (bid) => globalThis.Soundstage.sfxManager.triggerButton(bid), buttonId);
    assert.equal(trigger.success, true, `authorized trigger failed: ${trigger.error ?? "unknown"}`);
    await waitSession(player.page, () => globalThis.Soundstage.audioEngine.getActiveVoices().length >= 1);
    await waitSession(gm.page, () => globalThis.Soundstage.audioEngine.getActiveVoices().length >= 1);
    const playerToGmMs = Date.now() - intentAt;
    addSample("authorizedPlayerSfxToGmPlayObservedMs", playerToGmMs);
    const gmSnap = await sessionSnapshot(gm.page);
    assert.equal(gmSnap.voices.length, 1);
    assert.equal(gmSnap.voices[0].buttonId, buttonId);
    assert.equal(gmSnap.voices[0].origin, "collective");

    // Revocation: restore the original policy and verify the player is denied again.
    await stopAllVoicesBoth(gm.page, player.page);
    await writePolicy(gm.page, {
      revision: grantRevision + 1,
      rules: originalPolicy?.rules ?? {}
    });
    await waitSession(player.page, ({ userId, bid }) => globalThis.Soundstage.permissionManager.can(userId, "play", "sfx", bid) === false, { userId: playerUserId, bid: buttonId });
    const revoked = await player.page.evaluate(async (bid) => globalThis.Soundstage.sfxManager.triggerButton(bid), buttonId);
    assert.equal(revoked.success, false);
    assert.equal(revoked.error, "Permission denied");
    await player.page.waitForTimeout(250);
    assert.equal((await sessionSnapshot(gm.page)).voices.length, 0);
    return { policyCheck, trigger, playerToGmMs, revoked };
  });

  await step("duplicate commandId is deduplicated and concurrent burst converges on both clients", async () => {
    await stopAllVoicesBoth(gm.page, player.page);
    const dupResult = await gm.page.evaluate(async () => {
      const coord = globalThis.Soundstage.sessionCoordinator;
      const cmd = {
        commandId: `rf04-dup-${Date.now()}`,
        type: "setMixerState",
        gmMixerState: { master: 1, sfx: 1, ambience: 1, music: 0.55, mute: false }
      };
      const before = coord.transport.broadcastPortrait;
      let broadcastCount = 0;
      coord.transport.broadcastPortrait = (portrait) => { broadcastCount++; return before(portrait); };
      try {
        const [first, second] = await Promise.all([coord.submitCommand(cmd), coord.submitCommand(cmd)]);
        return { first, second, broadcastCount };
      } finally {
        coord.transport.broadcastPortrait = before;
      }
    });
    assert.equal(dupResult.first.success, true);
    assert.equal(dupResult.second.success, true);
    assert.equal(dupResult.broadcastCount, 1, "duplicate command broadcast more than once");
    assert.ok(dupResult.first.deduplicated === true || dupResult.second.deduplicated === true, "duplicate command was not deduplicated");
    await waitSession(player.page, () => Math.abs((globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.music ?? -1) - 0.55) < 0.001);

    const burst = await gm.page.evaluate(async () => {
      const coord = globalThis.Soundstage.sessionCoordinator;
      const commands = [];
      for (let i = 1; i <= 10; i++) {
        commands.push(coord.submitCommand({
          commandId: `rf04-burst-${Date.now()}-${i}`,
          type: "setMixerState",
          gmMixerState: { master: 1, sfx: 1, ambience: 1, music: Number((i * 0.05).toFixed(2)), mute: false }
        }));
      }
      return Promise.all(commands);
    });
    assert.ok(burst.every((r) => r.success), "one burst command failed");
    const expectedMusic = 0.5;
    const burstAt = Date.now();
    await waitSession(gm.page, (v) => Math.abs((globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.music ?? -1) - v) < 0.001, expectedMusic);
    await waitSession(player.page, (v) => Math.abs((globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.music ?? -1) - v) < 0.001, expectedMusic);
    addSample("burstConvergenceGmToPlayerMs", Date.now() - burstAt);
    const gmMusic = (await sessionSnapshot(gm.page)).gmMixerState.music;
    const playerMusic = (await sessionSnapshot(player.page)).gmMixerState.music;
    assert.ok(Math.abs(gmMusic - expectedMusic) < 0.001, `final GM music ${gmMusic}`);
    assert.ok(Math.abs(playerMusic - expectedMusic) < 0.001, `final player music ${playerMusic}`);
    return { dupResult, burstSuccesses: burst.length, expectedMusic, gmMusic, playerMusic };
  });

  await step("duplicate impulseId plays once on player (no duplicate triggers)", async () => {
    await stopAllVoicesBoth(gm.page, player.page);
    const session = await sessionSnapshot(gm.page);
    const impulseId = `rf04-dup-impulse-${Date.now()}`;
    await gm.page.evaluate(({ buttonId: bid, assetId, stopEpoch, impulseId: iid }) => {
      const message = {
        type: "impulse",
        impulseId: iid,
        timestamp: Date.now(),
        payload: { type: "sfx", buttonId: bid, assetId, stopEpoch, senderId: game.user.id }
      };
      game.socket.emit("module.soundstage", message);
      game.socket.emit("module.soundstage", message);
    }, { buttonId, assetId: fixture.assetId, stopEpoch: session.stopEpoch, impulseId });
    await waitSession(player.page, () => globalThis.Soundstage.audioEngine.getActiveVoices().length >= 1);
    await player.page.waitForTimeout(500);
    const playerVoices = (await sessionSnapshot(player.page)).voices.length;
    assert.equal(playerVoices, 1, `duplicate impulse created ${playerVoices} voices`);
    assert.equal((await sessionSnapshot(gm.page)).voices.length, 0, "sender should not play its own raw impulse");
    await stopAllVoicesBoth(gm.page, player.page);
    return { impulseId, playerVoices };
  });

  await step("player reload reconnect recovers portrait state without replaying old SFX", async () => {
    await stopAllVoicesBoth(gm.page, player.page);
    await gm.page.evaluate(async () => {
      await globalThis.Soundstage.sessionCoordinator.submitCommand({
        type: "setMixerState",
        gmMixerState: { master: 0.75, sfx: 0.33, ambience: 1, music: 0.2, mute: false }
      });
    });
    await waitSession(player.page, () => Math.abs((globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.sfx ?? -1) - 0.33) < 0.001);
    await gm.page.locator(`#soundstage-console .ss-sfx-btn[data-button-id="${buttonId}"]`).click();
    await waitSession(gm.page, () => globalThis.Soundstage.audioEngine.getActiveVoices().length >= 1);
    await waitSession(player.page, () => globalThis.Soundstage.audioEngine.getActiveVoices().length >= 1);
    const gmBefore = await sessionSnapshot(gm.page);
    assert.ok(gmBefore.voices.length >= 1, "expected active voice before player reload");

    const startedAt = Date.now();
    await player.page.reload({ waitUntil: "domcontentloaded" });
    await waitReady(player.page);
    const readyAt = Date.now();
    await waitSoundstage(player.page);
    await player.page.waitForFunction(() => Boolean(globalThis.Soundstage?.sessionTransport?._registered), null, { timeout: 20000 });
    await waitSession(player.page, ({ sessionId }) => globalThis.Soundstage.sessionCoordinator.getSessionState()?.sessionId === sessionId, { sessionId: gmBefore.sessionId }, 10000);
    const syncMs = Date.now() - startedAt;
    const syncAfterReadyMs = Date.now() - readyAt;
    addSample("playerReloadToPortraitSyncMs", syncMs);
    addSample("playerReloadPortraitSyncAfterReadyMs", syncAfterReadyMs);
    const after = await sessionSnapshot(player.page);
    assert.equal(after.sessionId, gmBefore.sessionId);
    assert.equal(after.isCoordinator, false);
    assert.equal(after.coordinatorId, gmUserId);
    assert.ok(Math.abs(after.gmMixerState.sfx - 0.33) < 0.001, `recovered sfx ${after.gmMixerState.sfx}`);
    assert.ok(Math.abs(after.gmMixerState.master - 0.75) < 0.001, `recovered master ${after.gmMixerState.master}`);
    assert.ok(Math.abs(after.collectiveMix.sfx - 0.33) < 0.001, "player personal mixer not synced after reconnect");
    assert.equal(after.voices.length, 0, "old SFX was replayed after reconnect");
    return { syncMs, syncAfterReadyMs, recoveredMixer: after.gmMixerState, voicesAfter: after.voices.length, audioLocked: after.audioLocked };
  });

  await step("player socket reconnect resyncs portrait after offline period", async () => {
    const offTarget = { master: 0.75, sfx: 0.66, ambience: 1, music: 0.2, mute: false };
    await player.context.setOffline(true);
    await player.page.waitForTimeout(1200);
    let socketConnectedWhileOffline = await player.page.evaluate(() => Boolean(game.socket?.connected));
    if (socketConnectedWhileOffline) {
      // Offline emulation does not close an established WebSocket in this Chromium; force transport close.
      await player.page.evaluate(() => { try { game.socket.io.engine.close(); } catch (error) { /* ignore */ } });
      await player.page.waitForTimeout(600);
    }
    await gm.page.evaluate(async (mixer) => {
      await globalThis.Soundstage.sessionCoordinator.submitCommand({ type: "setMixerState", gmMixerState: mixer });
    }, offTarget);
    await waitSession(gm.page, () => Math.abs((globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.sfx ?? -1) - 0.66) < 0.001);
    await player.page.waitForTimeout(400);
    const whileOfflineSfx = (await sessionSnapshot(player.page)).gmMixerState.sfx;

    const onlineAt = Date.now();
    await player.context.setOffline(false);
    await player.page.evaluate(() => { try { if (!game.socket.connected) game.socket.connect(); } catch (error) { /* ignore */ } });
    await player.page.waitForFunction(() => game.socket?.connected === true, null, { timeout: 15000 });
    await waitSession(player.page, () => Math.abs((globalThis.Soundstage.sessionCoordinator.getSessionState()?.gmMixerState?.sfx ?? -1) - 0.66) < 0.001, null, 12000);
    const resyncMs = Date.now() - onlineAt;
    addSample("playerSocketReconnectToPortraitMs", resyncMs);
    const after = await sessionSnapshot(player.page);
    assert.ok(Math.abs(after.gmMixerState.sfx - 0.66) < 0.001, `socket reconnect did not resync sfx: ${after.gmMixerState.sfx}`);
    assert.equal(after.isCoordinator, false);
    return { socketConnectedWhileOffline, whileOfflineSfx, resyncMs, finalSfx: after.gmMixerState.sfx };
  });

  await step("coordinator reload starts a new session and clients converge", async () => {
    const before = await sessionSnapshot(gm.page);
    const oldSessionId = before.sessionId;
    const startedAt = Date.now();
    await gm.page.reload({ waitUntil: "domcontentloaded" });
    await waitReady(gm.page);
    const readyAt = Date.now();
    await waitSoundstage(gm.page);
    await gm.page.waitForFunction(() => Boolean(globalThis.Soundstage?.sessionTransport?._registered), null, { timeout: 20000 });
    await waitSession(gm.page, () => globalThis.Soundstage.sessionCoordinator.isCoordinator() === true, null, 10000);
    const gmNew = await sessionSnapshot(gm.page);
    assert.notEqual(gmNew.sessionId, oldSessionId, "coordinator reload kept old in-memory session id");
    await waitSession(player.page, ({ sessionId }) => globalThis.Soundstage.sessionCoordinator.getSessionState()?.sessionId === sessionId, { sessionId: gmNew.sessionId }, 10000);
    const convergeMs = Date.now() - startedAt;
    const convergeAfterReadyMs = Date.now() - readyAt;
    addSample("coordinatorReloadToPlayerConvergenceMs", convergeMs);
    addSample("coordinatorReloadConvergenceAfterReadyMs", convergeAfterReadyMs);
    const playerNew = await sessionSnapshot(player.page);
    assert.equal(playerNew.sessionId, gmNew.sessionId);
    assert.equal(playerNew.isCoordinator, false);
    assert.equal(playerNew.coordinatorId, gmUserId);
    assert.deepEqual(playerNew.gmMixerState, gmNew.gmMixerState);
    assert.equal(playerNew.voices.length, 0);
    return {
      oldSessionIdReplaced: playerNew.sessionId !== oldSessionId,
      convergeMs,
      convergeAfterReadyMs,
      newMixer: gmNew.gmMixerState,
      playerMixer: playerNew.gmMixerState,
      note: "coordinator restart resets in-memory session state (no persistence adopted; Q-11/ARCH)"
    };
  });
} catch (error) {
  results.failure = error.message;
} finally {
  // Cleanup: restore permission policy, mixer defaults, stop voices and release suspension.
  try {
    if (gm?.page) {
      await gm.page.evaluate(async () => {
        await globalThis.Soundstage?.sfxManager?.stopAll?.();
        const coord = globalThis.Soundstage?.sessionCoordinator;
        if (coord?.isCoordinator?.()) {
          await coord.submitCommand({ type: "setMixerState", gmMixerState: { master: 1, sfx: 1, ambience: 1, music: 1, mute: false } });
          if (coord.getSessionState()?.suspended) await coord.submitCommand({ type: "releaseSuspension" });
        }
      }).catch(() => {});
      if (originalPolicy) {
        const latest = await readPolicy(gm.page).catch(() => null);
        const rev = (Number(latest?.revision) || Number(originalPolicy.revision) || 0) + 1;
        await writePolicy(gm.page, { revision: rev, rules: originalPolicy.rules ?? {} }).catch(() => {});
      }
      await gm.page.evaluate(async () => {
        await globalThis.Soundstage?.sfxManager?.stopAll?.();
      }).catch(() => {});
    }
    if (player?.page) {
      await player.page.evaluate(async () => { await globalThis.Soundstage?.sfxManager?.stopAll?.(); }).catch(() => {});
    }
  } catch (error) {
    results.cleanupError = error.message;
  }

  results.latencySummary = Object.fromEntries(
    Object.entries(results.latencySamples).map(([kind, samples]) => [kind, summarizeSamples(samples)])
  );
  const allErrors = [...new Set([...(gm?.errors ?? []), ...(player?.errors ?? [])])];
  const expectedPattern = /net::ERR_INTERNET_DISCONNECTED|WebSocket connection to|ERR_CONNECTION_REFUSED|You have lost connection to the server/;
  results.expectedOfflineErrors = allErrors.filter((line) => expectedPattern.test(line));
  results.errors = allErrors.filter((line) => !expectedPattern.test(line));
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
