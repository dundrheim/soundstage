/**
 * Soundstage — Director Console (ApplicationV2 + HandlebarsApplicationMixin)
 *
 * Foundry v14 notes (foundry.mjs 14.371):
 * - ApplicationV2 requires _renderHTML/_replaceHTML; the Handlebars mixin supplies them from PARTS.
 * - Click handlers are wired through DEFAULT_OPTIONS.actions and `data-action` attributes.
 *   `data-action="close"` is handled natively by ApplicationV2.
 * - Inputs (range/select) are bound manually in _onRender because they emit input/change, not click.
 */

const MODULE_ID = 'soundstage';
const CONSOLE_TEMPLATE = `modules/${MODULE_ID}/templates/console.hbs`;

const TABS = [
  { id: 'sfx', label: 'SOUNDSTAGE.TabSfx', icon: 'fa-solid fa-bolt' },
  { id: 'ambience', label: 'SOUNDSTAGE.TabAmbience', icon: 'fa-solid fa-water' },
  { id: 'music', label: 'SOUNDSTAGE.TabMusic', icon: 'fa-solid fa-music' }
];

const MIXER_CHANNELS = [
  { id: 'master', label: 'Master' },
  { id: 'sfx', label: 'SFX' },
  { id: 'ambience', label: 'Ambience' },
  { id: 'music', label: 'Music' }
];

const DEFAULT_MIX = { master: 1, sfx: 1, ambience: 1, music: 1, mute: false };
const MIXER_THROTTLE_MS = 40;

const clampMixerValue = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.max(0, Math.min(1, number));
};

const GRID_COLUMNS = [2, 3, 4, 5];
const TILE_SIZES = ['sm', 'md', 'lg'];
const SFX_GLYPHS = [
  'fa-bolt', 'fa-burst', 'fa-volume-high', 'fa-drum',
  'fa-wave-square', 'fa-fire', 'fa-wind', 'fa-crosshairs', 'fa-diamond'
];

/** Decorative per-button glyph; presentation only (no functional meaning). */
function glyphFor(id) {
  const source = String(id ?? '');
  let hash = 0;
  for (let i = 0; i < source.length; i++) hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
  return SFX_GLYPHS[hash % SFX_GLYPHS.length];
}

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class ConsoleUI extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: 'soundstage-console',
    window: {
      title: 'SOUNDSTAGE.ConsoleTitle',
      icon: 'fa-solid fa-sliders',
      minimizable: true,
      resizable: true
    },
    position: { width: 900, height: 600, left: 100, top: 100 },
    classes: ['soundstage', 'console'],
    actions: {
      tabChange: function (event, target) { return this._onTabChange(event, target.dataset.tab); },
      modeToggle: function (event) { return this._onModeToggle(event); },
      stopAll: function (event) { return this._onStopAll(event); },
      releaseSuspension: function (event) { return this._onReleaseSuspension(event); },
      releaseMusicOverride: function (event) { return this._onReleaseMusicOverride(event); },
      mixerMute: function (event, target) { return this._onMuteToggle(event, target.dataset.channel); },
      editUnlock: function (event) { return this._onEditUnlock(event); },
      play: function (event) { return this._onPlayMusic(event); },
      pause: function (event) { return this._onPauseMusic(event); },
      stop: function (event) { return this._onStopMusic(event); },
      next: function (event) { return this._onNextMusic(event); },
      previous: function (event) { return this._onPreviousMusic(event); },
      shuffle: function (event) { return this._onShuffleMusic(event); },
      repeat: function (event) { return this._onRepeatMusic(event); },
      sfxTrigger: function (event, target) { return this._onSfxTrigger(event, target.dataset.buttonId); },
      sfxStop: function (event, target) { return this._onSfxStop(event, target.dataset.buttonId); },
      sfxAdd: function (event, target) { return this._onSfxAdd(event, target.dataset.assetId); },
      libraryToggle: function (event) { return this._onLibraryToggle(event); },
      monitorsToggle: function (event) { return this._onMonitorsToggle(event); },
      globalMute: function (event) { return this._onGlobalMute(event); },
      minimize: function () { return this.minimize(); }
    }
  };

  static PARTS = {
    root: { template: CONSOLE_TEMPLATE, root: true }
  };

  constructor(soundstage) {
    super();
    this.soundstage = soundstage;
    this._activeTab = 'sfx';
    this._editUnlocked = false;
    this._searchQuery = '';
    this._libraryCollapsed = true;
    this._monitorsCollapsed = false;
    this._gridColumns = 4;
    this._tileSize = 'md';
    this._unsubscribe = null;
    this._mixerChannelStates = new Map();
    this._mixerDragChannel = null;
    this._mixerDragValue = null;
    this._renderedSessionSignature = null;
    this._renderDeferred = false;
    this._renderLoop = null;
    this._pendingRenderOptions = null;
  }

  render(options = {}) {
    if (this._mixerDragChannel !== null && !options?.force) {
      this._renderDeferred = true;
      return Promise.resolve(this);
    }
    this._renderDeferred = false;
    this._pendingRenderOptions = options;
    if (this._renderLoop) return this._renderLoop;

    // Serialize renders and re-render once if the structural session signature changed while a
    // render was in flight (e.g. an SFX change triggers a render just before a Stop All portrait).
    this._renderLoop = (async () => {
      let guard = 0;
      while (this._pendingRenderOptions && guard++ < 5) {
        const opts = this._pendingRenderOptions;
        this._pendingRenderOptions = null;
        await super.render(opts);
        if (this._mixerDragChannel !== null && !opts?.force) {
          this._renderDeferred = true;
          break;
        }
        if (this._renderDeferred) break;
        if (this.rendered && this._renderedSessionSignature && this._sessionUiSignature() !== this._renderedSessionSignature) {
          this._pendingRenderOptions = { ...opts };
        }
      }
      this._renderLoop = null;
      return this;
    })();
    return this._renderLoop;
  }

  async initialize() {
    let layout = null;
    try {
      layout = game.settings.get(MODULE_ID, 'userLayout');
    } catch (error) {
      console.warn('Soundstage | Could not read userLayout', error);
    }

    if (layout) {
      if (TABS.some(t => t.id === layout.activeTab)) this._activeTab = layout.activeTab;
      if (Number.isFinite(layout.consoleX)) this.options.position.left = layout.consoleX;
      if (Number.isFinite(layout.consoleY)) this.options.position.top = layout.consoleY;
      if (Number.isFinite(layout.consoleWidth)) this.options.position.width = layout.consoleWidth;
      if (Number.isFinite(layout.consoleHeight)) this.options.position.height = layout.consoleHeight;
      if (typeof layout.libraryCollapsed === 'boolean') this._libraryCollapsed = layout.libraryCollapsed;
      if (typeof layout.monitorsCollapsed === 'boolean') this._monitorsCollapsed = layout.monitorsCollapsed;
      if (GRID_COLUMNS.includes(layout.gridColumns)) this._gridColumns = layout.gridColumns;
      if (TILE_SIZES.includes(layout.tileSize)) this._tileSize = layout.tileSize;
    }

    this._unsubscribe = this.soundstage.sessionCoordinator.subscribeToPortraits(
      (payload) => this._onPortraitUpdate(payload)
    );

    console.log('Soundstage | ConsoleUI initialized');
  }

  _onPortraitUpdate(payload) {
    if (payload?.type === 'impulse') {
      if (this.rendered) this.render();
      return;
    }

    const sessionState = this._currentSession();
    const mixerState = sessionState?.gmMixerState ?? payload?.gmMixerState;
    if (mixerState) this._syncMixerDom(mixerState);

    if (!this.rendered) return;
    if (this._sessionUiSignature(sessionState) !== this._renderedSessionSignature) {
      this.render();
    }
  }

  _sessionUiSignature(sessionState = this._currentSession()) {
    return JSON.stringify({
      mode: sessionState?.mode ?? 'soundstage',
      suspended: Boolean(sessionState?.suspended),
      musicOverride: Boolean(sessionState?.musicOverride),
      activeSoundscapeId: sessionState?.activeSoundscapeId ?? null,
      boardId: sessionState?.boardState?.activeBoardId ?? 'default'
    });
  }

  _mixerChannelState(channel) {
    let state = this._mixerChannelStates.get(channel);
    if (!state) {
      state = { timer: null, lastSent: undefined, lastSentAt: 0, pending: undefined, overlay: undefined };
      this._mixerChannelStates.set(channel, state);
    }
    return state;
  }

  _mergeMixerOverlay(gmMixer) {
    const merged = { ...gmMixer };
    for (const [channel, state] of this._mixerChannelStates) {
      if (state.overlay !== undefined) merged[channel] = state.overlay;
    }
    return merged;
  }

  _updateMixerControlDom(input, value) {
    const safe = clampMixerValue(value);
    const percent = Math.round(safe * 100);
    input.style.setProperty('--ss-fill', `${percent}%`);
    const output = input.closest('.ss-channel-row')?.querySelector('.ss-mixer-value');
    if (output) output.textContent = `${percent}%`;
  }

  _syncMixerDom(gmMixerState) {
    if (!this.element || !gmMixerState) return;
    const mixer = { ...DEFAULT_MIX, ...gmMixerState };

    for (const channel of MIXER_CHANNELS) {
      const id = channel.id;
      const incoming = clampMixerValue(mixer[id]);
      const state = this._mixerChannelState(id);
      const dragging = this._mixerDragChannel === id;

      if (state.overlay !== undefined && Math.abs(state.overlay - incoming) < 0.0005) {
        state.overlay = undefined;
      }
      const displayValue = state.overlay !== undefined ? state.overlay : incoming;

      if (!dragging) {
        const input = this.element.querySelector(`[data-action="mixerChange"][data-channel="${id}"]`);
        if (input) {
          input.value = String(displayValue);
          this._updateMixerControlDom(input, displayValue);
        }
      }

      const key = id === 'master' ? 'mute' : `${id}Mute`;
      const muted = Boolean(mixer[key]);
      const muteButton = this.element.querySelector(`[data-action="mixerMute"][data-channel="${id}"]`);
      if (muteButton) {
        muteButton.classList.toggle('active', muted);
        muteButton.setAttribute('aria-pressed', muted ? 'true' : 'false');
        const icon = muteButton.querySelector('i');
        if (icon) {
          icon.classList.toggle('fa-volume-xmark', muted);
          icon.classList.toggle('fa-volume-high', !muted);
        }
      }
    }

    const masterMuted = Boolean(mixer.mute);
    const globalMuteButton = this.element.querySelector('[data-action="globalMute"]');
    if (globalMuteButton) {
      globalMuteButton.classList.toggle('active', masterMuted);
      globalMuteButton.setAttribute('aria-pressed', masterMuted ? 'true' : 'false');
      globalMuteButton.textContent = masterMuted
        ? this._localize('SOUNDSTAGE.Unmute')
        : this._localize('SOUNDSTAGE.Mute');
    }
  }

  _localize(key) {
    return game.i18n?.localize?.(key) ?? key;
  }

  _format(key, data = {}) {
    const i18n = game.i18n;
    if (typeof i18n?.format === 'function') {
      try {
        return i18n.format(key, data);
      } catch (error) {
        // fall through to manual substitution
      }
    }
    let text = this._localize(key);
    for (const [name, value] of Object.entries(data)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
    return text;
  }

  get activeTab() {
    return this._activeTab;
  }

  set activeTab(tabId) {
    if (!TABS.some(t => t.id === tabId) || this._activeTab === tabId) return;
    this._activeTab = tabId;
    this._saveLayout();
    if (this.rendered) this.render();
  }

  _saveLayout() {
    let layout = {};
    try {
      layout = game.settings.get(MODULE_ID, 'userLayout') ?? {};
    } catch (error) {
      return;
    }
    const rect = this.element?.getBoundingClientRect?.();
    const update = {
      ...layout,
      activeTab: this._activeTab,
      libraryCollapsed: this._libraryCollapsed,
      monitorsCollapsed: this._monitorsCollapsed,
      gridColumns: this._gridColumns,
      tileSize: this._tileSize
    };
    if (rect) {
      update.consoleX = rect.left;
      update.consoleY = rect.top;
      update.consoleWidth = rect.width;
      update.consoleHeight = rect.height;
    }
    game.settings.set(MODULE_ID, 'userLayout', update).catch((error) => {
      console.warn('Soundstage | Could not save userLayout', error);
    });
  }

  async _prepareContext(options) {
    const sessionState = this.soundstage.sessionCoordinator?.getSessionState?.();
    const catalog = this.soundstage.worldStore?.getCatalog?.() ?? {};

    const gmMixer = this._mergeMixerOverlay({ ...DEFAULT_MIX, ...(sessionState?.gmMixerState ?? {}) });

    const mixerChannels = MIXER_CHANNELS.map((channel) => {
      const raw = Number(gmMixer[channel.id]);
      const value = Number.isFinite(raw) ? raw : 1;
      const key = channel.id === 'master' ? 'mute' : `${channel.id}Mute`;
      return {
        ...channel,
        value,
        percent: Math.round(value * 100),
        muted: Boolean(gmMixer[key])
      };
    });

    const activeSoundscapeId = sessionState?.activeSoundscapeId ?? null;

    // Minimal library + soundboard projections (RF01: import -> soundboard -> trigger/stop).
    const library = this.soundstage.library;
    const boardId = sessionState?.boardState?.activeBoardId ?? "default";
    const activeVoices = this.soundstage.sfxManager?.getActiveVoices?.() ?? [];
    const activeByButton = new Map();
    for (const voice of activeVoices) {
      if (!voice.buttonId) continue;
      const list = activeByButton.get(voice.buttonId) ?? [];
      list.push(voice.instanceId);
      activeByButton.set(voice.buttonId, list);
    }
    const libraryAssets = (library?.getAssets?.({ query: this._searchQuery }) ?? []).map((asset) => ({
      id: asset.id,
      name: asset.name,
      category: asset.categories?.[0] ?? "",
      tags: asset.tags ?? []
    }));
    const sfxButtons = (library?.getButtonsForBoard?.(boardId) ?? []).map((button) => ({
      id: button.id,
      label: button.label,
      glyph: glyphFor(button.id),
      playing: activeByButton.has(button.id),
      instances: activeByButton.get(button.id)?.length ?? 0
    }));

    const mode = sessionState?.mode ?? 'soundstage';
    const isNative = mode === 'native';
    const suspended = Boolean(sessionState?.suspended);
    const musicOverride = Boolean(sessionState?.musicOverride);
    const activeVoicesLabel = activeVoices.length
      ? this._format('SOUNDSTAGE.ActiveVoices', { count: activeVoices.length })
      : '';
    const statusKey = isNative
      ? 'SOUNDSTAGE.StatusNative'
      : suspended
        ? 'SOUNDSTAGE.StatusSuspended'
        : 'SOUNDSTAGE.StatusReady';
    const statusBase = this._localize(statusKey);
    const statusText = activeVoicesLabel ? `${statusBase} · ${activeVoicesLabel}` : statusBase;

    const tabLabels = {
      sfx: this._localize('SOUNDSTAGE.TabSfx'),
      ambience: this._localize('SOUNDSTAGE.TabAmbience'),
      music: this._localize('SOUNDSTAGE.TabMusic')
    };
    const monitors = [];
    if (this._activeTab !== 'sfx') {
      monitors.push({
        id: 'sfx',
        label: tabLabels.sfx,
        icon: 'fa-solid fa-bolt',
        hint: this._localize('SOUNDSTAGE.MonitorIdle'),
        items: sfxButtons.filter((button) => button.playing).map((button) => ({ id: button.id, label: button.label }))
      });
    }
    if (this._activeTab !== 'ambience') {
      monitors.push({
        id: 'ambience',
        label: tabLabels.ambience,
        icon: 'fa-solid fa-water',
        hint: this._localize('SOUNDSTAGE.AmbienceEmpty'),
        items: []
      });
    }
    if (this._activeTab !== 'music') {
      monitors.push({
        id: 'music',
        label: tabLabels.music,
        icon: 'fa-solid fa-music',
        hint: this._localize('SOUNDSTAGE.MusicEmpty'),
        items: []
      });
    }

    return {
      tabs: TABS.map((tab) => ({ ...tab, label: this._localize(tab.label), active: tab.id === this._activeTab })),
      activeTab: this._activeTab,
      activeSfx: this._activeTab === 'sfx',
      activeAmbience: this._activeTab === 'ambience',
      activeMusic: this._activeTab === 'music',
      mode,
      isNative,
      suspended,
      musicOverride,
      showAutoState: !isNative && !suspended && !musicOverride,
      activeSoundscapeId,
      soundscapes: Object.values(catalog.soundscapes ?? {}).map((soundscape) => ({
        id: soundscape.id,
        name: soundscape.name,
        selected: soundscape.id === activeSoundscapeId
      })),
      gmMixer,
      mixerChannels,
      masterMuted: mixerChannels.find((channel) => channel.id === 'master')?.muted ?? false,
      boardId,
      libraryAssets,
      sfxButtons,
      activeVoicesLabel,
      statusText,
      searchQuery: this._searchQuery,
      monitors,
      // Auto-open an empty library so the import action stays discoverable.
      libraryCollapsed: this._libraryCollapsed && libraryAssets.length > 0,
      monitorsCollapsed: this._monitorsCollapsed,
      gridColumns: this._gridColumns,
      tileSize: this._tileSize,
      columnOptions: GRID_COLUMNS.map((value) => ({ value, selected: value === this._gridColumns })),
      tileOptions: [
        { id: 'sm', label: this._localize('SOUNDSTAGE.TileSmall'), selected: this._tileSize === 'sm' },
        { id: 'md', label: this._localize('SOUNDSTAGE.TileMedium'), selected: this._tileSize === 'md' },
        { id: 'lg', label: this._localize('SOUNDSTAGE.TileLarge'), selected: this._tileSize === 'lg' }
      ],
      showGridEdit: Boolean(game.user?.isGM && this._editUnlocked),
      editUnlocked: this._editUnlocked,
      userIsGM: Boolean(game.user?.isGM),
      sessionSignature: this._sessionUiSignature(sessionState)
    };
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this._renderedSessionSignature = context?.sessionSignature ?? this._sessionUiSignature();
    this._bindInputListeners();
  }

  _bindInputListeners() {
    if (!this.element) return;

    this.element.querySelectorAll('[data-action="mixerChange"]').forEach((input) => {
      const channel = input.dataset.channel;
      input.addEventListener('input', () => this._onMixerInput(input, channel));
      input.addEventListener('change', () => this._onMixerCommit(input, channel));
    });

    this.element.querySelectorAll('[data-action="soundscapeChange"]').forEach((select) => {
      select.addEventListener('change', (event) => {
        this._onSoundscapeChange(event, select.value);
      });
    });

    this.element.querySelectorAll('[data-action="seek"]').forEach((input) => {
      input.addEventListener('change', (event) => {
        this._onSeekMusic(event, Number.parseFloat(input.value));
      });
    });

    this.element.querySelectorAll('[data-ss-import]').forEach((input) => {
      input.addEventListener('change', (event) => {
        this._onImportFiles(event, input);
      });
    });

    this.element.querySelectorAll('[data-action="librarySearch"]').forEach((input) => {
      input.addEventListener('change', () => {
        this._searchQuery = input.value ?? '';
        if (this.rendered) this.render();
      });
    });

    this.element.querySelectorAll('[data-ss-grid-columns]').forEach((select) => {
      select.addEventListener('change', () => {
        const columns = Number.parseInt(select.value, 10);
        if (!GRID_COLUMNS.includes(columns)) return;
        this._gridColumns = columns;
        this._saveLayout();
        if (this.rendered) this.render();
      });
    });

    this.element.querySelectorAll('[data-ss-grid-tile]').forEach((select) => {
      select.addEventListener('change', () => {
        if (!TILE_SIZES.includes(select.value)) return;
        this._tileSize = select.value;
        this._saveLayout();
        if (this.rendered) this.render();
      });
    });
  }

  _currentSession() {
    return this.soundstage.sessionCoordinator?.getSessionState?.() ?? null;
  }

  async _submit(command) {
    const coordinator = this.soundstage.sessionCoordinator;
    if (coordinator?.submitCommand) {
      try {
        return await coordinator.submitCommand(command);
      } catch (error) {
        console.warn('Soundstage | Command failed', command, error);
        return { success: false, error: error.message };
      }
    }
    return { success: false, error: 'Coordinator unavailable' };
  }

  _notify(type, key, details = "") {
    const message = `${this._localize(key)}${details ? `: ${details}` : ""}`;
    try {
      ui.notifications?.[type]?.(message);
    } catch (error) {
      console.warn(message);
    }
  }

  async _onImportFiles(event, input) {
    const files = Array.from(input?.files ?? []);
    if (!files.length) return;
    try {
      const results = await this.soundstage.importManager.importFiles(files);
      const failed = results.filter((r) => r.status === "failed");
      const done = results.length - failed.length;
      if (done > 0) this._notify("info", "SOUNDSTAGE.ImportDone", `${done}/${results.length}`);
      if (failed.length) {
        this._notify("warn", "SOUNDSTAGE.ImportFailed", failed.map((f) => `${f.itemId} (${f.error})`).join(", "));
      }
    } catch (error) {
      this._notify("error", "SOUNDSTAGE.ImportFailed", error.message);
    } finally {
      if (input) input.value = "";
      if (this.rendered) this.render();
    }
  }

  async _onSfxAdd(event, assetId) {
    try {
      const result = await this.soundstage.importManager.addAssetToSoundboard(assetId);
      if (!result?.success) this._notify("warn", "SOUNDSTAGE.AddFailed", result?.error ?? "");
      else this._notify("info", "SOUNDSTAGE.AddDone");
    } catch (error) {
      this._notify("error", "SOUNDSTAGE.AddFailed", error.message);
    } finally {
      if (this.rendered) this.render();
    }
  }

  async _onSfxTrigger(event, buttonId) {
    try {
      const result = await this.soundstage.sfxManager.triggerButton(buttonId);
      if (!result?.success) this._notify("warn", "SOUNDSTAGE.SfxFailed", result?.error ?? "");
    } catch (error) {
      this._notify("error", "SOUNDSTAGE.SfxFailed", error.message);
    } finally {
      if (this.rendered) this.render();
    }
  }

  async _onSfxStop(event, buttonId) {
    const voices = (this.soundstage.sfxManager?.getActiveVoices?.() ?? []).filter((v) => v.buttonId === buttonId);
    for (const voice of voices) {
      await this.soundstage.sfxManager.stopInstance(voice.instanceId);
    }
    if (this.rendered) this.render();
  }

  async _onTabChange(event, tabId) {
    this.activeTab = tabId;
  }

  async _onModeToggle() {
    const sessionState = this._currentSession();
    if (sessionState?.mode === 'native') {
      await this.soundstage.nativeIntegration.enterSoundstageMode();
    } else {
      await this.soundstage.nativeIntegration.enterNativeMode();
    }
  }

  async _onStopAll() {
    await this._submit({ type: 'stopAll' });
  }

  async _onReleaseSuspension() {
    await this._submit({ type: 'releaseSuspension' });
  }

  async _onReleaseMusicOverride() {
    await this._submit({ type: 'releaseMusicOverride' });
  }

  async _onMuteToggle(event, channel) {
    const sessionState = this._currentSession();
    if (!sessionState) return;
    const gmMixer = this._mergeMixerOverlay({ ...DEFAULT_MIX, ...(sessionState.gmMixerState ?? {}) });
    if (channel === 'master') {
      gmMixer.mute = !gmMixer.mute;
    } else {
      gmMixer[`${channel}Mute`] = !gmMixer[`${channel}Mute`];
    }
    await this._submit({ type: 'setMixerState', gmMixerState: gmMixer });
  }

  _onMixerInput(input, channel) {
    const value = clampMixerValue(input.value);
    if (input.ownerDocument?.activeElement !== input) {
      try {
        input.focus({ preventScroll: true });
      } catch (error) {
        input.focus();
      }
    }
    this._updateMixerControlDom(input, value);
    this._mixerDragChannel = channel;
    this._mixerDragValue = value;
    this._queueMixerValue(channel, value);
  }

  _onMixerCommit(input, channel) {
    const value = clampMixerValue(input.value);
    this._updateMixerControlDom(input, value);
    if (this._mixerDragChannel === channel) {
      this._mixerDragChannel = null;
      this._mixerDragValue = null;
    }
    const state = this._mixerChannelState(channel);
    if (state.timer !== null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    state.pending = undefined;
    this._flushMixerValue(channel, value);
    if (this._renderDeferred) {
      this._renderDeferred = false;
      setTimeout(() => {
        if (this.rendered && this._mixerDragChannel === null) this.render();
      }, 0);
    }
  }

  _queueMixerValue(channel, value) {
    const state = this._mixerChannelState(channel);
    state.pending = value;
    if (state.timer !== null) return;

    const sinceLast = Date.now() - state.lastSentAt;
    if (state.lastSent === undefined || sinceLast >= MIXER_THROTTLE_MS) {
      this._flushMixerValue(channel, value);
      state.timer = setTimeout(() => {
        state.timer = null;
        const pending = state.pending;
        state.pending = undefined;
        if (pending !== undefined && (state.lastSent === undefined || Math.abs(state.lastSent - pending) > 0.0005)) {
          this._flushMixerValue(channel, pending);
        }
      }, MIXER_THROTTLE_MS);
    } else {
      state.timer = setTimeout(() => {
        state.timer = null;
        const pending = state.pending;
        state.pending = undefined;
        if (pending !== undefined && (state.lastSent === undefined || Math.abs(state.lastSent - pending) > 0.0005)) {
          this._flushMixerValue(channel, pending);
        }
      }, Math.max(1, MIXER_THROTTLE_MS - sinceLast));
    }
  }

  _flushMixerValue(channel, value) {
    const safeValue = clampMixerValue(value);
    const state = this._mixerChannelState(channel);
    state.lastSent = safeValue;
    state.lastSentAt = Date.now();
    state.pending = undefined;
    state.overlay = safeValue;

    const sessionState = this._currentSession();
    if (!sessionState) {
      state.overlay = undefined;
      return Promise.resolve({ success: false, error: 'Session unavailable' });
    }

    const gmMixer = this._mergeMixerOverlay({ ...DEFAULT_MIX, ...(sessionState.gmMixerState ?? {}) });
    gmMixer[channel] = safeValue;

    return this._submit({ type: 'setMixerState', gmMixerState: gmMixer }).then((result) => {
      if (!result?.success) {
        state.overlay = undefined;
        const latest = this._currentSession()?.gmMixerState;
        if (latest) this._syncMixerDom(latest);
      }
      return result;
    });
  }

  async _onMixerChange(event, channel, value) {
    const safeValue = clampMixerValue(value);
    this._mixerDragChannel = null;
    this._mixerDragValue = null;
    const state = this._mixerChannelState(channel);
    if (state.timer !== null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    state.pending = undefined;
    await this._flushMixerValue(channel, safeValue);
  }

  async _onSoundscapeChange(event, soundscapeId) {
    await this._submit({ type: 'applySoundscape', soundscapeId });
  }

  async _onEditUnlock() {
    if (!game.user?.isGM) return;
    this._editUnlocked = !this._editUnlocked;
    if (this.rendered) this.render();
  }

  async _onLibraryToggle() {
    this._libraryCollapsed = !this._libraryCollapsed;
    this._saveLayout();
    if (this.rendered) this.render();
  }

  async _onMonitorsToggle() {
    this._monitorsCollapsed = !this._monitorsCollapsed;
    this._saveLayout();
    if (this.rendered) this.render();
  }

  async _onGlobalMute(event) {
    return this._onMuteToggle(event, 'master');
  }

  async _onPlayMusic() {
    await this._submit({ type: 'playMusic' });
  }

  async _onPauseMusic() {
    await this._submit({ type: 'pauseMusic' });
  }

  async _onStopMusic() {
    await this._submit({ type: 'stopMusic' });
  }

  async _onNextMusic() {
    await this._submit({ type: 'nextMusic' });
  }

  async _onPreviousMusic() {
    await this._submit({ type: 'previousMusic' });
  }

  async _onSeekMusic(event, position) {
    const value = Math.max(0, Number.isFinite(position) ? position : 0);
    await this._submit({ type: 'seekMusic', position: value });
  }

  async _onShuffleMusic() {
    const musicState = this.soundstage.musicManager.getState();
    this.soundstage.musicManager.setShuffle(!musicState.shuffle);
    if (this.rendered) this.render();
  }

  async _onRepeatMusic() {
    const musicState = this.soundstage.musicManager.getState();
    const modes = ['none', 'one', 'all'];
    const currentIndex = Math.max(0, modes.indexOf(musicState.repeat));
    this.soundstage.musicManager.setRepeat(modes[(currentIndex + 1) % modes.length]);
    if (this.rendered) this.render();
  }

  toggle() {
    if (this.rendered) {
      this.close();
    } else {
      this.render({ force: true });
    }
  }

  open() {
    return this.render({ force: true });
  }

  async close(options = {}) {
    if (this.rendered) this._saveLayout();
    await super.close(options);
    if (this._unsubscribe) {
      this._unsubscribe();
      this._unsubscribe = null;
    }
  }
}

export default ConsoleUI;
