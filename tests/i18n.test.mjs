import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Foundry Localization.localize uses foundry.utils.getProperty(translations, "A.B.C"),
// which splits on dots. Flat JSON keys containing dots never resolve.
const translations = JSON.parse(readFileSync(new URL("../lang/pt-BR.json", import.meta.url), "utf8"));

function getProperty(obj, path) {
  return path.split(".").reduce((value, part) => value?.[part], obj);
}

test("lang/pt-BR.json uses nested objects, not flat dotted keys", () => {
  for (const key of Object.keys(translations)) {
    assert.equal(key.includes("."), false, `top-level key must not contain a dot: ${key}`);
  }
});

test("console title, tab labels and settings names resolve through dotted paths", () => {
  const keys = [
    "SOUNDSTAGE.ConsoleTitle",
    "SOUNDSTAGE.OpenConsole",
    "SOUNDSTAGE.TabSfx",
    "SOUNDSTAGE.TabAmbience",
    "SOUNDSTAGE.TabMusic",
    "SOUNDSTAGE.Import",
    "SOUNDSTAGE.Library",
    "SOUNDSTAGE.Search",
    "SOUNDSTAGE.LibraryEmpty",
    "SOUNDSTAGE.AddToSoundboard",
    "SOUNDSTAGE.NoSfxButtons",
    "SOUNDSTAGE.Playing",
    "SOUNDSTAGE.Stop",
    "SOUNDSTAGE.ImportDone",
    "SOUNDSTAGE.ImportFailed",
    "SOUNDSTAGE.AddDone",
    "SOUNDSTAGE.AddFailed",
    "SOUNDSTAGE.SfxFailed",
    "soundstage.settings.catalog.name",
    "soundstage.settings.catalog.hint",
    "soundstage.settings.permissionPolicy.name",
    "soundstage.settings.userLayout.name",
    "soundstage.settings.userFavorites.name",
    "soundstage.settings.personalMix.name",
    "soundstage.settings.consoleState.name",
    "soundstage.settings.audioMasterGain.name",
    "soundstage.settings.enableNativeFallback.name",
    "soundstage.console.title",
    "soundstage.console.tab.sfx",
    "soundstage.console.stopall",
    "soundstage.console.edit.unlock"
  ];

  for (const key of keys) {
    const value = getProperty(translations, key);
    assert.equal(typeof value, "string", `missing translation: ${key}`);
    assert.notEqual(value, key);
  }

  assert.equal(getProperty(translations, "SOUNDSTAGE.ConsoleTitle"), "Soundstage");
  assert.equal(getProperty(translations, "SOUNDSTAGE.TabSfx"), "SFX");
  assert.equal(getProperty(translations, "SOUNDSTAGE.TabAmbience"), "Ambience");
  assert.equal(getProperty(translations, "SOUNDSTAGE.TabMusic"), "Music");
});
