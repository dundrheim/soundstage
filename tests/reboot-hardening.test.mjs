// WBS-05.1 — Soundstage Reboot Hardening + Playlist Plus
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import { AudioEngine } from "../src/audio/engine.mjs";
import {
  buildMiniPlayerView,
  computeCrossfadeEnvelope,
  importAndBind,
} from "../src/world/channel-binding.mjs";
import { SessionTransport } from "../src/session/transport.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("WBS-05.1 · AudioEngine treats Foundry v14.371 silent Sound.failed resolution as failure", async () => {
  const prevGame = globalThis.game;
  const fakeSound = {
    failed: false,
    loaded: false,
    playing: false,
    loop: false,
    async load() {
      // Simulates Foundry 14.371 resolving load() while setting failed=true
      this.failed = true;
      this.loaded = false;
    },
    async play() {
      this.failed = true;
      this.playing = false;
    },
    addEventListener() {},
    removeEventListener() {},
    stop() {},
  };

  globalThis.game = {
    audio: { create: () => fakeSound },
  };
  try {
    const engine = new AudioEngine();
    const voice = await engine.createVoice({ locator: "audio/missing.wav", channel: "music" });
    const loaded = await engine.loadVoice(voice.instanceId);
    assert.equal(loaded, false);
    assert.equal(voice.state, "error");

    const played = await engine.play(voice.instanceId);
    assert.equal(played, false);
  } finally {
    globalThis.game = prevGame;
  }
});

test("WBS-05.1 · importAndBind registers and binds atomically across sfx, ambience, and music without mutating input", () => {
  const base = { assets: [], sfxButtons: [], ambienceLayers: [], musicPlaylists: [] };
  const sfxCat = importAndBind({
    catalog: base,
    asset: { id: "a1", name: "Door Slam", locator: "audio/slam.wav" },
    channel: "sfx",
    groupId: "doors",
  });
  assert.equal(base.assets.length, 0, "Input catalog must not be mutated");
  assert.equal(sfxCat.assets.length, 1);
  assert.equal(sfxCat.sfxButtons.length, 1);
  assert.equal(sfxCat.sfxButtons[0].groupId, "doors");

  const ambCat = importAndBind({
    catalog: sfxCat,
    asset: { id: "a2", name: "Rain", locator: "audio/rain.ogg" },
    channel: "ambience",
  });
  assert.equal(ambCat.ambienceLayers.length, 1);

  const musCat = importAndBind({
    catalog: ambCat,
    asset: { id: "a3", name: "Noir Theme", locator: "audio/noir.mp3" },
    channel: "music",
    playlistId: "tension",
  });
  assert.equal(musCat.musicPlaylists.length, 1);
  assert.equal(musCat.musicPlaylists[0].tracks.length, 1);

  assert.throws(
    () => importAndBind({ catalog: musCat, asset: { id: "a4", locator: "x.mp3" }, channel: "bad" }),
    /INVALID_CHANNEL/,
  );
  assert.equal(musCat.assets.length, 3);
});

test("WBS-05.1 · Crossfade envelope, mini-player view, Transport sender check, and NUI v0.3 checksum", async () => {
  const env = computeCrossfadeEnvelope({ durationMs: 2000, steps: 5, curve: "equal-power" });
  assert.equal(env.length, 5);
  assert.equal(env[0].fadeOut, 1);
  assert.equal(env[0].fadeIn, 0);
  assert.equal(env[4].fadeOut, 0);
  assert.equal(env[4].fadeIn, 1);

  const mp = buildMiniPlayerView({
    music: { playing: true, title: "Night Watch" },
    ambience: [{ playing: true }, { playing: false }],
    sfx: [{ playing: true }, { playing: true }],
    mixer: { master: 0.75, muted: false },
  });
  assert.deepEqual(mp, {
    activeTrack: "Night Watch",
    isPlaying: true,
    activeLayers: 1,
    playingSfxCount: 2,
    masterVolume: 0.75,
    muted: false,
  });

  // Verify Transport ignores mismatched/missing senderId when expectSenderId is set
  const transport = new SessionTransport({ emit: () => {} });
  let settled = false;
  transport._pendingRequests.set("req-1", {
    expectSenderId: "gm-real",
    timeout: setTimeout(() => {}, 5000),
    resolve: () => { settled = true; },
    reject: () => { settled = true; },
  });
  transport._handleMessage({ responseTo: "req-1", payload: "bad" }, null);
  transport._handleMessage({ responseTo: "req-1", payload: "bad" }, "gm-rogue");
  assert.equal(settled, false);
  transport._handleMessage({ responseTo: "req-1", payload: "ok" }, "gm-real");
  assert.equal(settled, true);

  const cssHash = crypto.createHash("sha256").update(fs.readFileSync(path.join(rootDir, "vendor/narrative-ui.v0.3.css"))).digest("hex");
  const jsHash = crypto.createHash("sha256").update(fs.readFileSync(path.join(rootDir, "vendor/narrative-ui.v0.3.mjs"))).digest("hex");
  assert.equal(cssHash, "5937db753cb01377148cf892817548e152b79ba958db15b61dd9f41bfc947b7f");
  assert.equal(jsHash, "c55a0ff644cf07267bb607c158b6d9f9c296c8009763208d83a50bd77e57555c");
});

test("RC · Soundstage director applyMix dispatches Ambience Mix command instead of aliasing playPlaylist", () => {
  const src = fs.readFileSync(path.join(rootDir, "src/main.mjs"), "utf8");
  assert.match(src, /if \(actionId === "playPlaylist" && params\.playlistId\)/);
  assert.match(src, /if \(actionId === "applyMix" && \(params\.mixId \?\? params\.playlistId\)\)/);
  assert.match(src, /this\.sessionCoordinator\.submitCommand\(\{\s*type: "applyMix"/);
  assert.match(src, /data: \{ kind: "mix", mixId \}/);
  assert.match(src, /data: \{ kind: "playlist", playlistId/);
});
