import test from "node:test";
import assert from "node:assert/strict";

import { installFakeFoundry } from "./helpers/fake-foundry.mjs";
import { AudioEngine } from "../src/audio/engine.mjs";
import { MusicManager } from "../src/audio/music.mjs";

function makeLibrary() {
  const catalog = {
    assets: {
      a1: { id: "a1", locator: "sounds/one.ogg", duration: 120 },
      a2: { id: "a2", locator: "sounds/two.ogg", duration: 90 },
      a3: { id: "a3", locator: "sounds/three.ogg", duration: 60 }
    },
    playlists: {
      p1: { id: "p1", name: "Main", entryOrder: ["e1", "e2", "e3"], nativeSourceId: null }
    },
    playlistEntries: {
      e1: { id: "e1", assetId: "a1", label: "One" },
      e2: { id: "e2", assetId: "a2", label: "Two" },
      e3: { id: "e3", assetId: "a3", label: "Three" }
    }
  };
  return {
    getPlaylist: (id) => catalog.playlists[id] ?? null,
    getPlaylistEntries: (id) => (catalog.playlists[id]?.entryOrder ?? []).map((eid) => catalog.playlistEntries[eid]).filter(Boolean),
    getAsset: (id) => catalog.assets[id] ?? null
  };
}

test("play starts the first entry; next advances; natural end advances", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());

  await music.loadPlaylist("p1");
  const started = await music.play();
  assert.equal(started.success, true);
  assert.equal(music.getState().entryIndex, 0);
  assert.equal(music.getState().state, "playing");

  const firstVoice = music._currentVoice;
  firstVoice.sound.emit("end");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(music.getState().entryIndex, 1);
  assert.equal(music.getState().state, "playing");
  assert.notEqual(music._currentVoice, firstVoice);
});

test("repeat one replays the same entry as a new voice", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());

  await music.loadPlaylist("p1");
  await music.play();
  music.setRepeat("one");
  const firstVoice = music._currentVoice;
  firstVoice.sound.emit("end");
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(music.getState().entryIndex, 0);
  assert.notEqual(music._currentVoice, firstVoice);
});

test("pause stores the position read before pausing", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());

  await music.loadPlaylist("p1");
  await music.play();
  music._currentVoice.sound._time = 83;

  await music.pause();
  assert.equal(music.getState().state, "paused");
  assert.equal(music.getState().position, 83);
  assert.equal(music._currentVoice.sound._pauses, 1);
});

test("seek restarts the Sound with an offset instead of assigning currentTime", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());

  await music.loadPlaylist("p1");
  await music.play();
  const oldSound = music._currentVoice.sound;

  await music.seek(10);
  assert.equal(oldSound._stops, 1);
  assert.notEqual(music._currentVoice.sound, oldSound);
  assert.equal(music._currentVoice.sound._played[0].offset, 10);
  assert.equal(music.getState().position, 10);
});

test("manual override does not block manual play", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());

  await music.loadPlaylist("p1");
  music.enableOverride();
  const result = await music.play();
  assert.equal(result.success, true);
  assert.equal(music.getState().override, true);
});

test("missing assets are skipped and an all-missing queue ends without recursion", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const library = makeLibrary();
  delete library.getAsset; // not used below
  const customLibrary = {
    ...library,
    getAsset: (id) => (id === "a2" ? { id: "a2", locator: "sounds/two.ogg", duration: 90 } : null)
  };
  const music = new MusicManager(engine, customLibrary);

  await music.loadPlaylist("p1");
  const result = await music.play();
  assert.equal(result.success, true);
  assert.equal(music.getState().entryIndex, 1);

  await music.stop();
  const exhausted = new MusicManager(engine, { ...library, getAsset: () => null });
  await exhausted.loadPlaylist("p1");
  const none = await exhausted.play();
  assert.equal(none.success, false);
  assert.equal(none.error, "End of playlist");
});

test("captureCheckpoint only captures while playing and keeps the position", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());

  assert.equal(music.captureCheckpoint(), null);
  await music.loadPlaylist("p1");
  await music.play();
  music._currentVoice.sound._time = 83;
  const checkpoint = music.captureCheckpoint();
  assert.equal(checkpoint.position, 83);
  assert.equal(checkpoint.playlistId, "p1");
  assert.equal(checkpoint.entryIndex, 0);
  assert.ok(checkpoint.occurrenceId);
});
