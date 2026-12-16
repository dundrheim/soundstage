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
const STUDIO_TEMPLATE = `modules/${MODULE_ID}/templates/studio.hbs`;
const PARTIAL_TEMPLATES = [
  `modules/${MODULE_ID}/templates/partials/brandbar.hbs`,
  `modules/${MODULE_ID}/templates/partials/director.hbs`,
  `modules/${MODULE_ID}/templates/partials/sfx-panel.hbs`,
  `modules/${MODULE_ID}/templates/partials/sfx-inspector.hbs`,
  `modules/${MODULE_ID}/templates/partials/ambience-panel.hbs`,
  `modules/${MODULE_ID}/templates/partials/music-panel.hbs`
];
const ASSET_DRAG_MIME = 'application/x-soundstage-asset';
const STUDIO_CATEGORIES = [
  { id: 'sfx', label: 'SOUNDSTAGE.TabSfx' },
  { id: 'ambience', label: 'SOUNDSTAGE.TabAmbience' },
  { id: 'music', label: 'SOUNDSTAGE.TabMusic' }
];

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

const formatTime = (seconds) => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

const GRID_COLUMNS = [2, 3, 4, 5];
const TILE_SIZES = ['sm', 'md', 'lg'];
const SFX_GLYPHS = [
  'fa-bolt', 'fa-burst', 'fa-volume-high', 'fa-drum',
  'fa-wave-square', 'fa-fire', 'fa-wind', 'fa-crosshairs', 'fa-diamond',
  'fa-star', 'fa-bell', 'fa-skull', 'fa-explosion', 'fa-music'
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
      sfxSelect: function (event, target) { return this._onSfxSelect(event, target.dataset.buttonId); },
      sfxFavorite: function (event, target) { return this._onSfxFavorite(event, target.dataset.buttonId); },
      sfxPreview: function (event, target) { return this._onSfxPreview(event, target); },
      sfxSave: function (event) { return this._onSfxSave(event); },
      sfxDelete: function (event, target) { return this._onSfxDelete(event, target.dataset.buttonId); },
      sfxMove: function (event, target) { return this._onSfxMove(event, target.dataset.buttonId, target.dataset.direction); },
      sfxFavoriteFilter: function (event) { return this._onSfxFavoriteFilter(event); },
      groupCreate: function (event) { return this._onGroupCreate(event); },
      groupRename: function (event, target) { return this._onGroupRename(event, target.dataset.groupId); },
      groupDelete: function (event, target) { return this._onGroupDelete(event, target.dataset.groupId); },
      assetFavorite: function (event, target) { return this._onAssetFavorite(event, target.dataset.assetId); },
      assetFavoritesFilter: function (event) { return this._onAssetFavoritesFilter(event); },
      assetDelete: function (event, target) { return this._onAssetDelete(event, target.dataset.assetId); },
      libraryToggle: function (event) { return this._onLibraryToggle(event); },
      monitorsToggle: function (event) { return this._onMonitorsToggle(event); },
      globalMute: function (event) { return this._onGlobalMute(event); },
      ambienceToggle: function (event, target) { return this._onAmbienceToggle(event, target.dataset.layerId, target.dataset.active); },
      ambiencePreview: function (event, target) { return this._onAmbiencePreview(event, target.dataset.layerId); },
      ambienceLayerAdd: function (event, target) { return this._onAmbienceLayerAdd(event, target.dataset.assetId); },
      ambienceLayerDelete: function (event, target) { return this._onAmbienceLayerDelete(event, target.dataset.layerId); },
      ambienceMixCreate: function (event) { return this._onAmbienceMixCreate(event); },
      ambienceMixRename: function (event) { return this._onAmbienceMixRename(event); },
      ambienceMixDelete: function (event) { return this._onAmbienceMixDelete(event); },
      ambienceMixSave: function (event) { return this._onAmbienceMixSave(event); },
      ambienceLinkAdd: function (event, target) { return this._onAmbienceLinkToggle(event, target.dataset.layerId, true); },
      ambienceLinkRemove: function (event, target) { return this._onAmbienceLinkToggle(event, target.dataset.layerId, false); },
      ambienceLibraryOpen: function (event) { return this._onAmbienceLibraryOpen(event); },
      musicPlayEntry: function (event, target) { return this._onMusicPlayEntry(event, target.dataset.entryId, target.dataset.playlistId); },
      musicEntryAdd: function (event, target) { return this._onMusicEntryAdd(event, target.dataset.assetId); },
      musicEntryRemove: function (event, target) { return this._onMusicEntryRemove(event, target.dataset.entryId); },
      musicEntryQueue: function (event, target) { return this._onMusicEntryQueue(event, target.dataset.entryId); },
      musicEntryMove: function (event, target) { return this._onMusicEntryMove(event, target.dataset.entryId, target.dataset.direction); },
      musicQueueRemove: function (event, target) { return this._onMusicQueueRemove(event, target.dataset.occurrenceId); },
      musicQueueClear: function (event) { return this._onMusicQueueClear(event); },
      musicPlaylistCreate: function (event) { return this._onMusicPlaylistCreate(event); },
      musicPlaylistRename: function (event) { return this._onMusicPlaylistRename(event); },
      musicPlaylistDelete: function (event) { return this._onMusicPlaylistDelete(event); },
      musicImportNative: function (event) { return this._onMusicImportNative(event); },
      uiModeChange: function (event, target) { return this._onUiModeChange(event, target?.dataset?.mode); },
      assetSelect: function (event, target) { return this._onAssetSelect(event, target?.dataset?.assetId); },
      assetSave: function (event) { return this._onAssetSave(event); },
      folderSelect: function (event, target) { return this._onFolderSelect(event, target?.dataset?.folderId ?? null); },
      folderCreate: function (event) { return this._onFolderCreate(event); },
      folderRename: function (event, target) { return this._onFolderRename(event, target?.dataset?.folderId); },
      importUrl: function (event) { return this._onImportUrl(event); },
      importResultsClear: function () { this._importResults = []; if (this.rendered) this.render(); },
      minimize: function () { return this.minimize(); }
    }
  };

  static PARTS = {
    root: { template: CONSOLE_TEMPLATE, root: true }
  };

  constructor(soundstage) {
    super();
    this.soundstage = soundstage;
    this._uiMode = 'live';
    this._selectedAssetId = null;
    this._folderFilter = null;
    this._assetCategoryFilter = '';
    this._importResults = [];
    this._draggingAssetId = null;
    this._activeTab = 'sfx';
    this._editUnlocked = false;
    this._searchQuery = '';
    this._libraryCollapsed = true;
    this._monitorsCollapsed = false;
    this._gridColumns = 4;
    this._tileSize = 'md';
    this._selectedButtonId = null;
    this._buttonSearch = '';
    this._buttonGroupFilter = '';
    this._buttonFavoritesOnly = false;
    this._assetFavoritesOnly = false;
    this._assetTagFilter = '';
    this._draggingButtonId = null;
    this._dropTarget = null;
    this._unsubscribe = null;
    this._mixerChannelStates = new Map();
    this._mixerDragChannel = null;
    this._mixerDragValue = null;
    this._layerGainStates = new Map();
    this._layerDragId = null;
    this._musicSearch = '';
    this._draggingMusicEntryId = null;
    this._musicDropTarget = null;
    this._renderedSessionSignature = null;
    this._renderDeferred = false;
    this._renderLoop = null;
    this._pendingRenderOptions = null;
  }

  /**
   * Switch the root template between Live (Director Console) and Studio Mode.
   * Both modes share the same application instance, catalog and audio managers; switching only
   * re-renders, so playback is never interrupted (R-03).
   */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (parts.root) {
      parts.root.template = this._uiMode === 'studio' ? STUDIO_TEMPLATE : CONSOLE_TEMPLATE;
      parts.root.templates = [...PARTIAL_TEMPLATES];
    }
    return parts;
  }

  /** True while the user is typing a mix name in the Ambience edit bar. */
  _isEditingAmbienceInput() {
    const active = this.element?.ownerDocument?.activeElement;
    return Boolean(active && typeof active.matches === 'function'
      && active.matches('[data-ss-amb-new-mix], [data-ss-amb-mix-name]'));
  }

  /** True while the user is typing in a Music edit/search input. */
  _isEditingMusicInput() {
    const active = this.element?.ownerDocument?.activeElement;
    return Boolean(active && typeof active.matches === 'function'
      && active.matches('[data-ss-music-search], [data-ss-music-new], [data-ss-music-name]'));
  }

  /** True while the user is typing in a Studio folder/asset/URL field. */
  _isEditingStudioInput() {
    const active = this.element?.ownerDocument?.activeElement;
    return Boolean(active && typeof active.matches === 'function'
      && active.matches('[data-ss-folder-new], [data-ss-folder-rename-input], [data-ss-asset-name], [data-ss-asset-tags], [data-ss-import-url]'));
  }

  _isEditingTextInput() {
    return this._isEditingAmbienceInput() || this._isEditingMusicInput() || this._isEditingStudioInput();
  }

  render(options = {}) {
    const editing = this._isEditingTextInput();
    if ((this._mixerDragChannel !== null || this._layerDragId !== null || editing) && !options?.force) {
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
        const stillEditing = this._isEditingTextInput();
        if ((this._mixerDragChannel !== null || this._layerDragId !== null || stillEditing) && !opts?.force) {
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
    if (sessionState?.layerState) this._syncAmbienceDom(sessionState.layerState);

    if (!this.rendered) return;
    if (this._sessionUiSignature(sessionState) !== this._renderedSessionSignature) {
      this.render();
    }
  }

  _sessionUiSignature(sessionState = this._currentSession()) {
    const layerState = sessionState?.layerState ?? {};
    const layerActive = {};
    for (const [key, value] of Object.entries(layerState)) {
      if (['activeMixId', 'transitionMs', 'transitionSeq'].includes(key)) continue;
      if (value && typeof value === 'object') layerActive[key] = Boolean(value.active);
    }
    const transport = sessionState?.transportState && typeof sessionState.transportState === 'object'
      ? sessionState.transportState
      : {};
    return JSON.stringify({
      mode: sessionState?.mode ?? 'soundstage',
      suspended: Boolean(sessionState?.suspended),
      musicOverride: Boolean(sessionState?.musicOverride),
      activeSoundscapeId: sessionState?.activeSoundscapeId ?? null,
      boardId: sessionState?.boardState?.activeBoardId ?? 'default',
      ambience: {
        activeMixId: layerState.activeMixId ?? null,
        transitionMs: Number(layerState.transitionMs) || 0,
        layerActive
      },
      music: {
        playlistId: transport.playlistId ?? null,
        entryId: transport.entryId ?? null,
        occurrenceId: transport.occurrenceId ?? null,
        state: transport.state ?? 'stopped',
        shuffle: Boolean(transport.shuffle),
        repeat: transport.repeat ?? 'none',
        position: Math.floor(Number(transport.position) || 0),
        queue: (transport.explicitQueue ?? []).map((item) => item?.occurrenceId ?? item?.entryId ?? null)
      }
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

  _layerGainState(layerId) {
    let state = this._layerGainStates.get(layerId);
    if (!state) {
      state = { timer: null, lastSent: undefined, lastSentAt: 0, pending: undefined, overlay: undefined };
      this._layerGainStates.set(layerId, state);
    }
    return state;
  }

  _updateLayerGainDom(input, value) {
    const safe = clampMixerValue(value);
    const percent = Math.round(safe * 100);
    input.style.setProperty('--ss-fill', `${percent}%`);
    const output = input.closest('.ss-amb-row')?.querySelector(`[data-amb-gain-value="${input.dataset.layerId}"]`);
    if (output) output.textContent = `${percent}%`;
  }

  _syncAmbienceDom(layerState) {
    if (!this.element || !layerState || typeof layerState !== 'object') return;
    if (!this.element.querySelectorAll) return;
    this.element.querySelectorAll('[data-action="ambienceGain"][data-layer-id]').forEach((input) => {
      const layerId = input.dataset.layerId;
      if (this._layerDragId === layerId) return;
      const entry = layerState[layerId];
      const incoming = clampMixerValue(entry?.gain ?? 1);
      const state = this._layerGainState(layerId);
      if (state.overlay !== undefined && Math.abs(state.overlay - incoming) < 0.0005) {
        state.overlay = undefined;
      }
      const display = state.overlay !== undefined ? state.overlay : incoming;
      input.value = String(display);
      this._updateLayerGainDom(input, display);
    });
  }

  /** Studio Mode is the preparation surface; Live Mode keeps structural editing behind explicit unlock. */
  _canEdit() {
    return Boolean(game.user?.isGM && (this._uiMode === 'studio' || this._editUnlocked));
  }

  _currentBoardId() {
    return this._currentSession()?.boardState?.activeBoardId ?? 'default';
  }

  _activeMusicPlaylistId() {
    return this._currentSession()?.transportState?.playlistId
      ?? this.soundstage.musicManager?.getState?.().playlistId
      ?? null;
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
    const isStudio = this._uiMode === 'studio';
    const isLive = !isStudio;
    const library = this.soundstage.library;

    // Studio folder tree/navigation (same per-world catalog; read-only here).
    const catalogFolders = catalog.folders ?? {};
    if (isStudio && this._folderFilter && !catalogFolders[this._folderFilter]) {
      this._folderFilter = null;
    }
    const folderTree = library?.getFolderTree?.() ?? [];
    const folderAssetCounts = new Map();
    for (const asset of Object.values(catalog.assets ?? {})) {
      if (!asset?.folderId) continue;
      folderAssetCounts.set(asset.folderId, (folderAssetCounts.get(asset.folderId) ?? 0) + 1);
    }
    const folderRows = [];
    const flattenFolders = (nodes, depth) => {
      for (const node of nodes) {
        folderRows.push({
          id: node.id,
          name: node.name ?? node.id,
          parentId: node.parentId ?? null,
          depth,
          selected: isStudio && this._folderFilter === node.id,
          count: folderAssetCounts.get(node.id) ?? 0
        });
        flattenFolders(node.children ?? [], depth + 1);
      }
    };
    flattenFolders(folderTree, 0);
    const folders = folderRows.map((folder) => {
      const descendants = library?.getFolderDescendantIds?.(folder.id) ?? new Set();
      return {
        ...folder,
        parentOptions: [
          { id: '', name: this._localize('SOUNDSTAGE.FolderRoot'), selected: !folder.parentId },
          ...folderRows
            .filter((candidate) => candidate.id !== folder.id && !descendants.has(candidate.id))
            .map((candidate) => ({
              id: candidate.id,
              name: `${'· '.repeat(candidate.depth)}${candidate.name}`,
              selected: candidate.id === folder.parentId
            }))
        ]
      };
    });
    const folderFilterName = this._folderFilter ? (catalogFolders[this._folderFilter]?.name ?? '') : '';

    // Library + soundboard projections (SFX Soundboard: personalization, filters, inspector).
    const boardId = sessionState?.boardState?.activeBoardId ?? "default";
    const allActiveVoices = this.soundstage.sfxManager?.getActiveVoices?.() ?? [];
    const activeVoices = allActiveVoices.filter((voice) => voice.origin !== 'preview');
    const previewVoices = allActiveVoices.filter((voice) => voice.origin === 'preview');
    const activeByButton = new Map();
    for (const voice of activeVoices) {
      if (!voice.buttonId) continue;
      const list = activeByButton.get(voice.buttonId) ?? [];
      list.push(voice.instanceId);
      activeByButton.set(voice.buttonId, list);
    }

    const assetFavorites = new Set(library?.getFavorites?.() ?? []);
    const buttonFavorites = new Set(library?.getButtonFavorites?.() ?? []);
    const libraryTagOptions = (library?.getAllTags?.() ?? []).map((tag) => ({
      id: tag,
      name: tag,
      selected: tag === this._assetTagFilter
    }));
    const libraryQuery = {
      query: this._searchQuery,
      tags: this._assetTagFilter ? [this._assetTagFilter] : undefined,
      favoritesOnly: this._assetFavoritesOnly
    };
    // Global search in Studio spans every channel/folder; folder and channel filters apply when browsing.
    const globalSearch = String(this._searchQuery ?? '').trim();
    if (isStudio && !globalSearch) {
      if (this._folderFilter) libraryQuery.folderId = this._folderFilter;
      if (this._assetCategoryFilter) libraryQuery.categories = [this._assetCategoryFilter];
    }
    const libraryAssets = (library?.getAssets?.(libraryQuery) ?? []).map((asset) => {
      const folder = catalogFolders[asset.folderId] ?? null;
      return {
        id: asset.id,
        name: asset.name,
        category: asset.categories?.[0] ?? "",
        categoryText: (asset.categories ?? []).join(', '),
        categories: asset.categories ?? [],
        folderId: asset.folderId ?? "",
        folderName: folder?.name ?? "",
        origin: asset.origin ?? "",
        ownership: asset.ownership ?? "",
        tags: asset.tags ?? [],
        tagsText: (asset.tags ?? []).join(', '),
        favorite: assetFavorites.has(asset.id),
        selected: asset.id === this._selectedAssetId,
        referenceCount: library?.getAssetReferences?.(asset.id)?.length ?? 0
      };
    });

    const selectedAssetRaw = this._selectedAssetId
      ? (library?.getAsset?.(this._selectedAssetId) ?? null)
      : null;
    if (this._selectedAssetId && !selectedAssetRaw) this._selectedAssetId = null;
    let selectedAsset = null;
    let assetFolderOptions = [
      { id: '', name: this._localize('SOUNDSTAGE.NoFolder'), selected: true },
      ...folderRows.map((folder) => ({
        id: folder.id,
        name: `${'· '.repeat(folder.depth)}${folder.name}`,
        selected: false
      }))
    ];
    if (selectedAssetRaw) {
      const categories = Array.isArray(selectedAssetRaw.categories) ? selectedAssetRaw.categories : [];
      const references = library?.getAssetReferences?.(selectedAssetRaw.id) ?? [];
      const referenceLabels = library?.getAssetReferenceLabels?.(selectedAssetRaw.id) ?? references;
      selectedAsset = {
        id: selectedAssetRaw.id,
        name: selectedAssetRaw.name ?? selectedAssetRaw.id,
        tagsText: (selectedAssetRaw.tags ?? []).join(', '),
        folderId: selectedAssetRaw.folderId ?? '',
        folderName: catalogFolders[selectedAssetRaw.folderId]?.name ?? '',
        origin: selectedAssetRaw.origin ?? '',
        ownership: selectedAssetRaw.ownership ?? '',
        locator: selectedAssetRaw.locator ?? '',
        favorite: assetFavorites.has(selectedAssetRaw.id),
        referenceCount: references.length,
        hasReferences: references.length > 0,
        references: referenceLabels,
        categoryOptions: STUDIO_CATEGORIES.map((category) => ({
          id: category.id,
          name: this._localize(category.label),
          checked: categories.includes(category.id)
        }))
      };
      assetFolderOptions = assetFolderOptions.map((option) => ({
        ...option,
        selected: option.id === (selectedAssetRaw.folderId ?? '')
      }));
    }
    const categoryOptions = [
      { id: '', name: this._localize('SOUNDSTAGE.AllChannels'), selected: !this._assetCategoryFilter },
      ...STUDIO_CATEGORIES.map((category) => ({
        id: category.id,
        name: this._localize(category.label),
        selected: this._assetCategoryFilter === category.id
      }))
    ];
    const importResults = (this._importResults ?? []).map((result) => ({
      itemId: result.itemId ?? '',
      status: result.status ?? 'failed',
      ok: result.status === 'registered',
      failed: result.status !== 'registered',
      message: result.error ?? ''
    }));

    const board = library?.getSoundboard?.(boardId) ?? null;
    const boardOrder = Array.isArray(board?.buttonIds) ? board.buttonIds : [];
    const buttonGroups = (library?.getGroupsForBoard?.(boardId) ?? []).map((group) => ({
      id: group.id,
      name: group.name,
      selected: group.id === this._buttonGroupFilter
    }));
    const buttonGroupOptions = [
      { id: '', name: this._localize('SOUNDSTAGE.AllGroups'), selected: !this._buttonGroupFilter },
      { id: '__none__', name: this._localize('SOUNDSTAGE.NoGroup'), selected: this._buttonGroupFilter === '__none__' },
      ...buttonGroups.map((group) => ({ id: group.id, name: group.name, selected: group.id === this._buttonGroupFilter }))
    ];
    const allButtons = library?.getButtonsForBoard?.(boardId) ?? [];
    const buttonSearch = this._buttonSearch.trim().toLowerCase();
    const filteredButtons = allButtons.filter((button) => {
      if (this._buttonGroupFilter) {
        if (this._buttonGroupFilter === '__none__') {
          if (button.groupId) return false;
        } else if (button.groupId !== this._buttonGroupFilter) {
          return false;
        }
      }
      if (this._buttonFavoritesOnly && !buttonFavorites.has(button.id)) return false;
      if (buttonSearch) {
        const asset = library?.getAsset?.(button.assetId);
        const haystack = [button.label, asset?.name, ...(asset?.tags ?? [])].filter(Boolean).join(' ').toLowerCase();
        if (!haystack.includes(buttonSearch)) return false;
      }
      return true;
    });
    const previewAssetIds = new Set(previewVoices.map((voice) => voice.assetId).filter(Boolean));
    const sfxButtons = filteredButtons.map((button) => {
      const presentation = button.presentation && typeof button.presentation === 'object' ? button.presentation : {};
      const asset = library?.getAsset?.(button.assetId);
      const color = /^#[0-9a-f]{6}$/i.test(presentation.color ?? '') ? presentation.color : '';
      const instances = activeByButton.get(button.id)?.length ?? 0;
      const orderIndex = boardOrder.indexOf(button.id);
      return {
        id: button.id,
        label: button.label,
        assetId: button.assetId,
        assetName: asset?.name ?? '',
        tagsText: (asset?.tags ?? []).join(', '),
        glyph: presentation.icon || glyphFor(button.id),
        icon: presentation.icon ?? '',
        image: presentation.image ?? '',
        color,
        accent: color || 'var(--ss-sfx)',
        favorite: buttonFavorites.has(button.id),
        groupId: button.groupId ?? '',
        groupName: buttonGroups.find((group) => group.id === (button.groupId ?? ''))?.name ?? '',
        playing: instances > 0,
        instances,
        multiple: instances > 1,
        selected: button.id === this._selectedButtonId,
        previewing: Boolean(asset && previewAssetIds.has(asset.id)),
        canMoveUp: orderIndex > 0,
        canMoveDown: orderIndex >= 0 && orderIndex < boardOrder.length - 1
      };
    });

    const selectedRaw = this._selectedButtonId ? (library?.getButton?.(this._selectedButtonId) ?? null) : null;
    if (this._selectedButtonId && !selectedRaw) this._selectedButtonId = null;
    const selectedButtonAsset = selectedRaw ? library?.getAsset?.(selectedRaw.assetId) : null;
    const selectedPresentation = selectedRaw?.presentation && typeof selectedRaw.presentation === 'object'
      ? selectedRaw.presentation
      : {};
    const selectedOrderIndex = selectedRaw ? boardOrder.indexOf(selectedRaw.id) : -1;
    const selectedButton = selectedRaw ? {
      id: selectedRaw.id,
      label: selectedRaw.label,
      assetId: selectedRaw.assetId,
      assetName: selectedButtonAsset?.name ?? '',
      icon: selectedPresentation.icon ?? '',
      image: selectedPresentation.image ?? '',
      color: /^#[0-9a-f]{6}$/i.test(selectedPresentation.color ?? '') ? selectedPresentation.color : '#f5b544',
      groupId: selectedRaw.groupId ?? '',
      tagsText: (selectedButtonAsset?.tags ?? []).join(', '),
      favorite: buttonFavorites.has(selectedRaw.id),
      isPreviewActive: Boolean(selectedButtonAsset && previewAssetIds.has(selectedButtonAsset.id)),
      canMoveUp: selectedOrderIndex > 0,
      canMoveDown: selectedOrderIndex >= 0 && selectedOrderIndex < boardOrder.length - 1
    } : null;
    const showGridEdit = this._canEdit();
    const showInspector = Boolean(this._canEdit() && selectedButton);
    const iconOptions = [
      { id: '', label: this._localize('SOUNDSTAGE.IconDefault'), selected: !selectedButton?.icon },
      ...SFX_GLYPHS.map((icon) => ({
        id: icon,
        label: icon.replace(/^fa-/, ''),
        selected: selectedButton?.icon === icon
      }))
    ];
    const inspectorGroupOptions = [
      { id: '', name: this._localize('SOUNDSTAGE.NoGroup'), selected: !selectedButton?.groupId },
      ...buttonGroups.map((group) => ({
        id: group.id,
        name: group.name,
        selected: selectedButton?.groupId === group.id
      }))
    ];

    // Ambience channel projection: catalog mixes/layers + operational session state + engine states.
    const ambientLayerState = sessionState?.layerState && typeof sessionState.layerState === 'object'
      ? sessionState.layerState
      : {};
    const activeAmbientMixId = ambientLayerState.activeMixId ?? null;
    const ambientMixCatalog = Object.values(catalog.ambientMixes ?? {});
    const ambientMixes = ambientMixCatalog.map((mix) => ({
      id: mix.id,
      name: mix.name ?? mix.id,
      selected: mix.id === activeAmbientMixId
    }));
    const selectedAmbientMix = ambientMixCatalog.find((mix) => mix.id === activeAmbientMixId) ?? null;
    const ambientManager = this.soundstage.ambienceManager;
    const ambientEngineStates = ambientManager?.getLayerStates?.() ?? {};
    const ambientTransitionMs = Math.max(0, Math.min(10000, Number(ambientLayerState.transitionMs ?? 1000) || 0));
    const ambientTransitionSeconds = (ambientTransitionMs / 1000).toFixed(1);
    const ambientTransitionPercent = Math.round(ambientTransitionMs / 100);
    const ambientLayers = Object.values(catalog.ambientLayers ?? {})
      .slice()
      .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')))
      .map((layer) => {
        const link = selectedAmbientMix?.links?.[layer.id] ?? null;
        const entry = ambientLayerState[layer.id];
        const active = entry?.active === true;
        const gainState = this._layerGainState(layer.id);
        const rawGain = gainState.overlay !== undefined
          ? gainState.overlay
          : (entry?.gain ?? link?.gain ?? 1);
        const gain = clampMixerValue(rawGain);
        const engineState = ambientEngineStates[layer.id]?.state;
        const state = engineState && engineState !== 'stopped'
          ? engineState
          : (active ? 'pending' : 'stopped');
        const asset = library?.getAsset?.(layer.assetId);
        const inMix = Boolean(selectedAmbientMix?.links
          && Object.prototype.hasOwnProperty.call(selectedAmbientMix.links, layer.id));
        return {
          id: layer.id,
          name: layer.name ?? layer.id,
          assetName: asset?.name ?? '',
          active,
          gain,
          percent: Math.round(gain * 100),
          state,
          loading: state === 'loading',
          transitioning: state === 'transitioning',
          playing: state === 'playing',
          error: state === 'error',
          errorMessage: ambientEngineStates[layer.id]?.error ?? '',
          previewing: ambientManager?.isPreviewing?.(layer.id) ?? false,
          inMix,
          mixActive: Boolean(link?.active)
        };
      });
    const ambientActiveCount = ambientLayers.filter((layer) => (
      layer.active || layer.loading || layer.transitioning || layer.playing
    )).length;
    const ambientActiveLabel = ambientActiveCount
      ? this._format('SOUNDSTAGE.AmbientActiveCount', { count: ambientActiveCount })
      : '';
    const ambientStatusText = ambientActiveCount
      ? ambientActiveLabel
      : this._localize('SOUNDSTAGE.AmbientIdle');

    // Music channel projection: catalog playlists/entries + session transport + local manager state.
    const transportRaw = sessionState?.transportState && typeof sessionState.transportState === 'object'
      ? sessionState.transportState
      : {};
    const localMusicState = this.soundstage.musicManager?.getState?.() ?? {};
    const musicTransport = { ...localMusicState, ...transportRaw };
    const musicPlaylistId = musicTransport.playlistId ?? null;
    const musicPlaylistCatalog = Object.values(catalog.playlists ?? {});
    const musicPlaylists = musicPlaylistCatalog
      .slice()
      .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')))
      .map((playlist) => ({
        id: playlist.id,
        name: playlist.name ?? playlist.id,
        entryCount: (playlist.entryOrder ?? []).length,
        selected: playlist.id === musicPlaylistId
      }));
    const selectedMusicPlaylist = musicPlaylistId ? (catalog.playlists?.[musicPlaylistId] ?? null) : null;
    let rawMusicEntries = [];
    if (selectedMusicPlaylist) {
      rawMusicEntries = library?.getPlaylistEntries?.(musicPlaylistId)
        ?? (selectedMusicPlaylist.entryOrder ?? [])
          .map((entryId) => catalog.playlistEntries?.[entryId])
          .filter(Boolean);
    }
    const musicSearchTerm = this._musicSearch.trim().toLowerCase();
    const musicEntryRows = rawMusicEntries.map((entry, index) => {
      const asset = library?.getAsset?.(entry.assetId);
      const label = entry.label ?? asset?.name ?? entry.id;
      const assetName = asset?.name ?? '';
      const duration = entry.assetId === musicTransport.assetId && musicTransport.duration > 0
        ? musicTransport.duration : asset?.duration;
      const haystack = `${label} ${assetName}`.toLowerCase();
      return {
        id: entry.id,
        playlistId: musicPlaylistId,
        assetId: entry.assetId,
        label,
        assetName,
        durationText: Number.isFinite(duration) && duration > 0 ? formatTime(duration) : '--:--',
        current: entry.id === (musicTransport.entryId ?? null),
        index,
        canMoveUp: index > 0,
        canMoveDown: index >= 0 && index < rawMusicEntries.length - 1,
        hidden: Boolean(musicSearchTerm && !haystack.includes(musicSearchTerm))
      };
    });
    const visibleMusicEntries = musicEntryRows.filter((entry) => !entry.hidden);
    const currentMusicEntry = musicEntryRows.find((entry) => entry.current) ?? null;
    const musicQueue = (Array.isArray(musicTransport.explicitQueue) ? musicTransport.explicitQueue : [])
      .map((item, index) => {
        const entry = rawMusicEntries.find((candidate) => candidate.id === item.entryId)
          ?? catalog.playlistEntries?.[item.entryId]
          ?? null;
        const asset = library?.getAsset?.(item.assetId ?? entry?.assetId);
        return {
          occurrenceId: item.occurrenceId ?? `${item.entryId}_${index}`,
          entryId: item.entryId,
          label: entry?.label ?? asset?.name ?? item.entryId,
          assetName: asset?.name ?? ''
        };
      });
    const musicDuration = Math.max(0, Number(musicTransport.duration) || 0);
    const rawPosition = Math.max(0, Number(musicTransport.position) || 0);
    const musicPosition = musicDuration > 0 ? Math.min(rawPosition, musicDuration) : rawPosition;
    const musicProgress = musicDuration > 0 ? Math.round((musicPosition / musicDuration) * 100) : 0;
    const musicState = ['playing', 'paused'].includes(musicTransport.state) ? musicTransport.state : 'stopped';
    const musicRepeat = ['none', 'one', 'all'].includes(musicTransport.repeat) ? musicTransport.repeat : 'none';
    const musicRepeatLabel = this._localize(
      musicRepeat === 'one' ? 'SOUNDSTAGE.RepeatOne'
        : musicRepeat === 'all' ? 'SOUNDSTAGE.RepeatAll'
          : 'SOUNDSTAGE.RepeatNone'
    );
    let musicNativePlaylists = [];
    try {
      const collection = game.playlists;
      const natives = collection?.contents ?? (collection ? Array.from(collection) : []);
      musicNativePlaylists = (natives ?? []).map((playlist) => ({ id: playlist.id, name: playlist.name }));
    } catch (error) {
      musicNativePlaylists = [];
    }
    const currentMusicLabel = currentMusicEntry?.label
      ?? (musicTransport.assetId ? (library?.getAsset?.(musicTransport.assetId)?.name ?? '') : '');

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
        hint: this._localize('SOUNDSTAGE.AmbienceMonitorEmpty'),
        items: ambientLayers
          .filter((layer) => layer.active || layer.loading || layer.playing || layer.transitioning)
          .map((layer) => ({ id: layer.id, layerId: layer.id, label: layer.name, state: layer.state }))
      });
    }
    if (this._activeTab !== 'music') {
      monitors.push({
        id: 'music',
        label: tabLabels.music,
        icon: 'fa-solid fa-music',
        hint: this._localize('SOUNDSTAGE.MusicIdle'),
        isMusic: true,
        musicTrackLabel: currentMusicLabel,
        musicPlaylistName: selectedMusicPlaylist?.name ?? '',
        musicState,
        musicPlaying: musicState === 'playing',
        musicPaused: musicState === 'paused',
        musicTimeText: `${formatTime(musicPosition)} / ${musicDuration > 0 ? formatTime(musicDuration) : '--:--'}`,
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
      activeAmbientMixId,
      ambientMixes,
      selectedAmbientMix,
      ambientLayers,
      ambientTransitionSeconds,
      ambientTransitionPercent,
      ambientTransitionValue: ambientTransitionSeconds,
      ambientActiveLabel,
      ambientStatusText,
      gmMixer,
      mixerChannels,
      masterMuted: mixerChannels.find((channel) => channel.id === 'master')?.muted ?? false,
      boardId,
      libraryAssets,
      libraryTagOptions,
      libraryTagsEmpty: libraryTagOptions.length === 0,
      assetFavoritesOnly: this._assetFavoritesOnly,
      assetTagFilter: this._assetTagFilter,
      sfxButtons,
      hasAnyButtons: allButtons.length > 0,
      buttonSearch: this._buttonSearch,
      buttonGroups,
      buttonGroupOptions,
      buttonGroupFilter: this._buttonGroupFilter,
      buttonFavoritesOnly: this._buttonFavoritesOnly,
      selectedButton,
      showInspector,
      iconOptions,
      inspectorGroupOptions,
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
      musicPlaylistId,
      musicPlaylists,
      selectedMusicPlaylist,
      musicEntries: visibleMusicEntries,
      musicHasPlaylists: musicPlaylists.length > 0,
      musicHasEntries: rawMusicEntries.length > 0,
      musicQueue,
      musicSearch: this._musicSearch,
      musicState,
      musicPlaying: musicState === 'playing',
      musicPaused: musicState === 'paused',
      musicStopped: musicState === 'stopped',
      musicShuffle: Boolean(musicTransport.shuffle),
      musicRepeat,
      musicRepeatLabel,
      musicPosition,
      musicDuration,
      musicProgress,
      musicTimeText: formatTime(musicPosition),
      musicDurationText: musicDuration > 0 ? formatTime(musicDuration) : '--:--',
      musicCurrentLabel: currentMusicLabel,
      musicPlaylistName: selectedMusicPlaylist?.name ?? '',
      musicNativePlaylists,
      showMusicAdd: Boolean(showGridEdit && this._activeTab === 'music' && musicPlaylistId && selectedMusicPlaylist),
      showGridEdit,
      editUnlocked: this._editUnlocked,
      userIsGM: Boolean(game.user?.isGM),
      uiMode: this._uiMode,
      isStudio,
      isLive,
      folders,
      folderFilter: this._folderFilter ?? '',
      folderFilterName,
      categoryOptions,
      categoryFilter: this._assetCategoryFilter ?? '',
      selectedAsset,
      assetFolderOptions,
      importResults,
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

    this.element.querySelectorAll('[data-action="ambienceMixChange"]').forEach((select) => {
      select.addEventListener('change', () => {
        this._onAmbienceMixChange(select.value);
      });
    });

    this.element.querySelectorAll('[data-action="musicPlaylistChange"]').forEach((select) => {
      select.addEventListener('change', () => {
        this._onMusicPlaylistChange(select.value);
      });
    });

    this.element.querySelectorAll('[data-ss-music-search]').forEach((input) => {
      input.addEventListener('change', () => {
        this._musicSearch = input.value ?? '';
        if (this.rendered) this.render();
      });
    });

    this.element.querySelectorAll('[data-ss-music-search], [data-ss-music-new], [data-ss-music-name]').forEach((input) => {
      input.addEventListener('focusout', () => {
        setTimeout(() => {
          if (this._renderDeferred && !this._isEditingTextInput() && this.rendered) {
            this._renderDeferred = false;
            this.render();
          }
        }, 0);
      });
    });

    this.element.querySelectorAll('[data-action="ambienceGain"]').forEach((input) => {
      const layerId = input.dataset.layerId;
      input.addEventListener('input', () => this._onAmbienceGainInput(input, layerId));
      input.addEventListener('change', () => this._onAmbienceGainCommit(input, layerId));
    });

    this.element.querySelectorAll('[data-ss-amb-new-mix], [data-ss-amb-mix-name]').forEach((input) => {
      input.addEventListener('focusout', () => {
        setTimeout(() => {
          if (this._renderDeferred && !this._isEditingAmbienceInput() && this.rendered) {
            this._renderDeferred = false;
            this.render();
          }
        }, 0);
      });
    });

    this.element.querySelectorAll('[data-ss-amb-transition]').forEach((input) => {
      input.addEventListener('input', () => {
        const seconds = clampMixerValue(Number(input.value) / 10);
        const output = input.closest('.ss-amb-transition-field')?.querySelector('[data-ss-amb-transition-value]');
        if (output) output.textContent = `${(seconds * 10).toFixed(1)}s`;
        input.style.setProperty('--ss-fill', `${Math.round(seconds * 100)}%`);
      });
      input.addEventListener('change', () => this._onAmbienceTransitionChange(input.value));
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

    this.element.querySelectorAll('[data-ss-import-folder]').forEach((input) => {
      input.addEventListener('change', (event) => {
        this._onImportFolder(event, input);
      });
    });

    this.element.querySelectorAll('[data-ss-category-filter]').forEach((select) => {
      select.addEventListener('change', () => {
        this._assetCategoryFilter = select.value ?? '';
        if (this.rendered) this.render();
      });
    });

    this.element.querySelectorAll('[data-ss-folder-parent]').forEach((select) => {
      select.addEventListener('change', () => this._onFolderParentChange(select));
    });

    this.element.querySelectorAll('[data-ss-folder-new], [data-ss-folder-rename-input], [data-ss-asset-name], [data-ss-asset-tags], [data-ss-import-url]').forEach((input) => {
      input.addEventListener('focusout', () => {
        setTimeout(() => {
          if (this._renderDeferred && !this._isEditingTextInput() && this.rendered) {
            this._renderDeferred = false;
            this.render();
          }
        }, 0);
      });
    });

    this.element.querySelectorAll('[data-ss-inspector-image-upload]').forEach((input) => {
      input.addEventListener('change', (event) => {
        this._onSfxImageUpload(event, input);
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

    this.element.querySelectorAll('[data-ss-button-search]').forEach((input) => {
      input.addEventListener('change', () => {
        this._buttonSearch = input.value ?? '';
        if (this.rendered) this.render();
      });
    });

    this.element.querySelectorAll('[data-ss-tag-filter]').forEach((select) => {
      select.addEventListener('change', () => {
        this._assetTagFilter = select.value ?? '';
        if (this.rendered) this.render();
      });
    });

    this.element.querySelectorAll('[data-ss-group-filter]').forEach((select) => {
      select.addEventListener('change', () => {
        this._buttonGroupFilter = select.value ?? '';
        if (this.rendered) this.render();
      });
    });

    this._bindDragAndDrop();
    this._bindMusicDragAndDrop();
    this._bindStudioInteractions();
  }

  _bindMusicDragAndDrop() {
    if (!this.element || !this._canEdit()) return;
    const items = this.element.querySelectorAll('.ss-music-entry[draggable="true"]');
    items.forEach((item) => {
      const entryId = item.dataset.entryId;
      item.addEventListener('dragstart', (event) => {
        if (!this._canEdit()) {
          event.preventDefault();
          return;
        }
        this._draggingMusicEntryId = entryId;
        item.classList.add('dragging');
        event.dataTransfer?.setData('text/plain', entryId);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
      });
      item.addEventListener('dragend', () => {
        this._draggingMusicEntryId = null;
        this._musicDropTarget = null;
        item.classList.remove('dragging');
        this._clearMusicDropMarkers();
      });
      item.addEventListener('dragover', (event) => {
        if (!this._draggingMusicEntryId || this._draggingMusicEntryId === entryId) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        const rect = item.getBoundingClientRect();
        const after = event.clientY > rect.top + rect.height / 2;
        this._musicDropTarget = { entryId, after };
        this._clearMusicDropMarkers();
        item.classList.add(after ? 'drop-after' : 'drop-before');
      });
      item.addEventListener('dragleave', () => {
        if (this._musicDropTarget?.entryId === entryId) this._musicDropTarget = null;
        item.classList.remove('drop-before', 'drop-after');
      });
      item.addEventListener('drop', async (event) => {
        event.preventDefault();
        const dragged = this._draggingMusicEntryId;
        const targetId = entryId;
        const after = this._musicDropTarget?.after ?? false;
        this._draggingMusicEntryId = null;
        this._musicDropTarget = null;
        this._clearMusicDropMarkers();
        if (!dragged || dragged === targetId) return;
        await this._reorderDroppedMusicEntry(dragged, targetId, after);
      });
    });
  }

  _clearMusicDropMarkers() {
    this.element?.querySelectorAll('.ss-music-entry.drop-before, .ss-music-entry.drop-after')
      .forEach((el) => el.classList.remove('drop-before', 'drop-after'));
  }

  async _reorderDroppedMusicEntry(draggedId, targetId, after) {
    if (!this._canEdit()) return;
    const playlistId = this._activeMusicPlaylistId();
    if (!playlistId) return;
    const entries = this.soundstage.library?.getPlaylistEntries?.(playlistId) ?? [];
    const order = entries.map((entry) => entry.id);
    const from = order.indexOf(draggedId);
    if (from < 0) return;
    order.splice(from, 1);
    let targetIndex = order.indexOf(targetId);
    if (targetIndex < 0) return;
    if (after) targetIndex += 1;
    order.splice(targetIndex, 0, draggedId);
    const result = await this.soundstage.importManager.reorderPlaylistEntries(playlistId, order);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    if (this.rendered) this.render();
  }

  _bindDragAndDrop() {
    if (!this.element || !this._canEdit()) return;
    const items = this.element.querySelectorAll('.ss-sfx-item[draggable="true"]');
    items.forEach((item) => {
      const buttonId = item.dataset.buttonId;
      item.addEventListener('dragstart', (event) => {
        if (!this._canEdit()) {
          event.preventDefault();
          return;
        }
        this._draggingButtonId = buttonId;
        item.classList.add('dragging');
        event.dataTransfer?.setData('text/plain', buttonId);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
      });
      item.addEventListener('dragend', () => {
        this._draggingButtonId = null;
        this._dropTarget = null;
        item.classList.remove('dragging');
        this._clearDropMarkers();
      });
      item.addEventListener('dragover', (event) => {
        if (!this._draggingButtonId || this._draggingButtonId === buttonId) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        const rect = item.getBoundingClientRect();
        const after = event.clientX > rect.left + rect.width / 2;
        this._dropTarget = { buttonId, after };
        this._clearDropMarkers();
        item.classList.add(after ? 'drop-after' : 'drop-before');
      });
      item.addEventListener('dragleave', () => {
        if (this._dropTarget?.buttonId === buttonId) this._dropTarget = null;
        item.classList.remove('drop-before', 'drop-after');
      });
      item.addEventListener('drop', async (event) => {
        event.preventDefault();
        const dragged = this._draggingButtonId;
        const targetId = buttonId;
        const after = this._dropTarget?.after ?? false;
        this._draggingButtonId = null;
        this._dropTarget = null;
        this._clearDropMarkers();
        if (!dragged || dragged === targetId) return;
        await this._reorderDroppedButton(dragged, targetId, after);
      });
    });
  }

  _clearDropMarkers() {
    this.element?.querySelectorAll('.ss-sfx-item.drop-before, .ss-sfx-item.drop-after')
      .forEach((el) => el.classList.remove('drop-before', 'drop-after'));
  }

  async _reorderDroppedButton(draggedId, targetId, after) {
    if (!this._canEdit()) return;
    const boardId = this._currentBoardId();
    const board = this.soundstage.library?.getSoundboard?.(boardId);
    const order = [...(board?.buttonIds ?? [])];
    const from = order.indexOf(draggedId);
    if (from < 0) return;
    order.splice(from, 1);
    let targetIndex = order.indexOf(targetId);
    if (targetIndex < 0) return;
    if (after) targetIndex += 1;
    order.splice(targetIndex, 0, draggedId);
    const result = await this.soundstage.importManager.reorderButtons(boardId, order);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    if (this.rendered) this.render();
  }

  /**
   * Studio Mode drag & drop: library assets can be dragged onto folder nodes to be organized, and
   * files/folders dropped on the library or on a folder node are imported into that target (R-05/R-06).
   */
  _bindStudioInteractions() {
    if (!this.element || this._uiMode !== 'studio') return;

    this.element.querySelectorAll('.ss-studio-asset[draggable="true"]').forEach((row) => {
      const assetId = row.dataset.assetId;
      row.addEventListener('dragstart', (event) => {
        if (!this._canEdit() || !assetId) {
          event.preventDefault();
          return;
        }
        this._draggingAssetId = assetId;
        row.classList.add('dragging');
        event.dataTransfer?.setData(ASSET_DRAG_MIME, assetId);
        event.dataTransfer?.setData('text/plain', assetId);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
      });
      row.addEventListener('dragend', () => {
        this._draggingAssetId = null;
        row.classList.remove('dragging');
        this.element?.querySelectorAll?.('.ss-drop-active').forEach((el) => el.classList.remove('ss-drop-active'));
      });
    });

    this.element.querySelectorAll('[data-ss-folder-drop]').forEach((zone) => {
      this._bindStudioDropZone(zone, zone.dataset?.folderId || null);
    });
    const libraryZone = this.element.querySelector('[data-ss-library-drop]');
    if (libraryZone) this._bindStudioDropZone(libraryZone, this._folderFilter || null);
  }

  _bindStudioDropZone(zone, folderId) {
    if (!zone?.addEventListener) return;
    const eventTypes = (event) => Array.from(event.dataTransfer?.types ?? []);
    zone.addEventListener('dragover', (event) => {
      const types = eventTypes(event);
      if (!types.includes('Files') && !types.includes(ASSET_DRAG_MIME)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = types.includes(ASSET_DRAG_MIME) ? 'move' : 'copy';
      zone.classList?.add('ss-drop-active');
    });
    zone.addEventListener('dragleave', () => zone.classList?.remove('ss-drop-active'));
    zone.addEventListener('drop', async (event) => {
      const types = eventTypes(event);
      const draggedAssetId = event.dataTransfer?.getData?.(ASSET_DRAG_MIME)
        || (types.includes(ASSET_DRAG_MIME) ? this._draggingAssetId : null);
      if (draggedAssetId) {
        event.preventDefault();
        event.stopPropagation?.();
        this._draggingAssetId = null;
        zone.classList?.remove('ss-drop-active');
        await this._moveAssetToFolder(draggedAssetId, folderId);
        return;
      }
      if (!types.includes('Files')) return;
      event.preventDefault();
      event.stopPropagation?.();
      zone.classList?.remove('ss-drop-active');
      const files = await this._collectDroppedFiles(event.dataTransfer);
      if (files.length) await this._importDroppedFiles(files, folderId);
    });
  }

  /** Recursively collect dropped files, preserving relative folder paths when entries are available. */
  async _collectDroppedFiles(dataTransfer) {
    const items = Array.from(dataTransfer?.items ?? []);
    const entries = items
      .map((item) => (typeof item?.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
      .filter(Boolean);
    if (!entries.length) return Array.from(dataTransfer?.files ?? []);

    const files = [];
    const walk = async (entry, prefix) => {
      if (entry.isFile) {
        const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
        try {
          Object.defineProperty(file, 'relativePath', { value: `${prefix}${file.name}`, configurable: true });
        } catch (error) {
          // Some File implementations are not extensible; importFiles falls back to file.name.
        }
        files.push(file);
        return;
      }
      if (!entry.isDirectory) return;
      const reader = entry.createReader();
      const readBatch = () => new Promise((resolve, reject) => reader.readEntries(resolve, reject));
      const childPrefix = `${prefix}${entry.name}/`;
      let batch = await readBatch();
      while (batch.length) {
        for (const child of batch) await walk(child, childPrefix);
        batch = await readBatch();
      }
    };
    for (const entry of entries) {
      await walk(entry, '');
    }
    return files;
  }

  async _importDroppedFiles(files, folderId = null) {
    if (!game.user?.isGM || !files?.length) return;
    try {
      const results = await this.soundstage.importManager.importFiles(files, folderId);
      this._recordImportResults(results);
      this._notifyImportResults(results);
    } catch (error) {
      this._recordImportResults([{ itemId: 'drop', status: 'failed', error: error.message }]);
      this._notify('error', 'SOUNDSTAGE.ImportFailed', error.message);
    } finally {
      if (this.rendered) this.render();
    }
  }

  async _moveAssetToFolder(assetId, folderId = null) {
    if (!this._canEdit() || !assetId) return { success: false, error: 'Permission denied' };
    const result = await this.soundstage.importManager.moveAsset(assetId, folderId ?? null);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.AssetMoved');
    if (this.rendered) this.render();
    return result;
  }

  _recordImportResults(results) {
    const list = (Array.isArray(results) ? results : [results])
      .filter(Boolean)
      .map((result) => ({
        itemId: result.itemId ?? '',
        status: result.status ?? 'failed',
        error: result.error ?? ''
      }));
    if (!list.length) return;
    this._importResults = [...(this._importResults ?? []), ...list].slice(-100);
  }

  _notifyImportResults(results) {
    const list = Array.isArray(results) ? results.filter(Boolean) : [results].filter(Boolean);
    if (!list.length) return;
    const failed = list.filter((result) => result.status !== 'registered');
    const done = list.length - failed.length;
    if (done > 0) this._notify('info', 'SOUNDSTAGE.ImportDone', `${done}/${list.length}`);
    if (failed.length) {
      this._notify('warn', 'SOUNDSTAGE.ImportFailed', failed.map((item) => `${item.itemId} (${item.error})`).join(', '));
    }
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
    const folderId = this._uiMode === 'studio' ? (this._folderFilter || null) : null;
    try {
      const results = await this.soundstage.importManager.importFiles(files, folderId);
      this._recordImportResults(results);
      this._notifyImportResults(results);
    } catch (error) {
      this._notify("error", "SOUNDSTAGE.ImportFailed", error.message);
    } finally {
      if (input) input.value = "";
      if (this.rendered) this.render();
    }
  }

  async _onImportFolder(event, input) {
    const files = Array.from(input?.files ?? []);
    if (!files.length) return;
    const folderId = this._folderFilter || null;
    try {
      const results = await this.soundstage.importManager.importFiles(files, folderId);
      this._recordImportResults(results);
      this._notifyImportResults(results);
    } catch (error) {
      this._notify("error", "SOUNDSTAGE.ImportFailed", error.message);
    } finally {
      if (input) input.value = "";
      if (this.rendered) this.render();
    }
  }

  /** Import an authorized direct audio URL into the library (R-06; no bypass of source permissions). */
  async _onImportUrl() {
    if (!game.user?.isGM || !this.element) return null;
    const input = this.element.querySelector('[data-ss-import-url]');
    const url = String(input?.value ?? '').trim();
    if (!url) return null;
    try {
      const result = await this.soundstage.importManager.importUrl(url, {
        folderId: this._folderFilter || null,
        categories: this._assetCategoryFilter ? [this._assetCategoryFilter] : undefined
      });
      this._recordImportResults([result]);
      this._notifyImportResults([result]);
      if (result?.status === 'registered' && input) input.value = '';
      return result;
    } catch (error) {
      this._notify("error", "SOUNDSTAGE.ImportFailed", error.message);
      return { itemId: url, status: "failed", error: error.message };
    } finally {
      if (this.rendered) this.render();
    }
  }

  async _onUiModeChange(event, mode) {
    if (!['live', 'studio'].includes(mode) || mode === this._uiMode) return;
    this._uiMode = mode;
    this._selectedAssetId = null;
    if (mode === 'studio') {
      this._folderFilter = null;
      this._assetCategoryFilter = '';
    } else {
      this._importResults = [];
    }
    if (this.rendered) this.render();
  }

  async _onAssetSelect(event, assetId) {
    if (!this._canEdit() || !assetId) return;
    this._selectedAssetId = this._selectedAssetId === assetId ? null : assetId;
    if (this.rendered) this.render();
  }

  async _onAssetSave() {
    if (!this._canEdit() || !this._selectedAssetId || !this.element) {
      return { success: false, error: 'Permission denied' };
    }
    const assetId = this._selectedAssetId;
    const read = (selector) => this.element.querySelector(selector)?.value ?? '';
    const name = read('[data-ss-asset-name]');
    const tags = read('[data-ss-asset-tags]').split(',').map((tag) => tag.trim()).filter(Boolean);
    const folderId = read('[data-ss-asset-folder]') || null;
    const categoryInputs = this.element.querySelectorAll('[data-ss-asset-category]');
    const categories = [];
    categoryInputs.forEach?.((input) => {
      if (input.checked) categories.push(input.value);
    });
    const patch = { name, tags, folderId };
    if (categoryInputs.length) patch.categories = categories;
    const result = await this.soundstage.importManager.updateAsset(assetId, patch);
    if (!result?.success) {
      this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    } else {
      this._notify('info', 'SOUNDSTAGE.AssetSaved');
    }
    if (this.rendered) this.render();
    return result;
  }

  async _onFolderSelect(event, folderId) {
    if (!this._canEdit()) return;
    this._folderFilter = folderId || null;
    if (this.rendered) this.render();
  }

  async _onFolderCreate() {
    if (!this._canEdit() || !this.element) return { success: false, error: 'Permission denied' };
    const name = this.element.querySelector('[data-ss-folder-new]')?.value ?? '';
    const result = await this.soundstage.importManager.createFolder(name, this._folderFilter || null);
    if (!result?.success) {
      this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    } else {
      this._notify('info', 'SOUNDSTAGE.FolderCreated', result.folder?.name ?? name);
      this._folderFilter = result.folderId ?? this._folderFilter;
    }
    if (this.rendered) this.render();
    return result;
  }

  async _onFolderRename(event, folderId) {
    if (!this._canEdit() || !folderId || !this.element) return { success: false, error: 'Permission denied' };
    const input = this.element.querySelector(`[data-ss-folder-rename-input][data-folder-id="${folderId}"]`);
    const result = await this.soundstage.importManager.renameFolder(folderId, input?.value ?? '');
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.FolderRenamed', result.folder?.name ?? '');
    if (this.rendered) this.render();
    return result;
  }

  async _onFolderParentChange(select) {
    const folderId = select?.dataset?.folderId;
    if (!this._canEdit() || !folderId) return { success: false, error: 'Permission denied' };
    const result = await this.soundstage.importManager.moveFolder(folderId, select.value || null);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.FolderMoved');
    if (this.rendered) this.render();
    return result;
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
    const sfx = this.soundstage.sfxManager;
    if (typeof sfx?.stopButton === 'function') {
      const result = await sfx.stopButton(buttonId);
      if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SfxFailed', result?.error ?? '');
    } else {
      const voices = (sfx?.getActiveVoices?.() ?? []).filter((v) => v.buttonId === buttonId);
      for (const voice of voices) {
        await sfx.stopInstance(voice.instanceId);
      }
    }
    if (this.rendered) this.render();
  }

  async _onSfxSelect(event, buttonId) {
    if (!this._canEdit() || !buttonId) return;
    this._selectedButtonId = this._selectedButtonId === buttonId ? null : buttonId;
    if (this.rendered) this.render();
  }

  async _onSfxFavorite(event, buttonId) {
    if (!buttonId || !this.soundstage.library?.toggleButtonFavorite) return;
    try {
      await this.soundstage.library.toggleButtonFavorite(buttonId);
    } catch (error) {
      this._notify('warn', 'SOUNDSTAGE.SaveFailed', error.message);
    }
    if (this.rendered) this.render();
  }

  async _onSfxPreview(event, target) {
    if (!game.user?.isGM) return;
    const buttonId = target?.dataset?.buttonId ?? null;
    const assetId = target?.dataset?.assetId ?? null;
    try {
      const result = buttonId
        ? await this.soundstage.sfxManager.previewButton(buttonId)
        : await this.soundstage.sfxManager.previewAsset(assetId);
      if (!result?.success) this._notify('warn', 'SOUNDSTAGE.PreviewFailed', result?.error ?? '');
    } catch (error) {
      this._notify('error', 'SOUNDSTAGE.PreviewFailed', error.message);
    }
    if (this.rendered) this.render();
  }

  async _onSfxSave() {
    if (!this._canEdit()) return { success: false, error: 'Permission denied' };
    const buttonId = this._selectedButtonId;
    if (!buttonId || !this.element) return { success: false, error: 'No button selected' };
    const selected = this.soundstage.library?.getButton?.(buttonId);
    if (!selected) return { success: false, error: 'Button not found' };
    const read = (selector) => this.element.querySelector(selector)?.value ?? '';
    const label = read('[data-ss-inspector-label]');
    const icon = read('[data-ss-inspector-icon]');
    const image = read('[data-ss-inspector-image]');
    const color = read('[data-ss-inspector-color]');
    const groupId = read('[data-ss-inspector-group]') || null;
    const tags = read('[data-ss-inspector-tags]').split(',').map((tag) => tag.trim()).filter(Boolean);

    const result = await this.soundstage.importManager.updateButton(buttonId, {
      label,
      groupId,
      presentation: { icon: icon || null, image: image || null, color: color || null }
    });
    if (!result?.success) {
      this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
      return result ?? { success: false };
    }
    if (selected.assetId && this.soundstage.importManager.updateAsset) {
      const assetResult = await this.soundstage.importManager.updateAsset(selected.assetId, { tags });
      if (!assetResult?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', assetResult?.error ?? '');
    }
    this._notify('info', 'SOUNDSTAGE.ButtonSaved');
    if (this.rendered) this.render();
    return result;
  }

  async _onSfxDelete(event, buttonId) {
    if (!this._canEdit() || !buttonId) return;
    const result = await this.soundstage.importManager.removeButton(buttonId);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.DeleteFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.ButtonDeleted');
    if (buttonId === this._selectedButtonId) this._selectedButtonId = null;
    if (this.rendered) this.render();
  }

  async _onSfxMove(event, buttonId, direction) {
    if (!this._canEdit() || !buttonId || !['up', 'down'].includes(direction)) return;
    const result = await this.soundstage.importManager.moveButton(buttonId, direction, this._currentBoardId());
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    if (this.rendered) this.render();
  }

  async _onSfxFavoriteFilter() {
    this._buttonFavoritesOnly = !this._buttonFavoritesOnly;
    if (this.rendered) this.render();
  }

  async _onGroupCreate() {
    if (!this._canEdit() || !this.element) return;
    const input = this.element.querySelector('[data-ss-group-name]');
    const name = input?.value ?? '';
    const result = await this.soundstage.importManager.createGroup(this._currentBoardId(), name);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.GroupCreated', result.group?.name ?? name);
    if (this.rendered) this.render();
  }

  async _onGroupRename(event, groupId) {
    if (!this._canEdit() || !groupId || !this.element) return { success: false, error: 'Permission denied' };
    const input = this.element.querySelector(`[data-ss-group-rename-input][data-group-id="${groupId}"]`);
    const name = input?.value ?? '';
    const result = await this.soundstage.importManager.renameGroup(this._currentBoardId(), groupId, name);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.GroupRenamed', result.group?.name ?? name);
    if (this.rendered) this.render();
    return result;
  }

  async _onGroupDelete(event, groupId) {
    if (!this._canEdit() || !groupId) return { success: false, error: 'Permission denied' };
    const result = await this.soundstage.importManager.deleteGroup(this._currentBoardId(), groupId);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.DeleteFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.GroupDeleted');
    if (this._buttonGroupFilter === groupId) this._buttonGroupFilter = '';
    if (this.rendered) this.render();
    return result;
  }

  async _onSfxImageUpload(event, input) {
    if (!this._canEdit() || !this._selectedButtonId) return { success: false, error: 'Permission denied' };
    const file = Array.from(input?.files ?? [])[0];
    if (!file) return { success: false, error: 'No file' };
    try {
      const result = await this.soundstage.importManager.uploadButtonImage(this._selectedButtonId, file);
      if (!result?.success) this._notify('warn', 'SOUNDSTAGE.ImageUploadFailed', result?.error ?? '');
      else this._notify('info', 'SOUNDSTAGE.ImageUploaded');
      if (this.rendered) this.render();
      return result;
    } catch (error) {
      this._notify('error', 'SOUNDSTAGE.ImageUploadFailed', error.message);
      return { success: false, error: error.message };
    } finally {
      if (input) input.value = '';
    }
  }

  async _onAssetFavorite(event, assetId) {
    if (!assetId || !this.soundstage.library?.toggleFavorite) return;
    try {
      await this.soundstage.library.toggleFavorite(assetId);
    } catch (error) {
      this._notify('warn', 'SOUNDSTAGE.SaveFailed', error.message);
    }
    if (this.rendered) this.render();
  }

  async _onAssetFavoritesFilter() {
    this._assetFavoritesOnly = !this._assetFavoritesOnly;
    if (this.rendered) this.render();
  }

  async _onAssetDelete(event, assetId) {
    if (!this._canEdit() || !assetId) return;
    const result = await this.soundstage.importManager.removeAsset(assetId);
    if (!result?.success) {
      const details = result?.references?.length
        ? `${result.error}: ${this.soundstage.library?.getAssetReferenceLabels?.(assetId)?.join(', ') ?? result.references.join(', ')}`
        : result?.error ?? '';
      this._notify('warn', 'SOUNDSTAGE.DeleteFailed', details);
    } else {
      this._notify('info', 'SOUNDSTAGE.AssetRemoved');
      if (this._selectedAssetId === assetId) this._selectedAssetId = null;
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

  async _onAmbienceMixChange(mixId) {
    if (!mixId) return;
    const result = await this._submit({ type: 'applyMix', mixId });
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.AmbienceApplyFailed', result?.error ?? '');
  }

  async _onAmbienceTransitionChange(value) {
    const seconds = Math.max(0, Math.min(10, Number(value) || 0));
    const transitionMs = Math.round(seconds * 1000);
    const result = await this._submit({ type: 'setAmbienceTransition', transitionMs });
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
  }

  async _onAmbienceToggle(event, layerId, activeAttr) {
    if (!layerId) return;
    const active = activeAttr === 'true' || activeAttr === '1';
    const result = await this._submit({ type: 'setLayerActive', layerId, active });
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.AmbienceToggleFailed', result?.error ?? '');
  }

  async _onAmbiencePreview(event, layerId) {
    if (!game.user?.isGM || !layerId) return;
    try {
      const result = await this.soundstage.ambienceManager.previewLayer(layerId);
      if (!result?.success) this._notify('warn', 'SOUNDSTAGE.PreviewFailed', result?.error ?? '');
    } catch (error) {
      this._notify('error', 'SOUNDSTAGE.PreviewFailed', error.message);
    }
  }

  async _onAmbienceGainInput(input, layerId) {
    const value = clampMixerValue(input.value);
    if (input.ownerDocument?.activeElement !== input && typeof input.focus === 'function') {
      try {
        input.focus({ preventScroll: true });
      } catch (error) {
        input.focus();
      }
    }
    this._updateLayerGainDom(input, value);
    this._layerDragId = layerId;
    this._queueLayerGain(layerId, value);
  }

  _queueLayerGain(layerId, value) {
    const state = this._layerGainState(layerId);
    state.pending = value;
    if (state.timer !== null) return;
    const sinceLast = Date.now() - state.lastSentAt;
    const delay = state.lastSent === undefined || sinceLast >= MIXER_THROTTLE_MS
      ? 0
      : Math.max(1, MIXER_THROTTLE_MS - sinceLast);
    state.timer = setTimeout(() => {
      state.timer = null;
      const pending = state.pending;
      state.pending = undefined;
      if (pending !== undefined) this._flushLayerGain(layerId, pending);
    }, delay === 0 ? MIXER_THROTTLE_MS : delay);
  }

  _flushLayerGain(layerId, value) {
    const safeValue = clampMixerValue(value);
    const state = this._layerGainState(layerId);
    state.lastSent = safeValue;
    state.lastSentAt = Date.now();
    state.pending = undefined;
    state.overlay = safeValue;
    return this._submit({ type: 'setLayerGain', layerId, gain: safeValue, fadeMs: 0 }).then((result) => {
      if (!result?.success) {
        state.overlay = undefined;
        const latest = this._currentSession()?.layerState;
        if (latest) this._syncAmbienceDom(latest);
      }
      return result;
    });
  }

  async _onAmbienceGainCommit(input, layerId) {
    const value = clampMixerValue(input.value);
    this._updateLayerGainDom(input, value);
    if (this._layerDragId === layerId) this._layerDragId = null;
    const state = this._layerGainState(layerId);
    if (state.timer !== null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    state.pending = undefined;
    await this._flushLayerGain(layerId, value);
    if (this._renderDeferred) {
      this._renderDeferred = false;
      setTimeout(() => {
        if (this.rendered && this._mixerDragChannel === null && this._layerDragId === null) this.render();
      }, 0);
    }
  }

  async _onAmbienceLayerAdd(event, assetId) {
    if (!this._canEdit() || !assetId) return;
    const result = await this.soundstage.importManager.createAmbientLayer(assetId);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.AmbienceLayerAdded', result.layer?.name ?? '');
    if (this.rendered) this.render();
  }

  async _onAmbienceLayerDelete(event, layerId) {
    if (!this._canEdit() || !layerId) return;
    const result = await this.soundstage.importManager.removeAmbientLayer(layerId);
    if (!result?.success) {
      const refs = result?.references?.length ? ` (${result.references.join(', ')})` : '';
      this._notify('warn', 'SOUNDSTAGE.DeleteFailed', `${result?.error ?? ''}${refs}`);
    } else {
      this._notify('info', 'SOUNDSTAGE.AmbienceLayerRemoved');
    }
    if (this.rendered) this.render();
  }

  async _onAmbienceMixCreate() {
    if (!this._canEdit() || !this.element) return;
    const name = this.element.querySelector('[data-ss-amb-new-mix]')?.value ?? '';
    const result = await this.soundstage.importManager.createAmbientMix(name);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.AmbienceMixCreated', result.mix?.name ?? name);
    if (this.rendered) this.render();
  }

  async _onAmbienceMixRename() {
    if (!this._canEdit() || !this.element) return;
    const mixId = this._currentSession()?.layerState?.activeMixId;
    if (!mixId) return this._notify('warn', 'SOUNDSTAGE.AmbienceNoMix');
    const name = this.element.querySelector('[data-ss-amb-mix-name]')?.value ?? '';
    const result = await this.soundstage.importManager.updateAmbientMix(mixId, { name });
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.AmbienceMixRenamed', result.mix?.name ?? name);
    if (this.rendered) this.render();
  }

  async _onAmbienceMixDelete() {
    if (!this._canEdit()) return;
    const mixId = this._currentSession()?.layerState?.activeMixId;
    if (!mixId) return this._notify('warn', 'SOUNDSTAGE.AmbienceNoMix');
    const result = await this.soundstage.importManager.deleteAmbientMix(mixId);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.DeleteFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.AmbienceMixDeleted');
    if (this.rendered) this.render();
  }

  async _onAmbienceMixSave() {
    if (!this._canEdit()) return { success: false, error: 'Permission denied' };
    const layerState = this._currentSession()?.layerState;
    const mixId = layerState?.activeMixId;
    if (!mixId) {
      this._notify('warn', 'SOUNDSTAGE.AmbienceNoMix');
      return { success: false, error: 'No mix selected' };
    }
    const result = await this.soundstage.importManager.saveAmbientMix(mixId, layerState);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.AmbienceMixSaved');
    if (this.rendered) this.render();
    return result;
  }

  async _onAmbienceLinkToggle(event, layerId, add) {
    if (!this._canEdit() || !layerId) return;
    const mixId = this._currentSession()?.layerState?.activeMixId;
    if (!mixId) return this._notify('warn', 'SOUNDSTAGE.AmbienceNoMix');
    const mix = this.soundstage.library?.getMix?.(mixId);
    if (!mix) return;
    const links = { ...(mix.links ?? {}) };
    if (add) {
      const transitionMs = Number(this._currentSession()?.layerState?.transitionMs) || 1000;
      links[layerId] = { layerId, active: false, gain: 1, fadeIn: transitionMs, fadeOut: transitionMs };
    } else {
      delete links[layerId];
    }
    const result = await this.soundstage.importManager.updateAmbientMix(mixId, { links });
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    if (this.rendered) this.render();
  }

  async _onAmbienceLibraryOpen() {
    this._libraryCollapsed = false;
    this._saveLayout();
    if (this.rendered) this.render();
  }

  async _onEditUnlock() {
    if (!game.user?.isGM) return;
    this._editUnlocked = !this._editUnlocked;
    if (!this._editUnlocked) {
      this._selectedButtonId = null;
      this._draggingButtonId = null;
      this._dropTarget = null;
      this._buttonSearch = '';
      this._buttonGroupFilter = '';
      this._buttonFavoritesOnly = false;
      this._layerDragId = null;
    }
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
    const result = await this._submit({ type: 'playMusic' });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
  }

  async _onPauseMusic() {
    const result = await this._submit({ type: 'pauseMusic' });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
  }

  async _onStopMusic() {
    const result = await this._submit({ type: 'stopMusic' });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
  }

  async _onNextMusic() {
    const result = await this._submit({ type: 'nextMusic' });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
  }

  async _onPreviousMusic() {
    const result = await this._submit({ type: 'previousMusic' });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
  }

  async _onSeekMusic(event, position) {
    const value = Math.max(0, Number.isFinite(position) ? position : 0);
    const result = await this._submit({ type: 'seekMusic', position: value });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
  }

  async _onShuffleMusic() {
    const transport = this._currentSession()?.transportState ?? {};
    const current = transport.shuffle ?? Boolean(this.soundstage.musicManager?.getState?.().shuffle);
    const result = await this._submit({ type: 'setMusicShuffle', enabled: !current });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
    if (this.rendered) this.render();
  }

  async _onRepeatMusic() {
    const transport = this._currentSession()?.transportState ?? {};
    const current = transport.repeat ?? this.soundstage.musicManager?.getState?.().repeat ?? 'none';
    const modes = ['none', 'one', 'all'];
    const currentIndex = Math.max(0, modes.indexOf(current));
    const result = await this._submit({ type: 'setMusicRepeat', mode: modes[(currentIndex + 1) % modes.length] });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
    if (this.rendered) this.render();
  }

  async _onMusicPlaylistChange(playlistId) {
    if (!playlistId) return;
    const result = await this._submit({ type: 'loadPlaylist', playlistId });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
    if (this.rendered) this.render();
  }

  async _onMusicPlayEntry(event, entryId, playlistId = null) {
    const targetPlaylist = playlistId || this._activeMusicPlaylistId();
    if (!targetPlaylist || !entryId) return;
    const result = await this._submit({ type: 'playMusicEntry', playlistId: targetPlaylist, entryId });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
  }

  async _onMusicEntryAdd(event, assetId) {
    if (!this._canEdit() || !assetId) return { success: false, error: 'Permission denied' };
    const playlistId = this._activeMusicPlaylistId();
    if (!playlistId) {
      this._notify('warn', 'SOUNDSTAGE.MusicNoPlaylist');
      return { success: false, error: 'No playlist selected' };
    }
    const result = await this.soundstage.importManager.addPlaylistEntry(playlistId, assetId);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.MusicEntryAdded');
    if (this.rendered) this.render();
    return result;
  }

  async _onMusicEntryRemove(event, entryId) {
    if (!this._canEdit() || !entryId) return { success: false, error: 'Permission denied' };
    const playlistId = this._activeMusicPlaylistId();
    if (!playlistId) return { success: false, error: 'No playlist selected' };
    const result = await this.soundstage.importManager.removePlaylistEntry(playlistId, entryId);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.DeleteFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.MusicEntryRemoved');
    if (this.rendered) this.render();
    return result;
  }

  async _onMusicEntryQueue(event, entryId) {
    if (!entryId) return;
    const playlistId = this._activeMusicPlaylistId();
    const result = await this._submit({ type: 'enqueueMusicEntry', playlistId, entryId });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
    if (this.rendered) this.render();
  }

  async _onMusicEntryMove(event, entryId, direction) {
    if (!this._canEdit() || !entryId || !['up', 'down'].includes(direction)) return;
    const playlistId = this._activeMusicPlaylistId();
    if (!playlistId) return;
    const result = await this.soundstage.importManager.movePlaylistEntry(playlistId, entryId, direction);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    if (this.rendered) this.render();
  }

  async _onMusicQueueRemove(event, occurrenceId) {
    if (!occurrenceId) return;
    const result = await this._submit({ type: 'removeQueuedMusic', occurrenceId });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
    if (this.rendered) this.render();
  }

  async _onMusicQueueClear() {
    const result = await this._submit({ type: 'clearMusicQueue' });
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
    if (this.rendered) this.render();
  }

  async _onMusicPlaylistCreate() {
    if (!this._canEdit() || !this.element) return;
    const name = this.element.querySelector('[data-ss-music-new]')?.value ?? '';
    const result = await this.soundstage.importManager.createPlaylist(name);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else {
      this._notify('info', 'SOUNDSTAGE.MusicPlaylistCreated', result.playlist?.name ?? name);
      await this._submit({ type: 'loadPlaylist', playlistId: result.playlistId });
    }
    if (this.rendered) this.render();
  }

  async _onMusicPlaylistRename() {
    if (!this._canEdit() || !this.element) return;
    const playlistId = this._activeMusicPlaylistId();
    if (!playlistId) return this._notify('warn', 'SOUNDSTAGE.MusicNoPlaylist');
    const name = this.element.querySelector('[data-ss-music-name]')?.value ?? '';
    const result = await this.soundstage.importManager.updatePlaylist(playlistId, { name });
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.MusicPlaylistRenamed', result.playlist?.name ?? name);
    if (this.rendered) this.render();
  }

  async _onMusicPlaylistDelete() {
    if (!this._canEdit()) return;
    const playlistId = this._activeMusicPlaylistId();
    if (!playlistId) return this._notify('warn', 'SOUNDSTAGE.MusicNoPlaylist');
    const result = await this.soundstage.importManager.deletePlaylist(playlistId);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.DeleteFailed', result?.error ?? '');
    else {
      this._notify('info', 'SOUNDSTAGE.MusicPlaylistDeleted');
      await this._submit({ type: 'unloadMusic' });
    }
    if (this.rendered) this.render();
  }

  async _onMusicImportNative() {
    if (!this._canEdit() || !this.element) return;
    const nativeId = this.element.querySelector('[data-ss-music-native]')?.value ?? '';
    if (!nativeId) return;
    const result = await this.soundstage.importManager.importNativePlaylist(nativeId);
    this._recordImportResults([{
      itemId: result?.itemId ?? nativeId,
      status: result?.status ?? 'failed',
      error: result?.error ?? ''
    }]);
    if (result?.status !== 'registered') {
      this._notify('warn', 'SOUNDSTAGE.MusicImportFailed', result?.error ?? '');
    } else {
      this._notify('info', 'SOUNDSTAGE.MusicImported');
      if (result.assetId) await this._submit({ type: 'loadPlaylist', playlistId: result.assetId });
    }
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
