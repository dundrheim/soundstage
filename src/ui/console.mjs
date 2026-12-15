import { ApplicationV2 } from 'foundry/applications/api/ApplicationV2.mjs';
import { Handlebars } from 'foundry/utils/handlebars.mjs';

const CONSOLE_TEMPLATE = 'modules/soundstage/templates/console.hbs';

const TABS = [
  { id: 'sfx', label: 'SFX', icon: 'fa-bolt' },
  { id: 'ambience', label: 'Ambience', icon: 'fa-cloud' },
  { id: 'music', label: 'Music', icon: 'fa-music' }
];

export class ConsoleUI extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 'soundstage-console',
    window: {
      title: 'Soundstage',
      icon: 'fa-soundboard',
      minimizable: true,
      resizable: true,
      controls: [
        { action: 'minimize', icon: 'fa-window-minimize' },
        { action: 'close', icon: 'fa-times' }
      ]
    },
    position: {
      width: 900,
      height: 600,
      left: 100,
      top: 100
    },
    tag: 'section',
    classes: ['soundstage', 'console'],
    template: CONSOLE_TEMPLATE
  };

  constructor(soundstage) {
    super();
    this.soundstage = soundstage;
    this._activeTab = 'sfx';
    this._minimized = false;
    this._editUnlocked = false;
  }

  async initialize() {
    const layout = game.settings.get('soundstage', 'userLayout');
    if (layout) {
      this._activeTab = layout.activeTab || 'sfx';
      if (layout.consoleX !== null) this.options.position.left = layout.consoleX;
      if (layout.consoleY !== null) this.options.position.top = layout.consoleY;
      if (layout.consoleWidth) this.options.position.width = layout.consoleWidth;
      if (layout.consoleHeight) this.options.position.height = layout.consoleHeight;
    }

    this._registerHandlebarsHelpers();

    this._unsubscribe = this.soundstage.sessionCoordinator.subscribeToPortraits(
      (state) => this._onPortraitUpdate(state)
    );

    console.log('Soundstage | ConsoleUI initialized');
  }

  _registerHandlebarsHelpers() {
    Handlebars.registerHelper('eq', (a, b) => a === b);
    Handlebars.registerHelper('multiply', (a, b) => a * b);
    Handlebars.registerHelper('round', (a) => Math.round(a));
    Handlebars.registerHelper('concat', (...args) => {
      // Last arg is the Handlebars options object
      const parts = args.slice(0, -1);
      return parts.join('');
    });
  }

  _onPortraitUpdate(state) {
    this.render(false);
  }

  get activeTab() {
    return this._activeTab;
  }

  set activeTab(tabId) {
    if (TABS.some(t => t.id === tabId)) {
      this._activeTab = tabId;
      this._saveLayout();
      this.render(false);
    }
  }

  _saveLayout() {
    const layout = game.settings.get('soundstage', 'userLayout');
    const rect = this.element?.getBoundingClientRect();
    if (rect) {
      game.settings.set('soundstage', 'userLayout', {
        ...layout,
        activeTab: this._activeTab,
        consoleX: rect.left,
        consoleY: rect.top,
        consoleWidth: rect.width,
        consoleHeight: rect.height
      });
    }
  }

  async _prepareContext() {
    const sessionState = this.soundstage.sessionCoordinator.getSessionState();
    const catalog = this.soundstage.worldStore.getCatalog();

    const gmMixer = sessionState?.gmMixerState || { master: 1, sfx: 1, ambience: 1, music: 1, mute: false };
    const mixerChannels = [
      { id: 'master', label: 'Master' },
      { id: 'sfx', label: 'SFX' },
      { id: 'ambience', label: 'Ambience' },
      { id: 'music', label: 'Music' }
    ];

    const monitors = [
      { id: 'ambience', label: 'Ambience' },
      { id: 'music', label: 'Music' }
    ];

    return {
      tabs: TABS,
      activeTab: this._activeTab,
      mode: sessionState?.mode || 'soundstage',
      suspended: sessionState?.suspended || false,
      musicOverride: sessionState?.musicOverride || false,
      activeSoundscape: sessionState?.activeSoundscapeId
        ? this.soundstage.library.getSoundscape(sessionState.activeSoundscapeId)
        : null,
      soundscapes: Object.values(catalog.soundscapes),
      gmMixer,
      mixerChannels,
      monitors,
      editUnlocked: this._editUnlocked,
      userIsGM: game.user?.isGM
    };
  }

  async _onRender(context, options) {
    super._onRender(context, options);
    this._bindEventListeners();
  }

  _bindEventListeners() {

    this.element.querySelectorAll('[data-action="tab-change"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onTabChange(ev, btn.dataset.tab));
    });

    this.element.querySelectorAll('[data-action="mode"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onModeToggle(ev));
    });

    this.element.querySelectorAll('[data-action="stop-all"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onStopAll(ev));
    });

    this.element.querySelectorAll('[data-action="release-suspension"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onReleaseSuspension(ev));
    });

    this.element.querySelectorAll('[data-action="release-music-override"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onReleaseMusicOverride(ev));
    });

    this.element.querySelectorAll('[data-action="mute-toggle"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onMuteToggle(ev, btn.dataset.channel));
    });

    this.element.querySelectorAll('[data-action="mixer-change"]').forEach(input => {
      input.addEventListener('input', (ev) => this._onMixerChange(ev, input.dataset.channel, parseFloat(input.value)));
    });

    this.element.querySelectorAll('[data-action="soundscape-change"]').forEach(select => {
      select.addEventListener('change', (ev) => this._onSoundscapeChange(ev, select.value));
    });

    this.element.querySelectorAll('[data-action="edit-unlock"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onEditUnlock(ev));
    });

    this.element.querySelectorAll('[data-action="play"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onPlayMusic(ev));
    });
    this.element.querySelectorAll('[data-action="pause"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onPauseMusic(ev));
    });
    this.element.querySelectorAll('[data-action="stop"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onStopMusic(ev));
    });
    this.element.querySelectorAll('[data-action="next"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onNextMusic(ev));
    });
    this.element.querySelectorAll('[data-action="previous"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onPreviousMusic(ev));
    });
    this.element.querySelectorAll('[data-action="seek"]').forEach(input => {
      input.addEventListener('change', (ev) => this._onSeekMusic(ev, parseFloat(input.value)));
    });
    this.element.querySelectorAll('[data-action="shuffle"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onShuffleMusic(ev));
    });
    this.element.querySelectorAll('[data-action="repeat"]').forEach(btn => {
      btn.addEventListener('click', (ev) => this._onRepeatMusic(ev));
    });

    this.element.querySelectorAll('[data-action="minimize"]').forEach(btn => {
      btn.addEventListener('click', () => this.minimize());
    });
    this.element.querySelectorAll('[data-action="close"]').forEach(btn => {
      btn.addEventListener('click', () => this.close());
    });
  }

  async _onTabChange(event, tabId) {
    this.activeTab = tabId;
  }

  async _onModeToggle(event) {
    const sessionState = this.soundstage.sessionCoordinator.getSessionState();
    if (sessionState.mode === 'soundstage') {
      await this.soundstage.nativeIntegration.enterNativeMode();
    } else {
      await this.soundstage.nativeIntegration.enterSoundstageMode();
    }
  }

  async _onStopAll(event) {
    await this.soundstage.soundscapeDirector.stopAll();
  }

  async _onReleaseSuspension(event) {
    await this.soundstage.soundscapeDirector.releaseSuspension();
  }

  async _onReleaseMusicOverride(event) {
    await this.soundstage.soundscapeDirector.releaseMusicOverride();
  }

  async _onMuteToggle(event, channel) {
    const sessionState = this.soundstage.sessionCoordinator.getSessionState();
    if (sessionState) {
      sessionState.gmMixerState = sessionState.gmMixerState || { master: 1, sfx: 1, ambience: 1, music: 1, mute: false };
      if (channel === 'master') {
        sessionState.gmMixerState.mute = !sessionState.gmMixerState.mute;
      } else {
        sessionState.gmMixerState[channel + 'Mute'] = !sessionState.gmMixerState[channel + 'Mute'];
      }
      this.soundstage.sessionCoordinator.updateSessionState(sessionState);
    }
  }

  async _onMixerChange(event, channel, value) {
    const sessionState = this.soundstage.sessionCoordinator.getSessionState();
    if (sessionState) {
      sessionState.gmMixerState = sessionState.gmMixerState || { master: 1, sfx: 1, ambience: 1, music: 1, mute: false };
      sessionState.gmMixerState[channel] = value;
      this.soundstage.sessionCoordinator.updateSessionState(sessionState);
    }
  }

  async _onSoundscapeChange(event, soundscapeId) {
    await this.soundstage.soundscapeDirector.applySoundscape(soundscapeId);
  }

  async _onEditUnlock(event) {
    if (!game.user?.isGM) return;
    this._editUnlocked = !this._editUnlocked;
    this.render(false);
  }

  async _onPlayMusic(event) {
    await this.soundstage.musicManager.play();
  }

  async _onPauseMusic(event) {
    await this.soundstage.musicManager.pause();
  }

  async _onStopMusic(event) {
    await this.soundstage.musicManager.stop();
  }

  async _onNextMusic(event) {
    await this.soundstage.musicManager.next();
  }

  async _onPreviousMusic(event) {
    await this.soundstage.musicManager.previous();
  }

  async _onSeekMusic(event, position) {
    await this.soundstage.musicManager.seek(position);
  }

  async _onShuffleMusic(event) {
    const musicState = this.soundstage.musicManager.getState();
    this.soundstage.musicManager.setShuffle(!musicState.shuffle);
  }

  async _onRepeatMusic(event) {
    const musicState = this.soundstage.musicManager.getState();
    const modes = ['none', 'one', 'all'];
    const currentIndex = modes.indexOf(musicState.repeat);
    const nextMode = modes[(currentIndex + 1) % modes.length];
    this.soundstage.musicManager.setRepeat(nextMode);
  }

  _onPortraitUpdate(state) {
    this.render(false);
  }

  get activeTab() {
    return this._activeTab;
  }

  set activeTab(tabId) {
    if (TABS.some(t => t.id === tabId)) {
      this._activeTab = tabId;
      this._saveLayout();
      this.render(false);
    }
  }

  _saveLayout() {
    const layout = game.settings.get('soundstage', 'userLayout');
    const rect = this.element?.getBoundingClientRect();
    if (rect) {
      game.settings.set('soundstage', 'userLayout', {
        ...layout,
        activeTab: this._activeTab,
        consoleX: rect.left,
        consoleY: rect.top,
        consoleWidth: rect.width,
        consoleHeight: rect.height
      });
    }
  }

  toggle() {
    if (this.rendered) {
      this.close();
    } else {
      this.render(true);
    }
  }

  open() {
    this.render(true);
  }

  close() {
    super.close();
    this._saveLayout();
    if (this._unsubscribe) {
      this._unsubscribe();
      this._unsubscribe = null;
    }
  }
}

export default ConsoleUI;
