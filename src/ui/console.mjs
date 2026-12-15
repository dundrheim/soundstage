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
  { id: 'ambience', label: 'SOUNDSTAGE.TabAmbience', icon: 'fa-solid fa-cloud' },
  { id: 'music', label: 'SOUNDSTAGE.TabMusic', icon: 'fa-solid fa-music' }
];

const MIXER_CHANNELS = [
  { id: 'master', label: 'Master' },
  { id: 'sfx', label: 'SFX' },
  { id: 'ambience', label: 'Ambience' },
  { id: 'music', label: 'Music' }
];

const DEFAULT_MIX = { master: 1, sfx: 1, ambience: 1, music: 1, mute: false };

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
    this._unsubscribe = null;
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
    }

    this._unsubscribe = this.soundstage.sessionCoordinator.subscribeToPortraits(
      () => this._onPortraitUpdate()
    );

    console.log('Soundstage | ConsoleUI initialized');
  }

  _onPortraitUpdate() {
    if (this.rendered) this.render();
  }

  _localize(key) {
    return game.i18n?.localize?.(key) ?? key;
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
    const update = { ...layout, activeTab: this._activeTab };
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

    const gmMixer = { ...DEFAULT_MIX, ...(sessionState?.gmMixerState ?? {}) };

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

    return {
      tabs: TABS.map((tab) => ({ ...tab, label: this._localize(tab.label), active: tab.id === this._activeTab })),
      activeTab: this._activeTab,
      activeSfx: this._activeTab === 'sfx',
      activeAmbience: this._activeTab === 'ambience',
      activeMusic: this._activeTab === 'music',
      mode: sessionState?.mode ?? 'soundstage',
      isNative: (sessionState?.mode ?? 'soundstage') === 'native',
      suspended: Boolean(sessionState?.suspended),
      musicOverride: Boolean(sessionState?.musicOverride),
      activeSoundscapeId,
      soundscapes: Object.values(catalog.soundscapes ?? {}).map((soundscape) => ({
        id: soundscape.id,
        name: soundscape.name,
        selected: soundscape.id === activeSoundscapeId
      })),
      gmMixer,
      mixerChannels,
      monitors: [
        { id: 'ambience', label: 'Ambience' },
        { id: 'music', label: 'Music' }
      ],
      editUnlocked: this._editUnlocked,
      userIsGM: Boolean(game.user?.isGM)
    };
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this._bindInputListeners();
  }

  _bindInputListeners() {
    if (!this.element) return;

    this.element.querySelectorAll('[data-action="mixerChange"]').forEach((input) => {
      input.addEventListener('input', (event) => {
        this._onMixerChange(event, input.dataset.channel, Number.parseFloat(input.value));
      });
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
    const gmMixer = { ...DEFAULT_MIX, ...(sessionState.gmMixerState ?? {}) };
    if (channel === 'master') {
      gmMixer.mute = !gmMixer.mute;
    } else {
      gmMixer[`${channel}Mute`] = !gmMixer[`${channel}Mute`];
    }
    await this._submit({ type: 'setMixerState', gmMixerState: gmMixer });
  }

  async _onMixerChange(event, channel, value) {
    const sessionState = this._currentSession();
    if (!sessionState) return;
    const safeValue = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1));
    const gmMixer = { ...DEFAULT_MIX, ...(sessionState.gmMixerState ?? {}), [channel]: safeValue };
    await this._submit({ type: 'setMixerState', gmMixerState: gmMixer });
  }

  async _onSoundscapeChange(event, soundscapeId) {
    await this._submit({ type: 'applySoundscape', soundscapeId });
  }

  async _onEditUnlock() {
    if (!game.user?.isGM) return;
    this._editUnlocked = !this._editUnlocked;
    if (this.rendered) this.render();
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
