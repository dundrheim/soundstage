/**
 * Minimal Foundry v14 runtime fakes for node --test.
 * These tests validate isolated module logic, not the real Foundry runtime.
 * Every assumption about the real API must be confirmed in runtime (see docs/evidence/E0.md).
 */

export function createFakeSound(src = "sounds/test.ogg", options = {}) {
  const listeners = new Map();
  const sound = {
    src,
    _state: "none",
    _loaded: false,
    _played: [],
    _stops: 0,
    _stopOptions: null,
    _pauses: 0,
    _fades: [],
    _time: 0,
    playing: false,
    loop: false,
    volume: undefined,
    async load() {
      if (options.failLoad) throw new Error("load failed");
      this._loaded = true;
      this._state = "loaded";
      return this;
    },
    async play(playOptions = {}) {
      this._played.push({ ...playOptions });
      this._state = "playing";
      this.playing = true;
      return this;
    },
    pause() {
      this._pauses++;
      this._state = "paused";
      this.playing = false;
    },
    async stop(stopOptions = {}) {
      this._stops++;
      this._stopOptions = stopOptions;
      this._state = "stopped";
      this.playing = false;
      return this;
    },
    async fade(volume, fadeOptions = {}) {
      this._fades.push({ volume, ...fadeOptions });
      this.volume = volume;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type) {
      for (const fn of listeners.get(type) ?? []) fn({ type });
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    }
  };

  Object.defineProperty(sound, "currentTime", {
    get() {
      return this._state === "playing" ? this._time : undefined;
    }
  });

  return sound;
}

export function installFakeFoundry(overrides = {}) {
  const settingsStore = new Map();
  const createdSounds = [];

  const users = overrides.users ?? new Map([
    ["gm1", { id: "gm1", isGM: true }],
    ["player1", { id: "player1", isGM: false }],
    ["player2", { id: "player2", isGM: false }]
  ]);
  // Foundry exposes Users#activeGM; the coordinator uses it to elect itself.
  users.activeGM = overrides.activeGM ?? users.get("gm1") ?? null;

  globalThis.game = {
    user: overrides.user ?? users.get("gm1"),
    users,
    world: { id: overrides.worldId ?? "test-world" },
    i18n: { localize: (key) => key },
    settings: {
      _store: settingsStore,
      register() {},
      get(namespace, key) {
        return settingsStore.get(`${namespace}.${key}`);
      },
      async set(namespace, key, value) {
        settingsStore.set(`${namespace}.${key}`, value);
        return value;
      }
    },
    audio: {
      locked: false,
      unlock: Promise.resolve(),
      create({ src, singleton }) {
        const sound = createFakeSound(src);
        sound.singleton = singleton;
        createdSounds.push(sound);
        return sound;
      }
    },
    socket: { emit() {}, on() {}, off() {} },
    playlists: new Map(),
    modules: new Map()
  };

  const uploaded = [];
  const createdDirs = [];
  class FakeApplicationV2 {
    constructor(options = {}) {
      const defaults = this.constructor.DEFAULT_OPTIONS ?? {};
      this.options = Object.freeze({
        ...defaults,
        ...options,
        position: { ...(defaults.position ?? {}), ...(options.position ?? {}) }
      });
      this.rendered = false;
      this._renders = 0;
    }
    render() { this._renders++; return Promise.resolve(this); }
    async close() { this.rendered = false; }
    minimize() {}
    _configureRenderParts() {
      return JSON.parse(JSON.stringify(this.constructor.PARTS ?? {}));
    }
  }
  globalThis.foundry = {
    applications: {
      api: {
        ApplicationV2: FakeApplicationV2,
        HandlebarsApplicationMixin: (Base) => class extends Base {}
      },
      apps: {
        FilePicker: {
          implementation: {
            async createDirectory(source, path) {
              createdDirs.push({ source, path });
              return { path };
            },
            async upload(source, path, file) {
              uploaded.push({ source, path, name: file.name });
              return { path: `${path}/${file.name}` };
            }
          }
        }
      },
      handlebars: {
        async renderTemplate() { return "<div></div>"; },
        async loadTemplates() {}
      }
    },
    data: {
      fields: {
        ObjectField: class { constructor(options) { this.options = options; } },
        ArrayField: class { constructor(element, options) { this.element = element; this.options = options; } },
        StringField: class {},
        NumberField: class {},
        BooleanField: class {}
      }
    }
  };

  globalThis.Hooks = { on() {}, once() {}, off() {} };
  globalThis.ui = {
    notifications: { warn() {}, error() {}, info() {} }
  };

  return { settingsStore, createdSounds, uploaded, createdDirs };
}
