#!/usr/bin/env node
/**
 * Soundstage RF09 — on-demand collection + Library completion (reusable E2E, real Foundry).
 * Run:  node tests/e2e/soundstage.rf09.mjs
 * Env:  SOUNDSTAGE_URL, SOUNDSTAGE_GM, SOUNDSTAGE_PASSWORD, SOUNDSTAGE_PLAYWRIGHT, SOUNDSTAGE_HEADFUL=1
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = path.resolve(__dirname, "../../docs/evidence/screenshots");
const BASE_URL = process.env.SOUNDSTAGE_URL ?? "http://localhost:30000";
const GM_USER = process.env.SOUNDSTAGE_GM ?? "TestBotGM";
const PASSWORD = process.env.SOUNDSTAGE_PASSWORD ?? "";
const VIEWPORT = { width: 1440, height: 900 };
const RUN = Date.now().toString(36);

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

const fixtureDir = path.join(tmpdir(), `soundstage-rf09-${RUN}`);
mkdirSync(fixtureDir, { recursive: true });
const fileA = path.join(fixtureDir, `rf09-a-${RUN}.wav`);
const fileB = path.join(fixtureDir, `rf09-b-${RUN}.wav`);
writeWav(fileA, 6, 440);
writeWav(fileB, 6, 660);
const dropFixture = path.join(fixtureDir, `rf09-drop-${RUN}.wav`);
writeWav(dropFixture, 1.5, 520);
const folderRoot = path.join(fixtureDir, `rf09-tree-${RUN}`);
const weatherDirName = `Weather-${RUN}`;
const stormDirName = `Storm-${RUN}`;
mkdirSync(path.join(folderRoot, weatherDirName, stormDirName), { recursive: true });
writeWav(path.join(folderRoot, weatherDirName, stormDirName, `rain-${RUN}.wav`), 2, 300);
writeWav(path.join(folderRoot, weatherDirName, `wind-${RUN}.wav`), 2, 240);

const { chromium } = loadPlaywright();
const browser = await chromium.launch({
  headless: process.env.SOUNDSTAGE_HEADFUL !== "1",
  args: ["--autoplay-policy=no-user-gesture-required"]
});
const results = { run: RUN, startedAt: new Date().toISOString(), steps: [], shots: [], errors: [] };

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

async function connect() {
  const context = await browser.newContext({ viewport: VIEWPORT });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  await page.goto(`${BASE_URL}/join`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction((name) => [...document.querySelectorAll("#join-username option")].some((o) => !o.disabled && o.textContent.trim() === name), GM_USER, { timeout: 30000 });
  await page.selectOption("#join-username", { label: GM_USER });
  if (PASSWORD) await page.fill("#join-password", PASSWORD);
  await page.getByRole("button", { name: "Join Game Session" }).click();
  await page.waitForURL("**/game", { timeout: 30000 }).catch(() => {});
  await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120000 });
  await page.waitForFunction(() => Boolean(globalThis.Soundstage?.sessionCoordinator?.getSessionState?.() && globalThis.Soundstage?.sessionTransport?._registered), null, { timeout: 20000 });
  await page.evaluate(() => ui.notifications?.clear?.());
  return { context, page, errors };
}

async function openConsole(page) {
  const tool = page.locator('[data-tool="soundstageOpen"]').first();
  await tool.waitFor({ state: "attached", timeout: 15000 });
  if (!(await page.locator("#soundstage-console .soundstage-console").count())) await tool.click();
  await page.waitForFunction(() => {
    const app = globalThis.Soundstage?.consoleUI;
    return app?.rendered && document.querySelector("#soundstage-console .soundstage-console");
  }, null, { timeout: 20000 });
  await page.waitForTimeout(250);
}

async function shot(page, name) {
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.evaluate(() => game.tooltip?.deactivate?.());
  await page.mouse.move(1380, 860);
  await page.waitForTimeout(200);
  const file = path.join(SCREENSHOT_DIR, name);
  await page.locator("#soundstage-console").screenshot({ path: file });
  results.shots.push(name);
  return file;
}

async function setConsoleSize(page, width, height) {
  await page.evaluate(async ({ width, height }) => {
    await globalThis.Soundstage.consoleUI.setPosition({ width, height });
  }, { width, height });
  await page.waitForTimeout(250);
}

const waitCatalog = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout });

let gm = null;
let originalCatalog = null;
let originalLayout = null;
let nativePlaylistId = null;

try {
  gm = await connect();
  const page = gm.page;
  assert.equal(await page.evaluate(() => game.world.id), "echoes-test");
  originalCatalog = await page.evaluate(() => game.settings.get("soundstage", "catalog"));
  originalLayout = await page.evaluate(() => game.settings.get("soundstage", "userLayout"));
  await openConsole(page);
  await setConsoleSize(page, 900, 600);

  const folderParentName = `RF09 Parent ${RUN}`;
  const folderChildName = `RF09 Child ${RUN}`;
  const folderRenamed = `RF09 Renamed ${RUN}`;
  const assetAName = `rf09-a-${RUN}`;
  const assetBName = `rf09-b-${RUN}`;
  const treeRootName = `rf09-tree-${RUN}`;
  const dropName = `rf09-drop-${RUN}`;
  const playlistName = `RF09 Playlist ${RUN}`;
  const mixName = `RF09 Mix ${RUN}`;
  const nativeName = `RF09 Native ${RUN}`;
  const ids = {};
  let uploadedLocator = null;

  await step("open collection without touching session or audio", async () => {
    const before = await page.evaluate(() => {
      window.__rf09SwitchProbe = { submits: 0, stops: 0, plays: 0, creates: 0, pauses: 0 };
      const coord = globalThis.Soundstage.sessionCoordinator;
      const originalSubmit = coord.submitCommand.bind(coord);
      coord.submitCommand = (command) => {
        window.__rf09SwitchProbe.submits++;
        return originalSubmit(command);
      };
      const engine = globalThis.Soundstage.audioEngine;
      const counters = { stop: "stops", play: "plays", createVoice: "creates", pause: "pauses" };
      for (const [method, key] of Object.entries(counters)) {
        const original = engine[method]?.bind(engine);
        if (!original) continue;
        engine[method] = (...args) => {
          window.__rf09SwitchProbe[key]++;
          return original(...args);
        };
      }
      return Boolean(document.querySelector("[data-library-panel]"));
    });
    assert.equal(before, false);
    await page.locator('#soundstage-console .ss-brandbar [data-action="libraryToggle"]').click();
    await page.locator("#soundstage-console [data-library-panel]").waitFor();
    const probe = await page.evaluate(() => ({
      submits: window.__rf09SwitchProbe.submits,
      stops: window.__rf09SwitchProbe.stops,
      plays: window.__rf09SwitchProbe.plays,
      creates: window.__rf09SwitchProbe.creates,
      pauses: window.__rf09SwitchProbe.pauses,
      layout: {
        tree: Boolean(document.querySelector("#soundstage-console .ss-folder-tree")),
        library: Boolean(document.querySelector("#soundstage-console [data-library-panel]")),
        inspector: Boolean(document.querySelector("#soundstage-console [data-asset-inspector]")),
        editors: ["sfx", "ambience", "music"].every((tab) => Boolean(document.querySelector(`#soundstage-console [data-tab-panel="${tab}"]`)))
      },
      canEdit: globalThis.Soundstage.consoleUI._canEdit()
    }));
    assert.equal(probe.submits, 0, "Opening the collection must not submit session commands");
    assert.equal(probe.stops, 0, "Opening the collection must not stop voices");
    assert.equal(probe.plays, 0, "Opening the collection must not restart playback");
    assert.equal(probe.creates, 0, "Opening the collection must not create voices");
    assert.equal(probe.pauses, 0, "Opening the collection must not pause voices");
    assert.equal(probe.canEdit, true, "GM can edit structurally directly");
    assert.deepEqual(probe.layout, { tree: true, library: true, inspector: false, editors: true });
    return probe;
  });

  await step("create, nest, rename and move folders from the tree", async () => {
    await page.locator('#soundstage-console .ss-collection summary').click();
    await page.locator('#soundstage-console [data-ss-folder-new]').fill(folderParentName);
    await page.locator('#soundstage-console [data-action="folderCreate"]').click();
    const parentId = await page.waitForFunction((name) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return Object.values(catalog.folders ?? {}).find((folder) => folder.name === name)?.id ?? null;
    }, folderParentName, { timeout: 15000 }).then((handle) => handle.jsonValue());
    assert.ok(parentId);
    ids.parentFolder = parentId;

    await page.locator('#soundstage-console [data-ss-folder-new]').fill(folderChildName);
    await page.locator('#soundstage-console [data-action="folderCreate"]').click();
    const child = await page.waitForFunction((name) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      const folder = Object.values(catalog.folders ?? {}).find((entry) => entry.name === name);
      return folder ? { id: folder.id, parentId: folder.parentId } : null;
    }, folderChildName, { timeout: 15000 }).then((handle) => handle.jsonValue());
    assert.equal(child.parentId, parentId, "nested folder is created under the selected folder");
    ids.childFolder = child.id;

    await page.locator(`#soundstage-console [data-ss-folder-rename-input][data-folder-id="${child.id}"]`).fill(folderRenamed);
    await page.locator(`#soundstage-console [data-action="folderRename"][data-folder-id="${child.id}"]`).click();
    await waitCatalog(page, ({ id, name }) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return catalog.folders?.[id]?.name === name;
    }, { id: child.id, name: folderRenamed });

    await page.locator(`#soundstage-console [data-ss-folder-parent][data-folder-id="${child.id}"]`).selectOption("");
    await waitCatalog(page, (id) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return Boolean(catalog.folders?.[id] && catalog.folders[id].parentId === null);
    }, child.id);

    await page.locator(`#soundstage-console [data-action="folderSelect"][data-folder-id="${parentId}"]`).click();
    await page.waitForFunction((id) => globalThis.Soundstage.consoleUI._folderFilter === id, parentId, { timeout: 10000 });
    return { parentId, childId: child.id };
  });

  await step("multi-file upload, recursive folder import, drag & drop and URL import with per-item feedback", async () => {
    // Multi-file upload into the selected parent folder.
    await page.locator("#soundstage-console [data-ss-import]").setInputFiles([fileA, fileB]);
    const uploaded = await page.waitForFunction(({ aName, bName }) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      const assets = Object.values(catalog.assets ?? {});
      const a = assets.find((asset) => asset.name === aName);
      const b = assets.find((asset) => asset.name === bName);
      return a && b ? { a, b } : null;
    }, { aName: assetAName, bName: assetBName }, { timeout: 30000 }).then((handle) => handle.jsonValue());
    assert.equal(uploaded.a.folderId, ids.parentFolder, "upload targets the selected folder");
    assert.ok(uploaded.b.locator.includes("worlds/"));
    ids.assetA = uploaded.a.id;
    ids.assetB = uploaded.b.id;
    const registeredCount = await page.locator("#soundstage-console [data-import-results] .ss-import-result.registered").count();
    assert.ok(registeredCount >= 2, "per-item success feedback is shown");

    // Recursive folder import (webkitdirectory) mirrors Weather/Storm and assigns subfolders.
    await page.locator("#soundstage-console [data-ss-import-folder]").setInputFiles(folderRoot);
    const treeAssets = await page.waitForFunction((run) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      const assets = Object.values(catalog.assets ?? {});
      const rain = assets.find((asset) => asset.name === `rain-${run}`);
      const wind = assets.find((asset) => asset.name === `wind-${run}`);
      return rain && wind ? { rain, wind, folders: Object.values(catalog.folders ?? {}) } : null;
    }, RUN, { timeout: 30000 }).then((handle) => handle.jsonValue());
    const weather = treeAssets.folders.find((folder) => folder.name === weatherDirName);
    const storm = treeAssets.folders.find((folder) => folder.name === stormDirName);
    assert.ok(weather && storm, "imported folder tree is mirrored in the library");
    assert.equal(storm.parentId, weather.id);
    assert.equal(treeAssets.rain.folderId, storm.id);
    assert.equal(treeAssets.wind.folderId, weather.id);
    ids.assetRain = treeAssets.rain.id;

    // Drag & drop files onto the library drop zone (real DataTransfer + File in the browser).
    const dropBase64 = readFileSync(dropFixture).toString("base64");
    await page.evaluate(async ({ name, base64 }) => {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const file = new File([bytes], `${name}.wav`, { type: "audio/wav" });
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(file);
      const zone = document.querySelector("#soundstage-console [data-ss-library-drop]");
      zone.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer }));
      zone.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
    }, { name: dropName, base64: dropBase64 });
    await waitCatalog(page, (name) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return Object.values(catalog.assets ?? {}).some((asset) => asset.name === name);
    }, dropName, 30000);

    // Authorized direct URL import: same-origin uploaded fixture; plus a visible per-item failure.
    const locator = uploaded.a.locator;
    uploadedLocator = locator;
    const url = `${BASE_URL}/${locator}`;
    await page.locator("#soundstage-console [data-ss-import-url]").fill(url);
    await page.locator('#soundstage-console [data-action="importUrl"]').click();
    const urlResult = await page.waitForFunction((target) => {
      const results = globalThis.Soundstage.consoleUI._importResults ?? [];
      return results.find((result) => result.itemId === target) ?? null;
    }, url, { timeout: 20000 }).then((handle) => handle.jsonValue());
    assert.equal(urlResult.status, "registered", `same-origin URL import should register (${urlResult.error ?? ""})`);
    ids.assetUrl = await page.evaluate((target) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return Object.values(catalog.assets ?? {}).find((asset) => asset.locator === target)?.id ?? null;
    }, url);
    assert.ok(ids.assetUrl);

    await page.locator("#soundstage-console [data-ss-import-url]").fill("not-a-url");
    await page.locator('#soundstage-console [data-action="importUrl"]').click();
    await page.waitForFunction(() => {
      const results = globalThis.Soundstage.consoleUI._importResults ?? [];
      return results.some((result) => result.itemId === "not-a-url" && result.status === "failed");
    }, null, { timeout: 10000 });
    const failedCount = await page.locator("#soundstage-console [data-import-results] .ss-import-result.failed").count();
    assert.ok(failedCount >= 1, "per-item failure feedback is shown");
    return { assetA: ids.assetA, assetRain: ids.assetRain, assetUrl: ids.assetUrl };
  });

  await step("import a native playlist independently (no file copy, native document untouched)", async () => {
    const created = await page.evaluate(async ({ name, soundPath }) => {
      const cls = globalThis.Playlist ?? foundry.documents?.Playlist ?? game.playlists?.documentClass;
      const doc = await cls.create({ name });
      await doc.createEmbeddedDocuments("PlaylistSound", [{ name: `${name} Track`, path: soundPath, t: 0 }]);
      return { id: doc.id, sounds: doc.sounds?.size ?? doc.sounds?.length ?? 0 };
    }, { name: nativeName, soundPath: uploadedLocator });
    nativePlaylistId = created.id;
    ids.nativePlaylist = created.id;
    await page.waitForFunction((id) => Boolean(game.playlists?.get(id)), created.id, { timeout: 10000 });

    // Force a fresh context so the native playlist list (read from game.playlists) is re-projected.
    await page.locator('#soundstage-console [data-action="tabChange"][data-tab="sfx"]').click();
    await page.waitForFunction(() => globalThis.Soundstage.consoleUI._activeTab === "sfx", null, { timeout: 10000 });
    await page.locator('#soundstage-console [data-action="tabChange"][data-tab="music"]').click();
    await page.waitForFunction(() => globalThis.Soundstage.consoleUI._activeTab === "music", null, { timeout: 10000 });
    await page.locator('#soundstage-console [popovertarget="ss-list-options"]').click();
    await page.locator("#soundstage-console [data-ss-music-native]").waitFor({ timeout: 10000 });
    await page.locator("#soundstage-console [data-ss-music-native]").selectOption(created.id);
    await page.locator('#soundstage-console [data-action="musicImportNative"]').click();
    const imported = await page.waitForFunction((name) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      const playlist = Object.values(catalog.playlists ?? {}).find((entry) => entry.name === name);
      return playlist ? { id: playlist.id, nativeSourceId: playlist.nativeSourceId, entries: playlist.entryOrder?.length ?? 0 } : null;
    }, nativeName, { timeout: 20000 }).then((handle) => handle.jsonValue());
    assert.equal(imported.nativeSourceId, created.id);
    assert.equal(imported.entries, 1);
    ids.nativeImportedPlaylist = imported.id;

    const nativeAfter = await page.evaluate((id) => {
      const doc = game.playlists?.get(id);
      return doc ? { name: doc.name, sounds: doc.sounds?.size ?? doc.sounds?.length ?? 0 } : null;
    }, created.id);
    assert.deepEqual(nativeAfter, { name: nativeName, sounds: 1 }, "native playlist document remains untouched");
    await page.evaluate(async (id) => {
      const doc = game.playlists?.get(id);
      if (doc) await doc.delete();
    }, created.id);
    nativePlaylistId = null;
    return { nativePlaylistId: created.id, importedPlaylistId: imported.id };
  });

  await step("edit asset, private preview and SFX editor", async () => {
    await page.locator('#soundstage-console .ss-brandbar [data-action="libraryToggle"]').click();
    await page.locator('#soundstage-console .ss-tree-nav[data-action="folderSelect"]').click();
    await page.waitForFunction(() => globalThis.Soundstage.consoleUI._folderFilter === null, null, { timeout: 10000 });
    const assetRow = `#soundstage-console .ss-asset-row[data-asset-id="${ids.assetA}"]`;
    await page.locator(`${assetRow} [data-action="assetSelect"]`).click();
    await page.waitForFunction((id) => globalThis.Soundstage.consoleUI._selectedAssetId === id
      && Boolean(document.querySelector("#soundstage-console [data-asset-inspector]")), ids.assetA, { timeout: 10000 });

    // Edit logical metadata in the Inspector (name/tags/folder/categories) — no file operation.
    await page.locator("#soundstage-console [data-ss-asset-tags]").fill(`rf09, ambience-${RUN}`);
    await page.locator("#soundstage-console [data-ss-asset-folder]").selectOption(ids.childFolder);
    await page.locator('#soundstage-console [data-ss-asset-category][value="ambience"]').check();
    await page.locator('#soundstage-console [data-asset-inspector] [data-action="assetSave"]').click();
    const edited = await waitCatalog(page, ({ id, folderId, tag }) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      const asset = catalog.assets?.[id];
      if (!asset) return null;
      const ok = asset.folderId === folderId && (asset.tags ?? []).includes(tag) && (asset.categories ?? []).includes("ambience");
      return ok ? { tags: asset.tags, categories: asset.categories, folderId: asset.folderId, locator: asset.locator } : null;
    }, { id: ids.assetA, folderId: ids.childFolder, tag: "rf09" }).then((handle) => handle.jsonValue());
    assert.equal(edited.folderId, ids.childFolder);
    assert.ok(edited.categories.includes("ambience"));

    // GM-only private preview: creates a preview voice only, no collective state/impulse.
    await page.locator(`${assetRow} [data-action="sfxPreview"]`).click();
    const preview = await page.waitForFunction(() => {
      const voices = globalThis.Soundstage.sfxManager.getActiveVoices();
      const previewVoice = voices.find((voice) => voice.origin === "preview");
      return previewVoice ? { preview: previewVoice.assetId, collective: voices.filter((voice) => voice.origin !== "preview").length } : null;
    }, null, { timeout: 10000 }).then((handle) => handle.jsonValue());
    assert.equal(preview.preview, ids.assetA);
    assert.equal(preview.collective, 0, "preview does not start collective playback");
    await page.evaluate(async () => { await globalThis.Soundstage.sfxManager.stopPreview?.(); });

    // Prepare an SFX button directly from the library, then open the reused SFX Inspector.
    await page.locator(`${assetRow} [data-action="sfxAdd"]`).click();
    const button = await page.waitForFunction((assetId) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      const created = Object.values(catalog.sfxButtons ?? {}).find((entry) => entry.assetId === assetId);
      return created ? { id: created.id, label: created.label } : null;
    }, ids.assetA, { timeout: 15000 }).then((handle) => handle.jsonValue());
    assert.ok(button.id);
    ids.button = button.id;

    await page.locator('#soundstage-console [data-action="tabChange"][data-tab="sfx"]').click();
    await page.locator(`#soundstage-console .ss-sfx-btn[data-button-id="${button.id}"]`).click({ button: "right" });
    await page.locator('#soundstage-console [data-sfx-menu] [data-field="label"]').click();
    await page.waitForFunction((id) => globalThis.Soundstage.consoleUI._selectedButtonId === id
      && Boolean(document.querySelector("#soundstage-console [data-inspector]")), button.id, { timeout: 10000 });
    return { buttonId: button.id, previewIsolated: preview.collective === 0 };
  });

  await step("prepare ambient layer + mix and playlist from the library; references block deletion", async () => {
    const assetRow = `#soundstage-console .ss-asset-row[data-asset-id="${ids.assetA}"]`;
    await page.locator('#soundstage-console .ss-brandbar [data-action="libraryToggle"]').click();
    await page.locator(`${assetRow} [data-action="ambienceLayerAdd"]`).click();
    const layerId = await page.waitForFunction((assetId) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return Object.values(catalog.ambientLayers ?? {}).find((entry) => entry.assetId === assetId)?.id ?? null;
    }, ids.assetA, { timeout: 15000 }).then((handle) => handle.jsonValue());
    assert.ok(layerId);
    ids.layer = layerId;

    await page.locator('#soundstage-console [data-action="tabChange"][data-tab="ambience"]').click();
    await page.locator("[popovertarget=ss-save-ambient]").click();
    await page.locator("[data-action=ambienceMixSaveAs]").click();
    await page.locator("input[name=ambientMixName]").fill(mixName);
    await page.locator("input[name=ambientMixName]").press("Enter");
    const mixId = await page.waitForFunction((name) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return Object.values(catalog.ambientMixes ?? {}).find((entry) => entry.name === name)?.id ?? null;
    }, mixName, { timeout: 15000 }).then((handle) => handle.jsonValue());
    assert.ok(mixId);
    ids.mix = mixId;
    await page.locator('#soundstage-console [data-action="ambienceMixChange"]').selectOption(mixId);
    try {
      await page.waitForFunction((id) => globalThis.Soundstage.sessionCoordinator?.getSessionState?.()?.layerState?.activeMixId === id, mixId, { timeout: 10000 });
    } catch (error) {
      const debug = await page.evaluate(() => ({
        layerState: globalThis.Soundstage.sessionCoordinator?.getSessionState?.()?.layerState ?? null,
        mixes: Object.values(game.settings.get("soundstage", "catalog")?.ambientMixes ?? {}).map((mix) => ({ id: mix.id, name: mix.name, links: Object.keys(mix.links ?? {}) })),
        filter: globalThis.Soundstage.consoleUI._folderFilter
      }));
      throw new Error(`applyMix did not set activeMixId: ${JSON.stringify(debug)}`);
    }
    await waitCatalog(page, ({ mix, layer }) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return Boolean(catalog.ambientMixes?.[mix]?.links?.[layer]);
    }, { mix: mixId, layer: layerId });

    await page.locator('#soundstage-console [data-action="tabChange"][data-tab="music"]').click();
    await page.locator('#soundstage-console [popovertarget="ss-new-list"]').click();
    await page.locator("#soundstage-console [data-ss-music-new]").fill(playlistName);
    await page.locator('#soundstage-console [data-action="musicPlaylistCreate"]').click();
    const playlistId = await page.waitForFunction((name) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return Object.values(catalog.playlists ?? {}).find((entry) => entry.name === name)?.id ?? null;
    }, playlistName, { timeout: 15000 }).then((handle) => handle.jsonValue());
    assert.ok(playlistId);
    ids.playlist = playlistId;
    try {
      await page.waitForFunction((id) => globalThis.Soundstage.consoleUI._editPlaylist === id, playlistId, { timeout: 10000 });
    } catch (error) {
      const debug = await page.evaluate(() => ({
        transportState: globalThis.Soundstage.sessionCoordinator?.getSessionState?.()?.transportState ?? null,
        activeTab: globalThis.Soundstage.consoleUI._activeTab,
        playlistInput: document.querySelector("#soundstage-console [data-ss-music-new]")?.value ?? null
      }));
      throw new Error(`Editor did not select playlist: ${JSON.stringify(debug)}`);
    }
    await page.locator('#soundstage-console .ss-brandbar [data-action="libraryToggle"]').click();
    await page.locator(`${assetRow} [data-action="musicEntryAdd"]`).click();
    const entryCount = await waitCatalog(page, ({ playlist, assetId }) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      const entryIds = catalog.playlists?.[playlist]?.entryOrder ?? [];
      const entries = entryIds.map((entryId) => catalog.playlistEntries?.[entryId]).filter(Boolean);
      return entries.some((entry) => entry.assetId === assetId) ? entries.length : null;
    }, { playlist: playlistId, assetId: ids.assetA }, 15000).then((handle) => handle.jsonValue());
    assert.ok(entryCount >= 1);

    const refs = await page.evaluate((assetId) => {
      const library = globalThis.Soundstage.library;
      return { canDelete: library.canDeleteAsset(assetId).canDelete, labels: library.getAssetReferenceLabels(assetId) };
    }, ids.assetA);
    assert.equal(refs.canDelete, false);
    assert.ok(refs.labels.some((label) => label.startsWith("button:")));
    assert.ok(refs.labels.some((label) => label.startsWith("layer:")));
    assert.ok(refs.labels.some((label) => label.startsWith("entry:")));
    if (!await page.locator('[data-asset-inspector]').count()) await page.locator(`${assetRow} [data-action="assetSelect"]`).click();
    const deleteDisabled = await page.locator('#soundstage-console [data-asset-inspector] [data-action="assetDelete"]').isDisabled();
    assert.equal(deleteDisabled, true, "referenced asset deletion is blocked in the Inspector");
    const referenceItems = await page.locator("#soundstage-console [data-asset-inspector] .ss-reference-item").count();
    assert.ok(referenceItems >= 3);

    await page.locator('#soundstage-console .ss-brandbar [data-action="libraryToggle"]').click();
    await page.locator('#soundstage-console [data-action="stopAll"]').click();
    await page.waitForFunction(() => Soundstage.sessionCoordinator.getSessionState().suspended);
    await page.locator('#soundstage-console .ss-music-transport [data-action="play"]').click();
    await page.waitForFunction(() => Soundstage.musicManager.getState().state === "playing");
    const measured = await page.evaluate(() => {
      const state = Soundstage.musicManager.getState();
      const voice = Soundstage.audioEngine.getActiveVoices().find(v => v.channel === "music");
      return [state.duration, voice.sound.duration, voice.sound.playing, Soundstage.sessionCoordinator.getSessionState().suspended];
    });
    assert.ok(Math.abs(measured[0] - 6) < 0.05);
    assert.deepEqual(measured.slice(1), [measured[0], true, true]);
    await page.locator("#soundstage-console .ss-music-seek-slider:enabled").waitFor();
    await page.locator('#soundstage-console .ss-music-transport [data-action="stop"]').click();

    // A render during the drag would detach the slider before pointerup.
    const fader = page.locator("#soundstage-console .ss-mixer-fader.music");
    const box = await fader.boundingBox();
    const start = await fader.elementHandle();
    await page.mouse.move(box.x + box.width * 0.85, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 12 });
    const drag = await start.evaluate(el => ({ connected: el.isConnected, volume: Number(el.value) }));
    await page.mouse.up();
    assert.ok(drag.connected && drag.volume > 0.25 && drag.volume < 0.55);
    await page.waitForFunction(value => Soundstage.sessionCoordinator.getSessionState().gmMixerState.music === value, drag.volume);

    // Removing the button through the reused SFX Inspector keeps the audio asset/file.
    await page.locator('#soundstage-console [data-action="tabChange"][data-tab="sfx"]').click();
    const buttonSelected = await page.evaluate((id) => globalThis.Soundstage.consoleUI._selectedButtonId === id, ids.button);
    if (!buttonSelected) {
      await page.locator(`#soundstage-console .ss-sfx-item[data-button-id="${ids.button}"] .ss-sfx-btn`).click({button:"right"});
      await page.locator("[data-sfx-menu] [data-field=label]").click();
    }
    await page.waitForFunction((id) => globalThis.Soundstage.consoleUI._selectedButtonId === id
      && Boolean(document.querySelector("#soundstage-console [data-inspector]")), ids.button, { timeout: 10000 });
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#soundstage-console [data-inspector] [data-action="sfxDelete"]').click();
    await waitCatalog(page, (buttonId) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return !catalog.sfxButtons?.[buttonId];
    }, ids.button);
    const assetStillThere = await page.evaluate((id) => Boolean(game.settings.get("soundstage", "catalog").assets?.[id]), ids.assetA);
    assert.equal(assetStillThere, true, "removing a button keeps the audio asset/file");
    return { layerId, mixId, playlistId, entryCount, referenceItems, measured, drag };
  });

  await step("opening the collection preserves collective playback", async () => {
    await page.locator('#soundstage-console .ss-brandbar [data-action="libraryToggle"]').click();
    const assetRow = `#soundstage-console .ss-asset-row[data-asset-id="${ids.assetA}"]`;
    await page.locator(`${assetRow} [data-action="sfxAdd"]`).click();
    const buttonId = await page.waitForFunction((assetId) => {
      const catalog = game.settings.get("soundstage", "catalog") ?? {};
      return Object.values(catalog.sfxButtons ?? {}).find((entry) => entry.assetId === assetId)?.id ?? null;
    }, ids.assetA, { timeout: 15000 }).then((handle) => handle.jsonValue());
    assert.ok(buttonId);
    ids.continuityButton = buttonId;

    await page.locator('#soundstage-console .ss-brandbar [data-action="libraryToggle"]').click();
    await page.locator(`#soundstage-console .ss-sfx-btn[data-button-id="${buttonId}"]`).click();
    const started = await page.waitForFunction(() => {
      const voice = globalThis.Soundstage.sfxManager.getActiveVoices().find((entry) => entry.origin === "collective" && entry.buttonId);
      if (!voice || Soundstage.audioEngine.getVoice(voice.instanceId)?.state !== "playing") return null;
      window.__rf09Voice = {
        instanceId: voice.instanceId,
        engineVoice: globalThis.Soundstage.audioEngine.getVoice(voice.instanceId)
      };
      return { instanceId: voice.instanceId, state: window.__rf09Voice.engineVoice?.state ?? null };
    }, null, { timeout: 10000 }).then((handle) => handle.jsonValue());
    assert.equal(started.state, "playing");

    const probeBefore = await page.evaluate(() => ({ ...window.__rf09SwitchProbe }));
    await page.locator('#soundstage-console .ss-brandbar [data-action="libraryToggle"]').click();
    const live = await page.evaluate(() => {
      const engine = globalThis.Soundstage.audioEngine;
      const voice = engine.getVoice(window.__rf09Voice.instanceId);
      return {
        sameObject: voice === window.__rf09Voice.engineVoice,
        state: voice?.state ?? null,
        soundPlaying: Boolean(voice?.sound?.playing),
        stillActive: engine.getActiveVoices().some((entry) => entry.instanceId === window.__rf09Voice.instanceId),
        canEdit: globalThis.Soundstage.consoleUI._canEdit(),
      };
    });
    assert.equal(live.sameObject, true, "the same voice object survives opening the collection");
    assert.equal(live.state, "playing");
    assert.equal(live.soundPlaying, true);
    assert.equal(live.stillActive, true);
    assert.equal(live.canEdit, true);
    await page.locator('#soundstage-console .ss-brandbar [data-action="libraryToggle"]').click();
    const back = await page.evaluate(() => {
      const engine = globalThis.Soundstage.audioEngine;
      const voice = engine.getVoice(window.__rf09Voice.instanceId);
      return {
        sameObject: voice === window.__rf09Voice.engineVoice,
        state: voice?.state ?? null,
        soundPlaying: Boolean(voice?.sound?.playing),
        counters: { ...window.__rf09SwitchProbe }
      };
    });
    assert.equal(back.sameObject, true, "the same voice object survives closing the collection");
    assert.equal(back.state, "playing");
    assert.equal(back.soundPlaying, true);
    assert.equal(back.counters.stops, probeBefore.stops, "toggling the collection never stops voices");
    assert.equal(back.counters.plays, probeBefore.plays, "toggling the collection never replays voices");
    assert.equal(back.counters.creates, probeBefore.creates, "toggling the collection never recreates voices");
    assert.equal(back.counters.pauses, probeBefore.pauses, "toggling the collection never pauses voices");
    assert.equal(back.counters.submits, probeBefore.submits, "toggling the collection never submits commands");


    await page.evaluate(async () => { await globalThis.Soundstage.sfxManager.stopAll?.(); });
    await page.waitForFunction(() => globalThis.Soundstage.sfxManager.getActiveVoices().length === 0, null, { timeout: 10000 }).catch(() => {});
    return { started, live, back: { state: back.state, soundPlaying: back.soundPlaying } };
  });

  await step("capture representative on-demand collection screenshot", async () => {
    const assetRow = `#soundstage-console .ss-asset-row[data-asset-id="${ids.assetA}"]`;
    await page.locator('#soundstage-console .ss-brandbar [data-action="libraryToggle"]').click();
    const selected = await page.evaluate(() => globalThis.Soundstage.consoleUI._selectedAssetId);
    if (selected !== ids.assetA) await page.locator(`${assetRow} [data-action="assetSelect"]`).click();
    await page.waitForFunction(() => Boolean(document.querySelector("#soundstage-console [data-asset-inspector]")), null, { timeout: 10000 });
    await setConsoleSize(page, 1280, 800);
    const file = await shot(page, "rf10-collection-1280x800.png");
    const layout = await page.evaluate(() => {
      const root = document.querySelector("#soundstage-console .soundstage-console");
      return {
        tree: Boolean(document.querySelector("#soundstage-console .ss-folder-tree")),
        library: Boolean(document.querySelector("#soundstage-console [data-library-panel]")),
        inspector: Boolean(document.querySelector("#soundstage-console [data-asset-inspector]")),
        editors: ["sfx", "ambience", "music"].every((tab) => Boolean(document.querySelector(`#soundstage-console [data-tab-panel="${tab}"]`))),
        overflow: {
          document: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          root: root ? root.scrollWidth > root.clientWidth : null
        }
      };
    });
    return { file: path.basename(file), layout };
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
      if (nativePlaylistId) {
        await gm.page.evaluate(async (id) => {
          const doc = game.playlists?.get(id);
          if (doc) await doc.delete();
        }, nativePlaylistId).catch(() => {});
      }
      if (originalCatalog) {
        await gm.page.evaluate(async (snapshot) => {
          await game.settings.set("soundstage", "catalog", snapshot);
        }, originalCatalog);
        assert.deepEqual(await gm.page.evaluate(() => game.settings.get("soundstage", "catalog")), originalCatalog);
      }
      if (originalLayout) {
        await gm.page.evaluate(async (value) => { await game.settings.set("soundstage", "userLayout", value); }, originalLayout).catch(() => {});
      }
    }
  } catch (error) {
    results.cleanupError = error.message;
    process.exitCode = 1;
  }
  results.errors = [...new Set(gm?.errors ?? [])];
  results.finishedAt = new Date().toISOString();
  results.stepsSummary = {
    total: results.steps.length,
    passed: results.steps.filter((entry) => entry.ok).length,
    failed: results.steps.filter((entry) => !entry.ok).length
  };
  await browser.close().catch(() => {});
  console.log(JSON.stringify(results, null, 2));
  if (results.failure || results.errors.length) process.exitCode = 1;
}
