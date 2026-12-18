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

test("temporary queue plays before the playlist and is consumed once", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());

  await music.loadPlaylist("p1");
  const queued = music.enqueueEntry("e3");
  assert.equal(queued.success, true);
  assert.equal(music.getState().explicitQueue.length, 1);

  await music.play();
  assert.equal(music.getState().entryId, "e3", "queued entry plays first");
  assert.equal(music.getState().currentSource, "queue");
  assert.equal(music.getState().explicitQueue.length, 0, "queue item is consumed once");

  music._currentVoice.sound.emit("end");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(music.getState().entryId, "e1", "playlist continues from its start after the queue");
  assert.equal(music.getState().entryIndex, 0);

  assert.equal(music.removeQueued("missing").success, false);
});

test("playEntry jumps to a requested entry and repeat all loops the playlist", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());

  const jumped = await music.playEntry("p1", "e2");
  assert.equal(jumped.success, true);
  assert.equal(music.getState().entryIndex, 1);
  assert.equal(music.getState().entryId, "e2");

  music.setRepeat("all");
  music._currentVoice.sound.emit("end");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(music.getState().entryId, "e3");

  music._currentVoice.sound.emit("end");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(music.getState().entryId, "e1", "repeat all wraps to the first entry");
});

test("shuffle keeps the current playlist entry index aligned with the new order", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());

  await music.loadPlaylist("p1");
  await music.play();
  music.setShuffle(true);
  const state = music.getState();
  assert.equal(state.shuffle, true);
  assert.equal(state.entryId, "e1");
  assert.ok(state.entryIndex >= 0);
  assert.equal(state.queue[state.entryIndex].entryId, "e1");
  assert.equal(music.getTransportSnapshot().entryId, "e1");
});

test("applySessionTransport starts, pauses, resumes and stops without restarting the same occurrence", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());
  const transport = {
    playlistId: "p1",
    entryId: "e2",
    assetId: "a2",
    occurrenceId: "occ-1",
    state: "playing",
    position: 5,
    duration: 90,
    shuffle: false,
    repeat: "none",
    override: false,
    explicitQueue: []
  };

  await music.applySessionTransport(transport);
  assert.equal(music.getState().state, "playing");
  assert.equal(music.getState().entryId, "e2");
  assert.equal(music.getState().entryIndex, 1);
  assert.equal(music._currentVoice.sound._played[0].offset, 5);
  const voice = music._currentVoice;
  const plays = voice.sound._played.length;

  await music.applySessionTransport(transport);
  assert.equal(music._currentVoice, voice, "same occurrence must not restart");
  assert.equal(voice.sound._played.length, plays);

  await music.applySessionTransport({ ...transport, state: "paused" });
  assert.equal(music.getState().state, "paused");
  assert.equal(music._currentVoice, voice);
  assert.equal(voice.sound._pauses, 1);

  await music.applySessionTransport({ ...transport, state: "playing" });
  assert.equal(music.getState().state, "playing");
  assert.equal(music._currentVoice, voice);

  await music.applySessionTransport({ ...transport, state: "stopped" });
  assert.equal(music.getState().state, "stopped");
  assert.equal(music._currentVoice, null);
  assert.equal(voice.sound.playing, false);
});

test("applySessionTransport paused start preserves the requested offset", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());

  await music.applySessionTransport({
    playlistId: "p1",
    entryId: "e1",
    assetId: "a1",
    occurrenceId: "occ-paused",
    state: "paused",
    position: 12,
    duration: 120,
    shuffle: false,
    repeat: "none",
    override: false,
    explicitQueue: []
  });

  assert.equal(music.getState().state, "paused");
  assert.equal(music.getState().position, 12);
  assert.equal(music._currentVoice.sound._played[0].offset, 12);
  assert.equal(music._currentVoice.sound._pauses, 1);
});

test("end event emitted while Sound.stop runs cannot advance an explicit next twice", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const music = new MusicManager(engine, makeLibrary());

  await music.loadPlaylist("p1");
  await music.play();
  const firstVoice = music._currentVoice;
  const originalStop = firstVoice.sound.stop.bind(firstVoice.sound);
  firstVoice.sound.stop = async (options) => {
    const result = await originalStop(options);
    firstVoice.sound.emit("end");
    return result;
  };

  await music.next();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(music.getState().state, "playing");
  assert.equal(music.getState().entryId, "e2", "next advances exactly once");
  assert.equal(music.getState().entryIndex, 1);
  assert.notEqual(music._currentVoice, firstVoice);
  assert.equal(engine.getActiveVoices().filter((voice) => voice.channel === "music").length, 1);
});

test("an imported track uses decoded duration without rewriting catalog metadata", async () => {
  installFakeFoundry();
  const library = makeLibrary();
  library.getAsset("a1").duration = null;
  const create = game.audio.create;
  game.audio.create = options => {
    const sound = create(options);
    sound.load = async () => { sound.duration = 12.024; };
    return sound;
  };
  const music = new MusicManager(new AudioEngine(), library);
  await music.loadPlaylist("p1");
  assert.equal((await music.play()).success, true);
  assert.equal(music.getTransportSnapshot().duration, 12.024);
  assert.equal(library.getAsset("a1").duration, null);
});

test("Stop All clears queued requests but keeps the playlist available for manual Play", async () => {
  installFakeFoundry();
  const music = new MusicManager(new AudioEngine(), makeLibrary());
  await music.loadPlaylist("p1");
  await music.play();
  music.enqueueEntry("e3");
  await music.stopAll();
  assert.equal(music.getState().state, "stopped");
  assert.equal((await music.play()).success, true);
  assert.equal(music.getState().entryId, "e1");
});

test("only manual music can resume under automation suspension, never in Native", async () => {
  installFakeFoundry();
  const { Soundstage } = await import("../src/main.mjs");
  const calls = [];
  const musicManager = { async applySessionTransport(_, options) { calls.push(options.suspended); } };
  for (const [mode, override] of [["soundstage", false], ["soundstage", true], ["native", true]]) {
    Soundstage._applyMusicState.call({ musicManager }, { mode, suspended: true, transportState: { override } });
  }
  assert.deepEqual(calls, [true, false, true]);
});

test("moving the current track preserves its voice and continues at the next surviving entry", async () => {
  installFakeFoundry();
  const library = makeLibrary();
  const music = new MusicManager(new AudioEngine(), library);
  await music.playEntry("p1", "e2");
  const voice = music._currentVoice;
  library.getPlaylist("p1").entryOrder = ["e1","e3"];
  music.refreshCurrentPlaylist();
  assert.equal(music._currentVoice, voice);
  voice.sound.emit("end");
  await new Promise(resolve => setTimeout(resolve,0));
  assert.equal(music.getState().entryId,"e3");
});
