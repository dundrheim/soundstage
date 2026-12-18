import test from "node:test";
import assert from "node:assert/strict";

import { installFakeFoundry } from "./helpers/fake-foundry.mjs";
import { AudioEngine } from "../src/audio/engine.mjs";
import { PlayerMixer } from "../src/audio/mixer.mjs";

test("createVoice creates one independent Sound per voice (singleton disabled)", async () => {
  const { createdSounds } = installFakeFoundry();
  const engine = new AudioEngine();

  const v1 = await engine.createVoice({ locator: "sounds/rain.ogg", loop: true, channel: "ambience" });
  const v2 = await engine.createVoice({ locator: "sounds/rain.ogg", loop: true, channel: "ambience" });

  assert.notEqual(v1.instanceId, v2.instanceId);
  assert.notEqual(v1.sound, v2.sound);
  assert.equal(createdSounds.length, 2);
  assert.equal(createdSounds[0].singleton, false);
});

test("play loads then plays with volume, loop and offset", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const voice = await engine.createVoice({ locator: "sounds/rain.ogg", loop: true, gain: 0.5, channel: "ambience" });

  const ok = await engine.play(voice.instanceId, { offset: 3 });
  assert.equal(ok, true);
  assert.equal(voice.state, "playing");
  assert.equal(voice.sound._loaded, true);
  const played = voice.sound._played[0];
  assert.equal(played.volume, 0.5);
  assert.equal(played.offset, 3);
  assert.equal(voice.sound.loop, true);
});

test("two clicks of the same SFX overlap as distinct voices", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const a = await engine.createVoice({ locator: "sounds/hit.ogg", channel: "sfx" });
  await engine.play(a.instanceId);
  const b = await engine.createVoice({ locator: "sounds/hit.ogg", channel: "sfx" });
  await engine.play(b.instanceId);

  assert.equal(engine.getActiveVoices().length, 2);
  await engine.stop(a.instanceId);
  assert.equal(engine.getActiveVoices().length, 1);
  assert.equal(engine.getVoice(b.instanceId)?.state, "playing");
});

test("invalidating the generation discards a pending voice before playback", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const voice = await engine.createVoice({ locator: "sounds/late.ogg", channel: "sfx" });
  engine.invalidateGeneration();

  const ok = await engine.play(voice.instanceId);
  assert.equal(ok, false);
  assert.equal(voice.sound._played.length, 0);
  assert.equal(engine.getVoice(voice.instanceId), null);
});

test("natural end fires callbacks and cleans the voice; stop uses Sound#stop", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  let ended = 0;

  const voice = await engine.createVoice({ locator: "sounds/hit.ogg", channel: "sfx" });
  engine.onEnded(voice.instanceId, () => ended++);
  await engine.play(voice.instanceId);
  voice.sound.emit("end");
  assert.equal(ended, 1);
  assert.equal(engine.getVoice(voice.instanceId), null);

  const other = await engine.createVoice({ locator: "sounds/hit.ogg", channel: "sfx" });
  await engine.play(other.instanceId);
  await engine.stop(other.instanceId, 250);
  assert.equal(other.sound._stopOptions.fade, 250);
  assert.equal(engine.getVoice(other.instanceId), null);
});

test("PlayerMixer composes GM and local gains with mute and preview isolation", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  const mixer = new PlayerMixer(engine);

  const music = await engine.createVoice({ locator: "sounds/theme.ogg", channel: "music", gain: 1 });
  const preview = await engine.createVoice({ locator: "sounds/preview.ogg", channel: "sfx", isPreview: true });

  assert.equal(engine.computeVolume(music), 1);

  mixer.syncCollectiveMix({ master: 0.8, music: 0.5, mute: false });
  mixer.setChannelGain("music", 0.5);
  assert.ok(Math.abs(engine.computeVolume(music) - 0.2) < 1e-9);
  assert.ok(Math.abs(engine.computeVolume(preview) - 1) < 1e-9);

  mixer.setChannelGain("master", 0.5);
  assert.ok(Math.abs(engine.computeVolume(music) - 0.1) < 1e-9);

  mixer.setMuted(true);
  assert.equal(engine.computeVolume(music), 0);
  assert.ok(Math.abs(engine.computeVolume(preview) - 1) < 1e-9);

  mixer.setMuted(false);
  mixer.syncCollectiveMix({ master: 0.8, music: 0.5, mute: true });
  assert.equal(engine.computeVolume(music), 0);

  mixer.syncCollectiveMix({ mute: false, musicMute: true });
  assert.equal(engine.computeVolume(music), 0);

  engine.setMasterGain(0.5);
  mixer.syncCollectiveMix({ musicMute: false });
  assert.ok(Math.abs(engine.computeVolume(music) - 0.05) < 1e-9);
});

test("setBaseGain with fadeMs uses Sound#fade on the composed volume", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  new PlayerMixer(engine);
  const voice = await engine.createVoice({ locator: "sounds/rain.ogg", channel: "ambience", loop: true, gain: 1 });
  await engine.play(voice.instanceId);

  await engine.setBaseGain(voice.instanceId, 0.25, { fadeMs: 500 });
  assert.equal(voice.sound._fades.length, 1);
  assert.equal(voice.sound._fades[0].duration, 500);
  assert.equal(voice.sound._fades[0].volume, 0.25);
  assert.equal(voice.baseGain, 0.25);
});

test("resolved load failure or silent play cannot report a playing voice", async () => {
  installFakeFoundry();
  const engine = new AudioEngine();
  for (const phase of ["load", "play"]) {
    const voice = await engine.createVoice({ locator: "sounds/test.ogg" });
    voice.sound[phase] = async function () { this.failed = phase === "load"; return this; };
    assert.equal(await engine.play(voice.instanceId), false);
    assert.equal(voice.sound.playing, false);
  }
});
