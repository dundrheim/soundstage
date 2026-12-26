/**
 * Soundstage — Director Console (ApplicationV2 + HandlebarsApplicationMixin)
 *
 * Foundry v14 notes (foundry.mjs 14.371):
 * - ApplicationV2 requires _renderHTML/_replaceHTML; the Handlebars mixin supplies them from PARTS.
 * - Click handlers are wired through DEFAULT_OPTIONS.actions and `data-action` attributes.
 *   `data-action="close"` is handled natively by ApplicationV2.
 * - Inputs (range/select) are bound manually in _onRender because they emit input/change, not click.
 */

const YOUTUBE_KEY_STORAGE = 'soundstage.youtubeKey';
const YOUTUBE_VIDEO_ID_RE = /^[\w-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com'
]);

export function extractYoutubeVideoId(input) {
  if (typeof input !== 'string' || input.length > 1024 || /[\s\\\u0000-\u001f]/.test(input)) return null;
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null;
  const host = parsed.hostname.toLowerCase();
  if (host === 'youtu.be') return /^\/([\w-]{11})\/?$/.exec(parsed.pathname)?.[1] ?? null;
  if (!YOUTUBE_HOSTS.has(host)) return null;
  if (parsed.pathname === '/watch') {
    const v = parsed.searchParams.get('v');
    return YOUTUBE_VIDEO_ID_RE.test(v ?? '') ? v : null;
  }
  return /^\/(?:shorts|live|embed)\/([\w-]{11})\/?$/.exec(parsed.pathname)?.[1] ?? null;
}

export function validDownload(item) {
  return typeof item?.path === 'string' &&
    /^soundstage-downloads\/[\w-]{11}-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.mp3$/.test(item.path) &&
    typeof item.videoId === 'string' && item.videoId.length === 11 && item.path.startsWith('soundstage-downloads/' + item.videoId + '-') && item.source === 'https://www.youtube.com/watch?v=' + item.videoId &&
    item.format === 'mp3' && Number.isSafeInteger(item.size) && item.size > 0 && item.size <= 300000000 &&
    Number.isFinite(item.duration) && item.duration > 0 && item.duration <= 7200 &&
    typeof item.title === 'string' && item.title.trim().length > 0 && item.title.length <= 512;
}

const MODULE_ID = 'soundstage';
const CONSOLE_TEMPLATE = `modules/${MODULE_ID}/templates/console.hbs`;
const PARTIAL_TEMPLATES = [
  `modules/${MODULE_ID}/templates/partials/collection.hbs`,
  `modules/${MODULE_ID}/templates/partials/brandbar.hbs`,
  `modules/${MODULE_ID}/templates/partials/sfx-panel.hbs`,
  `modules/${MODULE_ID}/templates/partials/sfx-inspector.hbs`,
  `modules/${MODULE_ID}/templates/partials/ambience-panel.hbs`,
  `modules/${MODULE_ID}/templates/partials/music-panel.hbs`
];
const ASSET_DRAG_MIME = 'application/x-soundstage-asset';
const TABS = [
  { id: 'sfx', label: 'SOUNDSTAGE.TabSfx', icon: 'fa-solid fa-bolt' },
  { id: 'ambience', label: 'SOUNDSTAGE.TabAmbience', drop: 'SOUNDSTAGE.DropAmbience', icon: 'fa-solid fa-water' },
  { id: 'music', label: 'SOUNDSTAGE.TabMusic', drop: 'SOUNDSTAGE.DropMusic', icon: 'fa-solid fa-music' }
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

const GRID_COLUMNS = [2, 3, 4, 5, 6, 7, 8, 9];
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
      mixerMute: function (event, target) { return this._onMuteToggle(event, target.dataset.channel); },
      play: function (event) { return this._onPlayMusic(event); },
      pause: function (event) { return this._onPauseMusic(event); },
      stop: function (event) { return this._onStopMusic(event); },
      next: function (event) { return this._onNextMusic(event); },
      previous: function (event) { return this._onPreviousMusic(event); },
      shuffle: function (event) { return this._onShuffleMusic(event); },
      repeat: function (event) { return this._onRepeatMusic(event); },
      sfxDuplicate: function (event, target) { return this._duplicateEffect(target.dataset.buttonId); },
      sfxTrigger: function (event, target) { return this._onSfxTrigger(event, target.dataset.buttonId); },
      sfxStop: function (event, target) { return this._onSfxStop(event, target.dataset.buttonId); },
      sfxAdd: function (event, target) { return this._onSfxAdd(event, target.dataset.assetId); },
      sfxSelect: function (event, target) { return this._onSfxSelect(event, target.dataset.buttonId, target.dataset.field); },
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
      ambienceEdit: function(event,target) { return this._onAmbienceEdit(target.dataset); },
      ambienceAll: function() { return this._editAmbience('play'); },
      ambienceStop: function() { return this._editAmbience('stop'); },
      ambienceMixDuplicate: function() { return this._onAmbienceMixCreate('duplicate'); },
      ambienceToggle: function (event, target) { return this._onAmbienceToggle(event, target.dataset.layerId, target.dataset.active); },
      ambiencePreview: function (event, target) { return this._onAmbiencePreview(event, target.dataset.layerId); },
      ambienceLayerAdd: function (event, target) { return this._onAmbienceLayerAdd(event, target.dataset.assetId); },
      ambienceLayerDelete: function (event, target) { return this._onAmbienceLayerDelete(event, target.dataset.layerId); },
      ambienceMixSaveAs: function() { return this._onAmbienceMixCreate('snapshot'); },
      ambienceMixCreate: function (event) { return this._onAmbienceMixCreate(); },
      ambienceMixRename: function (event) { return this._onAmbienceMixRename(event); },
      ambienceMixDelete: function (event) { return this._onAmbienceMixDelete(event); },
      ambienceMixSave: function (event) { return this._onAmbienceMixSave(event); },
      ambienceLinkAdd: function (event, target) { return this._onAmbienceLinkToggle(event, target.dataset.layerId, true); },
      ambienceLinkRemove: function (event, target) { return this._onAmbienceLinkToggle(event, target.dataset.layerId, false); },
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
    root: { template: CONSOLE_TEMPLATE, templates: PARTIAL_TEMPLATES, root: true }
  };

  constructor(soundstage) {
    super();
    this.soundstage = soundstage;
    this._selectedAssetId = null;
    this._folderFilter = null;
    this._assetCategoryFilter = '';
    this._importResults = [];
    this._draggingAssetId = null;
    this._channelEditors = {};
    this._activeTab = 'sfx';
    this._libraryOpen = false;
    this._searchQuery = '';
    this._gridColumns = 6;
    this._collapsedGroups = new Set();
    this._failedEffects = new Set();
    this._tileSize = 'md';
    this._selectedButtonId = null;
    this._buttonSearch = '';
    this._buttonFavoritesOnly = false;
    this._assetFavoritesOnly = false;
    this._assetTagFilter = '';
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

  /** True while the user is typing in a Music edit/search input. */
  _isEditingMusicInput() {
    const active = this.element?.ownerDocument?.activeElement;
    return Boolean(active && typeof active.matches === 'function'
      && active.matches('[data-ss-music-search], [data-ss-music-new], [data-ss-music-name]'));
  }

  /** True while the user is typing in a Collection folder/asset/URL field. */
  _isEditingCollectionInput() {
    const active = this.element?.ownerDocument?.activeElement;
    return Boolean(active && typeof active.matches === 'function'
      && active.matches('[data-ss-folder-new], [data-ss-folder-rename-input], [data-ss-asset-name], [data-ss-asset-tags], [data-ss-import-url]'));
  }

  _isEditingTextInput() {
    return this._isEditingMusicInput() || this._isEditingCollectionInput();
  }

  render(options = {}) {
    const editing = this._isEditingTextInput() || (this._selectedButtonId && this.element?.querySelector?.('[data-inspector]:popover-open'));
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
      if (typeof layout.musicPlaylistId === 'string') this._editPlaylist = layout.musicPlaylistId;
      if (TABS.some(t => t.id === layout.activeTab)) this._activeTab = layout.activeTab;
      if (Number.isFinite(layout.consoleX)) this.options.position.left = layout.consoleX;
      if (Number.isFinite(layout.consoleY)) this.options.position.top = layout.consoleY;
      if (Number.isFinite(layout.consoleWidth)) this.options.position.width = layout.consoleWidth;
      if (Number.isFinite(layout.consoleHeight)) this.options.position.height = layout.consoleHeight;
      if (GRID_COLUMNS.includes(layout.gridColumns)) this._gridColumns = layout.gridColumns;
      if (TILE_SIZES.includes(layout.tileSize)) this._tileSize = layout.tileSize;
    }

    this._unsubscribe = this.soundstage.sessionCoordinator.subscribeToPortraits(
      (payload) => this._onPortraitUpdate(payload)
    );

    // The window may already be open while the ready hook loads the catalog.
    if (this.rendered || this._renderLoop) this.render();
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
    const dirty = this.element.querySelector?.('[data-amb-dirty]');
    if (dirty) dirty.hidden = !this._ambientDirty(layerState);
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

  _canEdit() {
    return Boolean(game.user?.isGM);
  }

  _currentBoardId() {
    return this._currentSession()?.boardState?.activeBoardId ?? 'default';
  }

  _activeMusicPlaylistId() {
    return this._editPlaylist || this._playingPlaylistId();
  }

  _playingPlaylistId() {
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
    this._selectedAssetId = null;
    this._libraryOpen = false;
    this._selectedButtonId = null;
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
      musicPlaylistId: this._editPlaylist ?? null,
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

    const library = this.soundstage.library;

    // Collection folder tree/navigation (same per-world catalog; read-only here).
    const libraryOpen = this._canEdit() && this._libraryOpen;
    const catalogFolders = catalog.folders ?? {};
    if (this._folderFilter && !catalogFolders[this._folderFilter]) {
      this._folderFilter = null;
    }
    const folderTree = libraryOpen ? library?.getFolderTree?.() ?? [] : [];
    const folderAssetCounts = new Map();
    for (const asset of Object.values(libraryOpen ? catalog.assets ?? {} : {})) {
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
          selected: this._folderFilter === node.id,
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

    const assetFavorites = new Set(libraryOpen ? library?.getFavorites?.() : []);
    const buttonFavorites = new Set(library?.getButtonFavorites?.() ?? []);
    const libraryTagOptions = (libraryOpen ? library?.getAllTags?.() ?? [] : []).map((tag) => ({
      id: tag,
      name: tag,
      selected: tag === this._assetTagFilter
    }));
    const libraryQuery = {
      query: this._searchQuery,
      tags: this._assetTagFilter ? [this._assetTagFilter] : undefined,
      favoritesOnly: this._assetFavoritesOnly
    };
    // Global search in Collection spans every channel/folder; folder and channel filters apply when browsing.
    const globalSearch = String(this._searchQuery ?? '').trim();
    if (!globalSearch) {
      if (this._folderFilter) libraryQuery.folderId = this._folderFilter;
      if (this._assetCategoryFilter) libraryQuery.categories = [this._assetCategoryFilter];
    }
    const libraryAssets = (libraryOpen ? library?.getAssets?.(libraryQuery) ?? [] : []).map((asset) => {
      const folder = catalogFolders[asset.folderId] ?? null;
      return {
        id: asset.id,
        name: asset.name,
        category: asset.categories?.[0] ?? "",
        categoryText: (library.getChannels?.(asset) ?? asset.categories ?? []).join(', '),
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

    const selectedAssetRaw = libraryOpen && this._selectedAssetId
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
        categoryOptions: TABS.map((category) => ({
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
      ...TABS.map((category) => ({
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
    const buttonGroups = library?.getGroupsForBoard?.(boardId) ?? [];
    const allButtons = library?.getButtonsForBoard?.(boardId) ?? [];
    const buttonSearch = this._buttonSearch.trim().toLowerCase();
    const filteredButtons = allButtons.filter((button) => {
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
        unavailable: !asset?.locator || this._failedEffects.has(button.id),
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

    const sections = new Map(buttonGroups.map(g => [g.id, { ...g, items: [] }]));
    const free = { id:'', name:this._localize('SOUNDSTAGE.NoGroup'), items:[] };
    for (const button of sfxButtons) (sections.get(button.groupId) ?? free).items.push(button);
    if (free.items.length) sections.set('', free);
    const filtering = buttonSearch || this._buttonFavoritesOnly;
    const sfxSections = [...sections.values()].filter(g => !filtering || g.items.length);
    for (const g of sfxSections) g.expanded = !!filtering || !this._collapsedGroups.has(g.id);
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
      gain: selectedRaw.gain ?? 1,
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
    const ambientLayers = this._ambientIds(ambientLayerState).map(id => catalog.ambientLayers[id])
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
          icon: layer.icon || 'fa-water',
          image: layer.image,
          color: /^#[0-9a-f]{6}$/i.test(layer.color) ? layer.color : '#39d6be',
          assetName: asset?.name === layer.name ? '' : asset?.name,
          active,
          gain,
          percent: Math.round(gain * 100),
          state,
          loading: state === 'loading',
          transitioning: state === 'transitioning',
          playing: state === 'playing',
          error: state === 'error' || !asset?.locator,
          errorMessage: ambientEngineStates[layer.id]?.error ?? this._localize('SOUNDSTAGE.AudioMissing'),
          previewing: ambientManager?.isPreviewing?.(layer.id) ?? false,
          inMix,
          mixActive: Boolean(link?.active)
        };
      });
    const ambientActiveCount = ambientLayers.filter((layer) => (
      layer.active || layer.loading || layer.transitioning || layer.playing
    )).length;
    const ambientStatusText = ambientActiveCount
      ? this._format('SOUNDSTAGE.AmbientActiveCount', { count: ambientActiveCount })
      : this._localize('SOUNDSTAGE.AmbientIdle');

    // Music channel projection: catalog playlists/entries + session transport + local manager state.
    const transportRaw = sessionState?.transportState && typeof sessionState.transportState === 'object'
      ? sessionState.transportState
      : {};
    const localMusicState = this.soundstage.musicManager?.getState?.() ?? {};
    const musicTransport = { ...localMusicState, ...transportRaw };
    if (this._editPlaylist && !catalog.playlists?.[this._editPlaylist]) this._editPlaylist = null;
    if (!this._editPlaylist && !musicTransport.playlistId) {
      const lists = Object.values(catalog.playlists ?? {});
      if (lists.length === 1) this._editPlaylist = lists[0].id;
    }
    const musicPlaylistId = this._editPlaylist || musicTransport.playlistId || null;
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
        assetName: assetName === label ? '' : assetName,
        unavailable: !asset?.locator || entry.id === this._failedTrack,
        durationText: Number.isFinite(duration) && duration > 0 ? formatTime(duration) : '--:--',
        current: entry.id === (musicTransport.entryId ?? null),
        index: index + 1,
        canMoveUp: index > 0,
        canMoveDown: index >= 0 && index < rawMusicEntries.length - 1,
        haystack,
        hidden: !haystack.includes(musicSearchTerm)
      };
    });
    const currentMusicEntry = musicEntryRows.find((entry) => entry.current) ?? null;
    const musicQueue = (Array.isArray(musicTransport.explicitQueue) ? musicTransport.explicitQueue : [])
      .map((item, index) => {
        const entry = rawMusicEntries.find((candidate) => candidate.id === item.entryId)
          ?? catalog.playlistEntries?.[item.entryId]
          ?? null;
        const asset = library?.getAsset?.(item.assetId ?? entry?.assetId);
        const label = entry?.label ?? asset?.name ?? item.entryId;
        return {
          occurrenceId: item.occurrenceId ?? `${item.entryId}_${index}`,
          entryId: item.entryId,
          label,
          assetName: label === asset?.name ? '' : asset?.name
        };
      });
    const musicDuration = !musicTransport.entryId && musicTransport.state === "stopped" ? 0 : Math.max(0, Number(musicTransport.duration) || 0);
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
    const activeVoicesLabel = activeVoices.length
      ? this._format('SOUNDSTAGE.ActiveVoices', { count: activeVoices.length })
      : '';
    const statusKey = isNative
      ? 'SOUNDSTAGE.StatusNative'
      : 'SOUNDSTAGE.StatusReady';
    const statusBase = this._localize(statusKey);
    const statusText = activeVoicesLabel ? `${statusBase} · ${activeVoicesLabel}` : statusBase;

    return {
      tabs: TABS.map(tab => ({ ...tab, label: this._localize(tab.label), active: tab.id === this._activeTab })),
      activeTab: this._activeTab,
      activeSfx: this._activeTab === 'sfx',
      activeAmbience: this._activeTab === 'ambience',
      activeMusic: this._activeTab === 'music',
      mode,
      isNative,
      suspended,
      activeAmbientMixId,
      ambientMixes,
      selectedAmbientMix,
      ambientLayers,
      ambientDirty: this._ambientDirty(ambientLayerState),
      availableLayers: selectedAmbientMix ? Object.values(catalog.ambientLayers ?? {}).filter(l=>!ambientLayerState[l.id]) : [],
      fadeOptions: [...new Set([0,1,3,5,10,ambientTransitionMs/1000])].sort((a,b)=>a-b)
        .map(seconds=>({seconds,selected:seconds===ambientTransitionMs/1000})),
      ambientTransitionSeconds,
      ambientTransitionPercent,
      ambientTransitionValue: ambientTransitionSeconds,
      ambientStatusText,
      gmMixer,
      mixerChannels,
      boardId,
      libraryOpen,
      importChannels: TABS.map(tab => ({ ...tab, selected: tab.id === (this._importChannel || this._activeTab) })),

      musicEditorOpen: this._channelEditors.music ?? !musicPlaylists.length,
      foldersOpen: this._foldersOpen,
      libraryAssets,
      libraryTagOptions,
      libraryTagsEmpty: libraryTagOptions.length === 0,
      assetFavoritesOnly: this._assetFavoritesOnly,
      assetTagFilter: this._assetTagFilter,
      sfxButtons, sfxSections,
      groupCountLabel: this._localize(buttonGroups.length === 1 ? 'SOUNDSTAGE.Group' : 'SOUNDSTAGE.ManageGroups'),
      compactHeader: true,
      hasAnyButtons: allButtons.length > 0,
      buttonSearch: this._buttonSearch,
      buttonGroups,
      buttonFavoritesOnly: this._buttonFavoritesOnly,
      selectedButton,
      showInspector,
      iconOptions,
      inspectorGroupOptions,
      activeVoicesLabel,
      statusText,
      searchQuery: this._searchQuery,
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
      manyLists: musicPlaylists.length > 5,
      importSummary: this._summary,
      canRetry: !!this._retry?.length,
      selectedMusicPlaylist,
      musicEntries: musicEntryRows,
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
      playingListName: catalog.playlists?.[musicTransport.playlistId]?.name ?? selectedMusicPlaylist?.name ?? '',
      repeatOne: musicRepeat === 'one',
      repeatActive: musicRepeat !== 'none',
      musicPlaylistName: selectedMusicPlaylist?.name ?? '',
      musicNativePlaylists,
      showGridEdit,
      userIsGM: Boolean(game.user?.isGM),
      youtubeEnabled: game.user?.isGM && game.user.role === globalThis.CONST?.USER_ROLES?.GAMEMASTER && game.settings.get(MODULE_ID,'youtubeEnabled'),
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

  _bindQuickActions() {
    const root = this.element;
    const one = s => root.querySelector(s);
    const on = (selector, type, handler) => one(selector)?.addEventListener(type, handler);
    const win = root.ownerDocument?.defaultView;
    const t = key => this._localize('SOUNDSTAGE.' + key);
    on('.ss-quick','change', () => { one('.ss-quick').open = false; });
    on('[data-import-channel]', 'change', event => { this._importChannel = event.target.value; });
    on('[data-show-channel]', 'click', () => this._onTabChange(null, this._importChannel || this._activeTab));
    on('[data-return-list]', 'click', () => this._onMusicPlaylistChange(this._playingPlaylistId()));
    on('[data-retry]', 'click', () => this._channelImport(this._retry, this._retryChannel, this._retryPlaylist, null, null, this._retryFolder, null, this._retryGroup));
    on('[data-list-search]', 'input', e => {
      for (const option of root.querySelectorAll('[data-pick-list]'))
        option.hidden = !option.textContent.toLowerCase().includes(e.target.value.toLowerCase());
    });
    for (const option of root.querySelectorAll('[data-pick-list]'))
      option.addEventListener('click', () => this._onMusicPlaylistChange(option.dataset.pickList));
    on('.ss-listbar', 'contextmenu', event => {
      if (!this._canEdit()) return;
      event.preventDefault();
      one('#ss-list-options').showPopover();
    });
    if (!this._canEdit()) return;
    on('[data-foundry-audio]', 'click', () => {
      const channel = this._importChannel || this._activeTab;
      const list = channel === 'music' ? this._activeMusicPlaylistId() : null;
      const folder = this._folderFilter;
      const picker = new foundry.applications.apps.FilePicker.implementation({
        type: 'audio',
        callback: path => this._channelImport([], channel, list, null, null, folder, path)
      });
      picker.render({ force: true });
    });
    for (const add of root.querySelectorAll('[data-youtube]')) add.addEventListener('click', () => {
      add.closest('[popover]')?.hidePopover();
      if (one('.ss-quick')) one('.ss-quick').open = false;
      const inLibrary = Boolean(add.closest('[data-library-panel]'));
      return inLibrary
        ? this._youtubeImport({ channel: this._importChannel || this._activeTab, folderId: this._folderFilter })
        : this._youtubeImport();
    });
    for (const add of root.querySelectorAll('[data-quick-url]')) add.addEventListener('click', () => {
      if (one('.ss-quick')) one('.ss-quick').open = false;
      const url = win.prompt(t('ImportUrl'))?.trim();
      if (!url) return;
      if (extractYoutubeVideoId(url)) return this._youtubeImport({ initialUrl: url });
      return this._channelImport([], this._activeTab, this._activeTab === 'music' ? this._activeMusicPlaylistId() : null, null, url);
    });
    for (const input of root.querySelectorAll('[data-quick-file]')) {
      input.addEventListener('change', () => {
        const files = Array.from(input.files);
        input.value = '';
        if (files.length) this._channelImport(files,this._activeTab,this._activeTab === 'music' ? this._activeMusicPlaylistId() : null);
      });
    }
    on('[data-ss-music-name]', 'keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); this._onMusicPlaylistRename(); }
    });
    on('[data-ss-music-new]', 'keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); this._onMusicPlaylistCreate(); }
    });
    for (const menu of root.querySelectorAll('[data-entry-menu]')) {
      const row = menu.closest('li');
      const trigger = row.querySelector('[popovertarget]');
      menu.addEventListener('click', () => menu.hidePopover());
      row.addEventListener('contextmenu', e => {
        e.preventDefault();
        menu.showPopover();
      });
      menu.addEventListener('beforetoggle', e => {
        if (e.newState !== 'open') return;
        const rect = trigger.getBoundingClientRect();
        menu.style.left = Math.max(0, rect.right - 198) + 'px';
        menu.style.top = Math.max(0, Math.min(rect.bottom, win.innerHeight - 270)) + 'px';
      });
      if (row.dataset.layerId) menu.addEventListener('toggle', () => {
        if (!menu.matches(':popover-open')) return;
        menu.querySelector('button')?.focus({preventScroll:true});
        menu.style.top = Math.max(4, Math.min(trigger.getBoundingClientRect().bottom, win.innerHeight - menu.offsetHeight - 5)) + 'px';
      });
      menu.querySelector('[data-track-rename]')?.addEventListener('click', async () => {
        const label = win.prompt(t('Rename'), row.querySelector('.ss-music-entry-label').textContent)?.trim();
        if (!label) return;
        try {
          const result = await this.soundstage.importManager.updatePlaylistEntry(row.dataset.playlistId, row.dataset.entryId, {label});
          if (!result.success) throw new Error(result.error);
          this.render();
        } catch (error) { this._notify('warn','SOUNDSTAGE.SaveFailed',error.message); }
      });
      menu.querySelector('[data-track-transfer]')?.addEventListener('click', () => {
        for (const box of boxes()) box.checked = box.value === row.dataset.entryId;
        refresh();
        one('[data-track-target]').focus();
      });
      menu.querySelector('[data-duplicate-one]')?.addEventListener('click', async () => {
        try {
          const id = row.dataset.playlistId;
          await this.soundstage.importManager.editTracks(id, [row.dataset.entryId], 'copy', id);
          this.render();
        } catch (error) { this._notify('warn','SOUNDSTAGE.SaveFailed',error.message); }
      });
    }
    const bar = one('[data-track-actions]');
    if (!bar) return;
    const boxes = () => [...root.querySelectorAll('[data-track-check]')];
    const selected = () => boxes().filter(b => b.checked).map(b => b.value);
    const refresh = () => {
      const n = selected().length;
      bar.hidden = !n;
      one('[data-selection-count]').textContent = n;
    };
    let anchor;
    for (const box of boxes()) {
      const row = box.closest('li');
      row.addEventListener('click', e => {
        if (e.target !== box) {
          if (!(e.ctrlKey || e.metaKey || e.shiftKey) || e.target.closest('button')) return;
          box.checked = !box.checked;
        }
        const visible = boxes().filter(b => !b.closest('li').hidden);
        if (e.shiftKey && visible.includes(anchor)) {
          const ends = [visible.indexOf(anchor),visible.indexOf(box)].sort((a,b)=>a-b);
          for (const b of visible.slice(ends[0],ends[1]+1)) b.checked = true;
        }
        anchor = box;
        refresh();
      });
    }
    on('[data-all-tracks]', 'change', e => {
      for (const b of boxes()) if (!b.closest('li').hidden) b.checked = e.target.checked;
      refresh();
    });
    on('.ss-music-tracks','keydown',e => {
      if (e.key === 'Escape') {
        for (const b of boxes()) b.checked = false;
        one('[data-all-tracks]').checked = false;
        refresh();
      }
    });
    for (const btn of root.querySelectorAll('[data-track-op]')) btn.addEventListener('click', async () => {
      const action = btn.dataset.trackOp;
      const source = this._activeMusicPlaylistId();
      const ids = selected();
      const target = action === 'duplicate' ? source : one('[data-track-target]').value;
      if (action === 'remove' && !win.confirm(t('RemoveTrack') + ' (' + ids.length + ')?')) return;
      const name = !target && action !== 'remove' ? win.prompt(t('PlaylistName')) : null;
      if (!target && !name && action !== 'remove') return;
      try {
        await this.soundstage.importManager.editTracks(source, ids, action === 'duplicate' ? 'copy' : action, target, name);
        this.render();
      } catch (error) { this._notify('warn','SOUNDSTAGE.SaveFailed',error.message); }
    });
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this._renderedSessionSignature = context?.sessionSignature ?? this._sessionUiSignature();
    this._bindInputListeners();
    const fx = this.element.querySelector('[data-fx-board]');
    if (context.activeSfx && fx) {
      fx.scrollTop = this._fxScroll ?? 0;
      fx.onscroll = () => { this._fxScroll = fx.scrollTop; };
      if (this._revealGroup) {
        [...fx.querySelectorAll('.ss-fx-group')].find(el => el.dataset.groupId === this._revealGroup)?.scrollIntoView({block:'nearest'});
        this._revealGroup = null;
      }
      if (this._revealEffect) {
        [...fx.querySelectorAll('.ss-sfx-item')].find(el => el.dataset.buttonId === this._revealEffect)?.scrollIntoView({block:'nearest'});
        this._fxScroll = fx.scrollTop;
        this._revealEffect = null;
      }
      const editor = fx.parentElement.querySelector('[data-inspector]');
      if (context.showInspector && editor) {
        editor.addEventListener('toggle', event => {
          if (event.newState === 'closed' && editor.isConnected) {
            this._selectedButtonId = null;
            if (this._renderDeferred) this.render();
          }
        });
        editor.showPopover();
      }
    }
    clearInterval(this._musicClock);
    if (context.activeMusic && context.musicPlaying) {
      const seek = this.element.querySelector('[data-action="seek"]');
      this._musicClock = setInterval(() => {
        const time = this.soundstage.musicManager.captureCheckpoint()?.position;
        if (!seek?.isConnected || seek.matches(':active') || !Number.isFinite(time)) return;
        seek.previousElementSibling.textContent = formatTime(time);
        if (!seek.disabled) {
          seek.value = time;
          seek.style.setProperty('--ss-fill', 100 * time / seek.max + '%');
        }
      }, 500);
    }
  }

  _bindInputListeners() {
    if (!this.element) return;

    this.element.querySelectorAll('[data-action="mixerChange"]').forEach((input) => {
      const channel = input.dataset.channel;
      input.addEventListener('input', () => this._onMixerInput(input, channel));
      input.addEventListener('change', () => this._onMixerCommit(input, channel));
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
      input.addEventListener('input', () => {
        this._musicSearch = input.value;
        const term = input.value.trim().toLowerCase();
        this.element.querySelectorAll('[data-track-search]').forEach(row => {
          row.hidden = !row.dataset.trackSearch.includes(term);
        });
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

    this.element.querySelectorAll('[data-ss-amb-transition]').forEach((input) => {
      input.addEventListener('change', () => this._onAmbienceTransitionChange(input.value));
    });

    this.element.querySelectorAll('[data-action="seek"]').forEach((input) => {
      input.addEventListener('input', () => {
        input.style.setProperty('--ss-fill', `${100 * input.valueAsNumber / Number(input.max)}%`);
        input.previousElementSibling.textContent = formatTime(input.valueAsNumber);
      });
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
      input.addEventListener('input', async () => {
        this._fxScroll = 0;
        this._buttonSearch = input.value ?? '';
        if (!this.rendered) return;
        await this.render();
        this.element?.querySelector('[data-ss-button-search]')?.focus();
      });
    });

    this.element.querySelectorAll('[data-ss-tag-filter]').forEach((select) => {
      select.addEventListener('change', () => {
        this._assetTagFilter = select.value ?? '';
        if (this.rendered) this.render();
      });
    });

    this._bindDragAndDrop();
    this._bindMusicDragAndDrop();
    this._bindCollectionInteractions();
    this._bindQuickActions();
    this._bindAmbience();
    this.element.querySelectorAll('[data-channel-editor]').forEach(editor => {
      editor.addEventListener('toggle', () => { this._channelEditors[editor.dataset.channelEditor] = editor.open; });
    });
    const folders = this.element.querySelector(".ss-collection details");
    folders?.addEventListener("toggle", () => { this._foldersOpen = folders.open; });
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
        if (!this._draggingMusicEntryId) return;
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
    const root = this.element;
    const board = root.querySelector('[data-fx-board]');
    if (!board) return;
    const menu = root.querySelector('[data-sfx-menu]');
    menu.addEventListener('click', () => menu.hidePopover());
    board.addEventListener('contextmenu', event => {
      const tile = event.target.closest('.ss-sfx-item');
      const options = event.target.closest('.ss-listbar')?.querySelector('[popovertarget]');
      if (!tile && !options) return;
      event.preventDefault();
      if (options) return options.click();
      const id = tile.dataset.buttonId;
      menu.querySelector('strong').textContent = tile.querySelector('.ss-sfx-name').textContent;
      for (const button of menu.querySelectorAll('button')) button.dataset.buttonId = id;
      menu.querySelector('[data-action=sfxStop]').hidden = !Number(tile.dataset.instances);
      menu.querySelector('[data-action=sfxFavorite]').setAttribute('aria-pressed', String(!!tile.querySelector('.fa-star')));
      menu.showPopover();
      const win = root.ownerDocument.defaultView;
      menu.style.left = Math.max(0, Math.min(event.clientX, win.innerWidth - menu.offsetWidth)) + 'px';
      menu.style.top = Math.max(0, Math.min(event.clientY, win.innerHeight - menu.offsetHeight)) + 'px';
      menu.querySelector('button').focus();
    });
    for (const section of board.querySelectorAll('.ss-fx-group')) {
      const toggle = section.querySelector('.ss-fx-toggle');
      toggle.onclick = () => {
        const grid = section.querySelector('.ss-sfx-grid');
        grid.hidden = !grid.hidden;
        toggle.setAttribute('aria-expanded', String(!grid.hidden));
        if (grid.hidden) this._collapsedGroups.add(section.dataset.groupId);
        else this._collapsedGroups.delete(section.dataset.groupId);
      };
    }
    if (!this._canEdit()) return;
    for (const button of root.querySelectorAll('[data-fx-files]')) {
      button.onclick = () => {
        const group = button.closest('.ss-fx-group')?.dataset.groupId || null;
        const input = root.ownerDocument.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.accept = 'audio/*';
        input.onchange = () => this._channelImport([...input.files], 'sfx', null, null, null, null, null, group);
        input.click();
      };
    }
    const panel = board.closest('[data-tab-panel]');
    let source;
    const clear = () => {
      source = null;
      panel.querySelectorAll('.ss-drop-active').forEach(el => el.classList.remove('ss-drop-active'));
    };
    board.addEventListener('dragstart', event => {
      source = event.target.closest('[draggable=true]');
      if (!source) return;
      event.dataTransfer.setData('application/x-soundstage-grid', 'move');
      event.dataTransfer.effectAllowed = 'move';
    });
    board.addEventListener('dragend', clear);
    panel.addEventListener('dragover', event => {
      if (source) event.preventDefault();
      const dest = event.target.closest('.ss-fx-group,.ss-fx-drop');
      panel.querySelectorAll('.ss-fx-group,.ss-fx-drop').forEach(el => el.classList.toggle('ss-drop-active', el === dest));
    });
    panel.addEventListener('dragleave', event => {
      if (!panel.contains(event.relatedTarget)) panel.querySelectorAll('.ss-drop-active').forEach(el => el.classList.remove('ss-drop-active'));
    });
    panel.addEventListener('drop', async event => {
      const from = source;
      clear();
      if (!from || !this._canEdit()) return;
      event.preventDefault();
      const groupId = event.target.closest('.ss-fx-group')?.dataset.groupId || null;
      const target = event.target.closest('.ss-sfx-item');
      const id = from.dataset.buttonId;
      const boardId = this._currentBoardId();
      if (id) {
        if (from === target) return;
        const rect = target?.getBoundingClientRect();
        await this._reorderDroppedButton(id, target?.dataset.buttonId, rect && event.clientX > rect.left + rect.width/2, groupId);
      } else {
        const order = this.soundstage.library.getGroupsForBoard(boardId).map(g => g.id);
        const moved = from.closest('.ss-fx-group').dataset.groupId;
        if (!order.includes(moved) || moved === groupId) return;
        order.splice(order.indexOf(moved), 1);
        order.splice(groupId ? order.indexOf(groupId) : order.length, 0, moved);
        await this._editBoard((manager, catalog) => { catalog.soundboards[boardId].groupOrder = order; });
      }
    });
  }

  async _editBoard(edit) {
    if (!this._canEdit()) return;
    try {
      await this.soundstage.importManager.batch(edit);
      if (this.rendered) await this.render();
    } catch (error) {
      this._notify('warn','SOUNDSTAGE.SaveFailed',error.message);
    }
  }

  async _duplicateEffect(buttonId) {
    const boardId = this._currentBoardId();
    await this._editBoard(async (manager, catalog) => {
      const src = catalog.sfxButtons[buttonId];
      const copy = await manager.addAssetToSoundboard(src.assetId, {boardId, groupId:src.groupId, label:src.label, duplicate:true});
      if (!copy.success) return copy;
      return manager.updateButton(copy.buttonId, {gain:src.gain, presentation:src.presentation});
    });
  }

  async _reorderDroppedButton(draggedId, targetId, after, groupId) {
    const boardId = this._currentBoardId();
    await this._editBoard(async (manager, catalog) => {
      const order = [...catalog.soundboards[boardId].buttonIds];
      if (!order.includes(draggedId) || (targetId && !order.includes(targetId))) throw new Error('Button not found');
      order.splice(order.indexOf(draggedId), 1);
      order.splice(targetId ? order.indexOf(targetId) + (after ? 1 : 0) : order.length, 0, draggedId);
      const moved = await manager.updateButton(draggedId, {boardId, groupId});
      if (!moved.success) return moved;
      this._collapsedGroups.delete(groupId || '');
      return manager.reorderButtons(boardId, order);
    });
  }

  /**
   * Folder drops move an asset. Channels reuse the asset and leave its folder intact.
   */
  _bindCollectionInteractions() {
    if (!this.element || !this._canEdit()) return;

    this.element.querySelectorAll('.ss-asset-row[draggable="true"]').forEach((row) => {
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
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copyMove';
      });
      row.addEventListener('dragend', () => {
        this._draggingAssetId = null;
        row.classList.remove('dragging');
        this.element?.querySelectorAll?.('.ss-drop-active').forEach((el) => el.classList.remove('ss-drop-active'));
      });
    });

    this.element.querySelectorAll('[data-ss-folder-drop]').forEach(zone => {
      this._bindAudioDropZone(zone, { folderId: zone.dataset.folderId || null });
    });
    const libraryZone = this.element.querySelector('[data-ss-library-drop]');
    if (libraryZone) this._bindAudioDropZone(libraryZone, { folderId: this._folderFilter || null });
    for (const channel of ['sfx', 'ambience', 'music']) {
      this.element.querySelectorAll(`[data-tab="${channel}"], [data-tab-panel="${channel}"]`).forEach(zone => {
        this._bindAudioDropZone(zone, { channel });
      });
    }
  }

  _bindAudioDropZone(zone, { channel, folderId = null }) {
    const accepts = event => this._canEdit() && Array.from(event.dataTransfer?.types ?? [])
      .some(type => type === 'Files' || type === ASSET_DRAG_MIME || (['music','sfx','ambience'].includes(channel) && type === 'text/plain' && !this._draggingMusicEntryId));
    zone.addEventListener('dragover', event => {
      if (!accepts(event)) return;
      event.preventDefault();
      event.stopPropagation();
      const move = !channel && Array.from(event.dataTransfer.types).includes(ASSET_DRAG_MIME);
      event.dataTransfer.dropEffect = move ? 'move' : 'copy';
      zone.classList.add('ss-drop-active');
    });
    zone.addEventListener('dragleave', event => {
      if (!zone.contains(event.relatedTarget)) zone.classList.remove('ss-drop-active');
    });
    zone.addEventListener('drop', async event => {
      zone.classList.remove('ss-drop-active');
      if (!accepts(event)) return;
      const group = event.target?.closest('.ss-fx-group')?.dataset.groupId || null;
      event.preventDefault();
      event.stopPropagation();
      const transfer = event.dataTransfer;
      const assetId = Array.from(transfer.types).includes(ASSET_DRAG_MIME)
        ? transfer.getData(ASSET_DRAG_MIME) || this._draggingAssetId : null;
      this._draggingAssetId = null;
      try {
        if (assetId) {
          if (channel === 'sfx') return await this._channelImport([], channel, null, assetId, null, null, null, group);
          if (channel === "ambience") return await this._channelImport([], channel, null, assetId);
          if (channel === "music") return await this._channelImport([], channel, this._activeMusicPlaylistId(), assetId);
          return await this._moveAssetToFolder(assetId, folderId);
        }
        if (['music','sfx','ambience'].includes(channel) && !Array.from(transfer.types).includes('Files')) {
          let data;
          try { data = JSON.parse(transfer.getData('text/plain')); } catch { return; }
          const path = data?.fromFilePicker === true ? data.texture?.src :
            data?.type === 'PlaylistSound' && data.uuid ? (await fromUuid(data.uuid))?.path : null;
          if (typeof path !== 'string' || !path || path.startsWith('//') || /^[a-z]+:/i.test(path)) return;
          return await this._channelImport([], channel, channel === 'music' ? this._activeMusicPlaylistId() : null, null, null, null, path, group);
        }
        // Capture the destination before reading directories or uploading a batch.
        const playlistId = channel === 'music' ? this._activeMusicPlaylistId() : null;
        if (channel === 'music' && playlistId && !this.soundstage.worldStore.getCatalog().playlists?.[playlistId]) {
          return this._notify('warn', 'SOUNDSTAGE.MusicNoPlaylist');
        }
        const files = await this._collectDroppedFiles(transfer);
        if (channel === 'sfx' && files.length) return await this._channelImport(files, channel, null, null, null, folderId, null, group);
        await this._importDroppedFiles(files, folderId, channel, playlistId);
      } catch (error) {
        this._notify('error', 'SOUNDSTAGE.ImportFailed', error.message);
      }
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

  _getSavedYoutubeKey() {
    try {
      return globalThis.sessionStorage?.getItem(YOUTUBE_KEY_STORAGE) ?? '';
    } catch {
      return '';
    }
  }

  _setSavedYoutubeKey(key) {
    try {
      if (!globalThis.sessionStorage) return;
      if (key) globalThis.sessionStorage.setItem(YOUTUBE_KEY_STORAGE, key);
      else globalThis.sessionStorage.removeItem(YOUTUBE_KEY_STORAGE);
    } catch {}
  }

  async _youtubeImport(options = {}) {
    if (!this._canEdit() || game.user?.role !== CONST.USER_ROLES.GAMEMASTER) return null;
    if (!game.settings.get(MODULE_ID, 'youtubeEnabled')) {
      this._notify('warn', 'SOUNDSTAGE.YTDisabled');
      return { status: 'failed', error: this._localize('SOUNDSTAGE.YTDisabled') };
    }
    const loc = globalThis.location;
    if (loc && !['localhost', '127.0.0.1'].includes(loc.hostname) && loc.protocol !== 'https:') {
      this._notify('warn', 'SOUNDSTAGE.YTOffline');
      return { status: 'failed', error: this._localize('SOUNDSTAGE.YTOffline') };
    }
    const initialUrl = typeof options.initialUrl === 'string' ? options.initialUrl : '';
    const channel = options.channel || this._activeTab;
    const playlist = options.playlistId !== undefined
      ? options.playlistId
      : (channel === 'music' ? this._activeMusicPlaylistId() : null);
    const folderId = options.folderId ?? null;
    const board = this._currentBoardId();
    const mix = this._currentSession()?.layerState?.activeMixId;
    const catalog = this.soundstage.worldStore.getCatalog();
    const target = channel === 'music' ? catalog.playlists[playlist] :
      channel === 'sfx' ? catalog.soundboards[board] : catalog.ambientMixes[mix];
    const text = key => this._localize('SOUNDSTAGE.' + key);
    const esc = value => foundry.utils.escapeHTML(String(value ?? ''));
    const input = await foundry.applications.api.DialogV2.prompt({
      window: { title: text('YTImport') },
      content: '<p>' + esc(channel + ' · ' + (target?.name || text('YTDefault'))) +
        '</p><label>URL<input name="video" type="url" required maxlength="1024" value="' + esc(initialUrl) + '" autofocus></label>' +
        '<label>' + esc(text('YTKey')) + '<input type="password" name="key" required autocomplete="off" maxlength="64" value="' + esc(this._getSavedYoutubeKey()) + '"></label>' +
        '<label><input type="checkbox" name="rights" required> ' + esc(text('YTRights')) + '</label>',
      ok: { label: text('YTDownloadImport'), callback: (_, button) => {
        const fields = button.form.elements;
        if (fields.rights.checked) return { url: fields.video.value.trim(), key: fields.key.value.trim() };
      }}, rejectClose: false
    });
    if (!input) return null;
    this._notify('info', 'SOUNDSTAGE.YTStarted');
    let media;
    try {
      const res = await fetch('http://127.0.0.1:31244/import', {
        method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + input.key },
        body: JSON.stringify({ url: input.url, world: game.world.id, user: game.user.id }),
        signal: AbortSignal.timeout(2410000)
      });
      if (!res.ok) {
        if (res.status === 401) this._setSavedYoutubeKey('');
        let detail = '';
        try {
          const payload = await res.json();
          if (typeof payload?.detail === 'string') detail = payload.detail.slice(0, 240);
        } catch {}
        const key = ({ 400: 'YTInvalid', 401: 'YTDenied', 403: 'YTDenied', 429: 'BusyImport', 507: 'YTSpace' })[res.status];
        this._notify('error', 'SOUNDSTAGE.' + (key || 'YTFailed'), detail || undefined);
        return { itemId: input.url, status: 'failed', error: detail || text(key || 'YTFailed') };
      }
      media = await res.json();
      this._setSavedYoutubeKey(input.key);
    } catch {
      this._notify('error', 'SOUNDSTAGE.YTOffline');
      return { itemId: input.url, status: 'failed', error: text('YTOffline') };
    }
    if (!validDownload(media)) {
      this._notify('error', 'SOUNDSTAGE.YTFailed');
      return { itemId: input.url, status: 'failed', error: text('YTFailed') };
    }
    const changed = channel === 'sfx' ? board !== this._currentBoardId() :
      channel === 'ambience' && mix !== this._currentSession()?.layerState?.activeMixId;
    if (!changed && game.user.role === CONST.USER_ROLES.GAMEMASTER) {
      const results = await this._channelImport([], channel, playlist, null, null, folderId, media.path, null, media);
      if (results?.some?.(item => item.status === 'registered')) return results[0];
    }
    this._notify('warn', 'SOUNDSTAGE.YTRecover', media.path);
    return { itemId: input.url, status: 'failed', error: text('YTRecover') };
  }

  async _channelImport(files, channel, playlistId, assetId = null, url = null, folderId = null, path = null, targetGroup = null, media = null) {
    if (!this._canEdit()) return;
    if (this._importing) return this._notify('warn', 'SOUNDSTAGE.BusyImport');
    this._importing = true;
    const text = key => this._localize('SOUNDSTAGE.' + key);
    const boardId = this._currentBoardId();
    const importedEffects = [];
    const importedLayers = [];
    const importMixId = this._currentSession()?.layerState?.activeMixId;
    const folderMixes = [];
    const progress = this.element?.querySelector?.('[data-ss-progress]');
    const groups = new Map();
    const relative = file => file.relativePath || file.webkitRelativePath || file.name;
    for (const file of files) {
      const path = relative(file);
      const root = files !== this._retry && (channel === 'music' || channel === 'ambience' || (channel === 'sfx' && !targetGroup)) && path.includes('/') ? path.split('/')[0] : '';
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root).push(file);
    }
    if (assetId || url || path) groups.set('', []);
    let destination;
    try {
      const results = await this.soundstage.importManager.batch(async (manager, catalog) => {
        const all = [];
        let count = 0;
        for (const [root, items] of groups) {
          const folderLayers = {};
          const asMix = channel === 'ambience' && root && this.element?.ownerDocument?.defaultView?.confirm(text('FolderMix')+' '+root);
          let groupId = targetGroup;
          let id = root ? null : playlistId;
          let name = (root.trim() || 'Músicas avulsas').slice(0, 80);
          const find = n => Object.values(catalog.playlists).find(p => p.name?.toLowerCase() === n.toLowerCase());
          if (channel === 'music' && !id) {
            id = find(name)?.id;
            if (root && id) {
              const choice = await foundry.applications.api.DialogV2.wait({
                window: { title: text('Playlist') },
                content: '<p>' + foundry.utils.escapeHTML(name) + '</p>',
                buttons: ['CompleteList','CreateAnother','CancelImport'].map(action => ({
                  action, label: text(action), callback: () => action
                })), rejectClose: false
              });
              if (choice === 'CreateAnother') {
                id = null;
                let i = 2;
                const base = name.slice(0,70);
                while (find(name)) name = base + ' (' + i++ + ')';
              } else if (choice !== 'CompleteList') continue;
            }
          }
          if (id && !catalog.playlists[id]) throw new Error(text('MusicNoPlaylist'));
          if (root) items.sort((a,b) => relative(a).localeCompare(relative(b),'pt-BR',{numeric:true}));
          const opts = { categories: [channel], folderId };
          const valid = items.filter(file => {
            if (Object.hasOwn(CONST.AUDIO_FILE_EXTENSIONS, file.name.split('.').pop().toLowerCase())) return true;
            all.push({ itemId: relative(file), status:'failed', error:text('UnsupportedAudio') });
            return false;
          });
          const rows = assetId ? [{ assetId, itemId:assetId, status:'registered', existing:true }]
            : path ? [manager.registerPath(path, {...opts,media})]
            : url ? [await manager.importUrl(url, opts)]
            : valid.length ? await manager.importFiles(valid, folderId, { ...opts, progress: () => {
              if (progress) progress.textContent = ++count + '/' + files.length;
            } }) : [];
          const seen = new Set((catalog.playlists[id]?.entryOrder ?? []).map(e => catalog.playlistEntries[e]?.assetId));
          for (const row of rows) {
            all.push(row);
            if (row.status !== 'registered') continue;
            const asset = catalog.assets[row.assetId];
            if (!asset) throw new Error('Asset not found');
            asset.categories = [...new Set([...(asset.categories ?? []), channel])];
            if (channel === 'music') {
              if (!id) {
                const created = await manager.createPlaylist(name);
                if (!created.success) throw new Error(created.error);
                id = created.playlistId;
              }
              destination = id;
              if (seen.has(asset.id)) { row.skipped = true; continue; }
              seen.add(asset.id);
            }
            if (channel === 'sfx' && root && !groupId) {
              const label = root.trim().slice(0,40);
              const existing = Object.values(catalog.soundboards[boardId]?.groups ?? {}).find(g => g.name?.toLowerCase() === label.toLowerCase());
              const created = existing ? {success:true, groupId:existing.id} : await manager.createGroup(boardId,label);
              if (!created.success) throw new Error(created.error);
              groupId = created.groupId;
            }
            const link = channel === 'music' ? await manager.addPlaylistEntry(id, asset.id)
              : channel === 'sfx' ? await manager.addAssetToSoundboard(asset.id, {boardId, groupId})
              : await manager.createAmbientLayer(asset.id);
            if (!link.success) throw new Error(link.error);
            if (channel === 'sfx' && link.buttonId) importedEffects.push(catalog.sfxButtons[link.buttonId]);
            if (channel === 'ambience' && link.layerId) {
              if (asMix) folderLayers[link.layerId] = {layerId:link.layerId,active:false,gain:1};
              else importedLayers.push(link.layerId);
            }
            row.skipped = !!link.existing;
          }
          if (Object.keys(folderLayers).length) {
            let label = root.slice(0,75), index = 2;
            while (Object.values(catalog.ambientMixes).some(m=>m.name.toLowerCase()===label.toLowerCase())) label = root.slice(0,70)+' ('+(index++)+')';
            const created = await manager.createAmbientMix(label);
            if (!created.success) throw new Error(created.error);
            const saved = await manager.updateAmbientMix(created.mixId,{links:folderLayers});
            if (!saved.success) throw new Error(saved.error);
            folderMixes.push(label);
            if (!this._currentSession()?.layerState?.activeMixId) importedLayers.push(...Object.keys(folderLayers));
          }
        }
        return all;
      });
      if (importedLayers.length && importMixId === this._currentSession()?.layerState?.activeMixId) await this._includeLayers(importedLayers);
      for (const name of folderMixes) this._notify('info','SOUNDSTAGE.AmbienceMixCreated',name);
      if (destination) {
        this._editPlaylist = destination;
        if (this.rendered) this._saveLayout();
        this._musicSearch = '';
      }
      this._recordImportResults(results);
      const failed = new Set(results.filter(r => r.status === 'failed' && r.error !== text('UnsupportedAudio')).map(r => r.itemId));
      this._retry = groups.size > 1 ? [] : files.filter(f => failed.has(relative(f)));
      this._retryChannel = channel;
      this._retryFolder = folderId;
      this._retryGroup = targetGroup;
      this._retryPlaylist = destination || playlistId;
      if (!destination && [...groups.keys()].some(Boolean)) this._retry = [];
      const ok = results.filter(r => r.status === 'registered');
      if (ok.length) {
        if (this._libraryOpen) this._importChannel = channel;
        this._searchQuery = this._assetTagFilter = this._assetCategoryFilter = '';
        this._assetFavoritesOnly = false;
        this._folderFilter = folderId;
        if (channel === 'sfx') {
          for (const effect of importedEffects) this._collapsedGroups.delete(effect.groupId || '');
          this._revealEffect = importedEffects.find(e => e.groupId === targetGroup)?.id ?? importedEffects[0]?.id;
          this._buttonSearch = '';
          this._buttonFavoritesOnly = false;
        }
      }
      const counts = [['AddedCount', ok.filter(r => !r.skipped).length],
        ['SkippedCount', ok.filter(r => r.skipped).length], ['FailedCount', results.length - ok.length]];
      this._summary = '';
      if (results.length) this._notify(failed.size ? 'warn' : 'info','SOUNDSTAGE.ImportDone',
        counts.filter(([,count]) => count).map(([key,count]) => text(key) + ' ' + count).join(' · '));
      return results;
    } catch (error) {
      this._summary = text('ImportFailed') + ' ' + error.message;
      this._recordImportResults([{ itemId: channel, status: 'failed', error: error.message }]);
      this._notify('error','SOUNDSTAGE.ImportFailed',error.message);
    } finally {
      this._importing = false;
      if (progress) progress.textContent = '';
      if (this.rendered) this.render();
    }
  }

  async _importDroppedFiles(files, folderId, channel, playlistId) {
    if (!this._canEdit() || !files.length) return;
    const target = channel || this._importChannel || this._activeTab;
    const list = channel ? playlistId : target === 'music' ? this._activeMusicPlaylistId() : null;
    return this._channelImport(files, target, list, null, null, folderId);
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
    if (!this._canEdit()) return;
    const files = Array.from(input?.files ?? []);
    if (!files.length) return;
    input.value = "";
    return this._importDroppedFiles(files, this._folderFilter || null);
  }

  async _onImportFolder(event, input) {
    return this._onImportFiles(event, input);
  }

  /** Import an authorized direct audio URL or YouTube link into the library (R-06; no bypass of source permissions). */
  async _onImportUrl() {
    if (!game.user?.isGM || !this.element) return null;
    const input = this.element.querySelector('[data-ss-import-url]');
    const url = String(input?.value ?? '').trim();
    if (!url) return null;
    const channel = this._importChannel || this._activeTab;
    const playlistId = channel === 'music' ? this._activeMusicPlaylistId() : null;
    if (extractYoutubeVideoId(url)) {
      const result = await this._youtubeImport({ initialUrl: url, channel, playlistId, folderId: this._folderFilter });
      if (result?.status === 'registered') input.value = '';
      return result;
    }
    const rows = await this._channelImport([], channel, playlistId, null, url, this._folderFilter);
    if (rows?.[0]?.status === 'registered') input.value = '';
    return rows?.[0];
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
    if (!this._canEdit()) return;
    try {
      const result = await this.soundstage.importManager.addAssetToSoundboard(assetId, {
        boardId: this._currentBoardId(),
        groupId: null
      });
      if (result.success) {
        this._collapsedGroups.delete(this.soundstage.library.getButton(result.buttonId)?.groupId || '');
        this._revealEffect = result.buttonId;
        this._buttonSearch = '';
        this._buttonFavoritesOnly = false;
      }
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
      if (result?.success) this._failedEffects.delete(buttonId);
      else if (result?.error !== 'Permission denied') this._failedEffects.add(buttonId);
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

  async _onSfxSelect(event, buttonId, field) {
    if (!this._canEdit() || !buttonId) return;
    this._selectedButtonId = !field && this._selectedButtonId === buttonId ? null : buttonId;
    if (this.rendered) await this.render();
    if (field) {
      const input = this.element?.querySelector(`[data-ss-inspector-${field}]`);
      input?.focus();
      input?.select?.();
    }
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
      gain: Number(read('[data-ss-inspector-gain]') || 1),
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
    this._selectedButtonId = null;
    this._collapsedGroups.delete(groupId || '');
    this._revealEffect = buttonId;
    this._notify('info', 'SOUNDSTAGE.ButtonSaved');
    if (this.rendered) this.render();
    return result;
  }

  async _onSfxDelete(event, buttonId) {
    if (!this._canEdit() || !buttonId) return;
    if (event?.target && !this.element.ownerDocument.defaultView.confirm(this._localize('SOUNDSTAGE.DeleteButton') + '?')) return;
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
    this._fxScroll = 0;
    this._buttonFavoritesOnly = !this._buttonFavoritesOnly;
    if (this.rendered) this.render();
  }

  async _onGroupCreate() {
    if (!this._canEdit() || !this.element) return;
    const name = this.element.ownerDocument.defaultView.prompt(this._localize('SOUNDSTAGE.NewGroup'))?.trim();
    if (!name) return;
    this._buttonSearch = '';
    this._buttonFavoritesOnly = false;
    const result = await this.soundstage.importManager.createGroup(this._currentBoardId(), name);
    if (result.success) this._revealGroup = result.groupId;
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.GroupCreated', result.group?.name ?? name);
    if (this.rendered) this.render();
  }

  async _onGroupRename(event, groupId) {
    if (!this._canEdit() || !groupId || !this.element) return { success: false, error: 'Permission denied' };
    const group = this.soundstage.library.getGroupsForBoard(this._currentBoardId()).find(g => g.id === groupId);
    const name = this.element.ownerDocument.defaultView.prompt(this._localize('SOUNDSTAGE.GroupName'), group?.name)?.trim();
    if (!name) return;
    const result = await this.soundstage.importManager.renameGroup(this._currentBoardId(), groupId, name);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.SaveFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.GroupRenamed', result.group?.name ?? name);
    if (this.rendered) this.render();
    return result;
  }

  async _onGroupDelete(event, groupId) {
    if (!this._canEdit() || !groupId) return { success: false, error: 'Permission denied' };
    if (!this.element.ownerDocument.defaultView.confirm(this._localize('SOUNDSTAGE.RemoveGroupConfirm'))) return;
    this._collapsedGroups.delete('');
    const result = await this.soundstage.importManager.deleteGroup(this._currentBoardId(), groupId);
    if (!result?.success) this._notify('warn', 'SOUNDSTAGE.DeleteFailed', result?.error ?? '');
    else this._notify('info', 'SOUNDSTAGE.GroupDeleted');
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
      else {
        this._notify('info', 'SOUNDSTAGE.ImageUploaded');
        const field = input.closest?.('[data-inspector]')?.querySelector('[data-ss-inspector-image]');
        if (field) field.value = result.imagePath;
      }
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
    if (this._libraryOpen && tabId === this._activeTab) return this._onLibraryToggle();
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

  _ambientIds(state = this._currentSession()?.layerState ?? {}) {
    const catalog = this.soundstage.worldStore.getCatalog();
    const layers = catalog.ambientLayers ?? {};
    const ids = Object.keys(state).filter(id => Object.hasOwn(layers,id));
    if (catalog.ambientMixes?.[state.activeMixId]) return ids;
    const order = this._currentSession()?.ambientOrder ?? [];
    return [...new Set([...order.filter(id => Object.hasOwn(layers,id)), ...Object.keys(layers)])];
  }

  _ambientDirty(state = this._currentSession()?.layerState ?? {}) {
    const mix = state.activeMixId && this.soundstage.library?.getMix?.(state.activeMixId);
    if (!mix) return Object.values(state).some(entry => entry?.active || (entry?.gain ?? 1) !== 1);
    const saved = Object.keys(mix.links ?? {});
    const ids = this._ambientIds(state);
    return ids.length !== saved.length || ids.some((id,i) => id !== saved[i] ||
      Boolean(state[id]?.active) !== Boolean(mix.links[id]?.active) ||
      (state[id]?.gain ?? 1) !== (mix.links[id]?.gain ?? 1));
  }

  async _editAmbience(operation, ids = this._ambientIds()) {
    const mixId = this._currentSession()?.layerState?.activeMixId ?? null;
    if (operation === 'stop') await this.soundstage.ambienceManager?.stopPreview?.();
    const result = await this._submit({ type:'editAmbience',operation,ids,mixId });
    if (!result?.success) this._notify('warn','SOUNDSTAGE.AmbienceApplyFailed',result?.error);
    if (this.rendered) await this.render();
    return result;
  }

  async _includeLayers(ids) {
    if (!ids.length) return;
    this._revealLayer = ids[0];
    if (this._currentSession()?.layerState?.activeMixId) await this._editAmbience('add',[...new Set(ids)]);
  }

  _bindAmbience() {
    const panel = this.element.querySelector('[data-tab-panel=ambience]');
    if (!panel || this._activeTab !== 'ambience') return;
    const scroll = panel.querySelector('[data-amb-scroll]');
    scroll.scrollTop = this._ambScroll ?? 0;
    scroll.onscroll = () => { this._ambScroll = scroll.scrollTop; };
    if (this._revealLayer) {
      [...scroll.querySelectorAll('.ss-amb-row')].find(row => row.dataset.layerId === this._revealLayer)?.scrollIntoView({block:'nearest'});
      this._revealLayer = null;
    }
    if (!this._canEdit()) return;
    panel.addEventListener('keydown', event => {
      const open = panel.querySelector(':popover-open');
      if (event.key === 'Escape' && open) {
        event.stopPropagation();
        event.preventDefault();
        open.hidePopover();
      }
    });
    panel.querySelector('[data-amb-add]')?.addEventListener('change', event => {
      const id = event.target.value;
      if (!id) return;
      this._revealLayer = id;
      this._onAmbienceLinkToggle(event,id,true);
    });
    panel.querySelector('[data-amb-drop]').onclick = () => panel.querySelector('[data-amb-files]').click();
    panel.querySelector('.ss-amb-pick').oncontextmenu = event => {
      event.preventDefault();
      panel.querySelector('#ss-mixes').showPopover();
    };
    let source;
    for (const row of scroll.querySelectorAll('.ss-amb-row')) {
      row.ondragstart = event => {
        source = row.dataset.layerId;
        event.dataTransfer.setData('application/x-soundstage-layer',source);
        event.dataTransfer.effectAllowed = 'move';
      };
      row.ondragover = event => {
        if (!source) return;
        event.preventDefault();
        row.classList.add('ss-amb-target');
      };
      row.ondragleave = () => row.classList.remove('ss-amb-target');
      row.ondragend = () => { source = null; };
      row.ondrop = event => {
        row.classList.remove('ss-amb-target');
        if (!source) return;
        event.preventDefault();
        event.stopPropagation();
        const ids = this._ambientIds();
        const from = ids.indexOf(source), to = ids.indexOf(row.dataset.layerId);
        if (from < 0 || to < 0 || from === to) return;
        ids.splice(to,0,...ids.splice(from,1));
        this._editAmbience('order',ids);
      };
    }
  }

  async _onAmbienceEdit({layerId,field}) {
    if (!this._canEdit()) return;
    const layer = this.soundstage.library.getLayer(layerId);
    if (!layer) return;
    const manager = this.soundstage.importManager;
    const save = async patch => {
      const result = await manager.updateAmbientLayer(layerId,patch);
      if (!result.success) this._notify('warn','SOUNDSTAGE.SaveFailed',result.error);
      if (this.rendered) this.render();
    };
    const win = this.element.ownerDocument.defaultView;
    if (field === 'name') {
      const name = win.prompt(this._localize('SOUNDSTAGE.Rename'),layer.name)?.trim();
      if (name) await save({name});
    } else if (field === 'image') {
      new foundry.applications.apps.FilePicker.implementation({type:'image',callback:image=>save({image})}).render({force:true});
    } else if (field === 'color') {
      const input = this.element.ownerDocument.createElement('input');
      input.type = 'color';
      input.value = layer.color || '#39d6be';
      input.onchange = () => save({color:input.value});
      input.click();
    } else if (field === 'icon') {
      const icon = await foundry.applications.api.DialogV2.wait({
        window:{title:this._localize('SOUNDSTAGE.ChangeIcon')},
        buttons:['water','cloud-rain','bolt','wind','fire','crow','tree','moon'].map(name=>({
          action:name, label:name, icon:'fa-solid fa-'+name, callback:()=> 'fa-'+name
        })),rejectClose:false
      });
      if (typeof icon === 'string' && icon.startsWith('fa-')) await save({icon});
    } else if (field === 'copy') {
      const result = await manager.createAmbientLayer(layer.assetId,{name:layer.name.slice(0,76)+' (2)',duplicate:true});
      if (!result.success) return this._notify('warn','SOUNDSTAGE.SaveFailed',result.error);
      await this._includeLayers([result.layerId]);
      if (this.rendered) this.render();
    }
  }

  async _onAmbienceMixChange(mixId) {
    if (mixId && this._ambientDirty() && !this.element.ownerDocument.defaultView.confirm(this._localize('SOUNDSTAGE.DiscardAmbient'))) {
      if (this.rendered) this.render();
      return;
    }
    this._ambScroll = 0;
    if (!mixId) return this._editAmbience('free',[]);
    const result = await this._submit({ type:'applyMix',mixId,useFade:true });
    if (!result?.success) {
      this._notify('warn','SOUNDSTAGE.AmbienceApplyFailed',result?.error);
      if (this.rendered) this.render();
    }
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
    const dirty = this.element?.querySelector?.('[data-amb-dirty]');
    if (dirty) dirty.hidden = false;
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
    else {
      await this._includeLayers([result.layerId]);
      this._notify('info', 'SOUNDSTAGE.AmbientLayerAdded', result.layer?.name ?? '');
    }
    if (this.rendered) this.render();
  }

  async _onAmbienceLayerDelete(event, layerId) {
    if (!this._canEdit() || !layerId) return;
    const win = this.element.ownerDocument.defaultView;
    const refs = Object.values(this.soundstage.worldStore.getCatalog().ambientMixes ?? {}).filter(m => m.links?.[layerId]);
    if (refs.length) return win.alert(this._localize('SOUNDSTAGE.LayerUsed')+' '+refs.map(m=>m.name).join(', '));
    if (!win.confirm(this._localize('SOUNDSTAGE.DeleteAmbient'))) return;
    if (this._currentSession()?.layerState?.[layerId] && !(await this._editAmbience('remove',[layerId]))?.success) return;
    const result = await this.soundstage.importManager.removeAmbientLayer(layerId);
    if (!result?.success) this._notify('warn','SOUNDSTAGE.DeleteFailed',result?.error);
    else this._notify('info', 'SOUNDSTAGE.AmbienceLayerRemoved');
    if (this.rendered) this.render();
  }

  _ambientSnapshot() {
    const state = this._currentSession()?.layerState ?? {};
    const snapshot = {transitionMs:state.transitionMs ?? 1000};
    for (const id of this._ambientIds(state)) snapshot[id] = state[id] ?? {layerId:id,active:false,gain:1};
    return snapshot;
  }

  async _onAmbienceMixCreate(mode = 'empty') {
    if (!this._canEdit() || !this.element) return;
    const duplicate = mode === "duplicate";
    const mix = duplicate && this.soundstage.library.getMix(this._currentSession()?.layerState?.activeMixId);
    if (duplicate && !mix) return;
    const name = await foundry.applications.api.DialogV2.prompt({
      window: { title: this._localize('SOUNDSTAGE.NewMix') },
      content: '<label>' + this._localize('SOUNDSTAGE.MixName') +
        '<input type="text" name="ambientMixName" required autofocus></label>',
      render: (_event, dialog) => {
        if (mix) dialog.element.querySelector('input[name="ambientMixName"]').value = mix.name + ' (2)';
      },
      ok: {
        label: this._localize('SOUNDSTAGE.AddMix'),
        callback: (_event, button) => button.form.elements.ambientMixName.value.trim()
      },
      rejectClose: false
    });
    if (!name || !this._canEdit()) return;
    const snapshot = mode === 'snapshot' ? this._ambientSnapshot() : null;
    try {
      const result = await this.soundstage.importManager.batch(async manager => {
        const created = await manager.createAmbientMix(name);
        if (!created.success || mode === 'empty') return created;
        const saved = duplicate ? await manager.updateAmbientMix(created.mixId,{links:mix.links})
          : await manager.saveAmbientMix(created.mixId,snapshot);
        return saved.success ? created : saved;
      });
      if (!duplicate) {
        const applied = await this._submit({type:'applyMix',mixId:result.mixId,useFade:true});
        if (!applied?.success) this._notify('warn','SOUNDSTAGE.AmbienceApplyFailed',applied?.error);
      }
      this._notify('info','SOUNDSTAGE.AmbienceMixCreated',name);
    } catch (error) {
      this._notify('warn','SOUNDSTAGE.SaveFailed',error.message);
    }
    if (this.rendered) this.render();
  }

  async _onAmbienceMixRename() {
    if (!this._canEdit()) return;
    const mixId = this._currentSession()?.layerState?.activeMixId;
    if (!mixId) return;
    const name = this.element.ownerDocument.defaultView.prompt(this._localize('SOUNDSTAGE.MixName'),this.soundstage.library.getMix(mixId)?.name)?.trim();
    if (!name) return;
    const result = await this.soundstage.importManager.updateAmbientMix(mixId,{name});
    if (!result.success) this._notify('warn','SOUNDSTAGE.SaveFailed',result.error);
    if (this.rendered) this.render();
  }

  async _onAmbienceMixDelete() {
    if (!this._canEdit()) return;
    const mixId = this._currentSession()?.layerState?.activeMixId;
    if (!mixId || !this.element.ownerDocument.defaultView.confirm(this._localize('SOUNDSTAGE.RemoveAmbientMix'))) return;
    const result = await this.soundstage.importManager.deleteAmbientMix(mixId);
    if (!result?.success) this._notify('warn','SOUNDSTAGE.DeleteFailed',result?.error);
    else await this._editAmbience('free',[]);
  }

  async _onAmbienceMixSave() {
    if (!this._canEdit()) return { success:false, error:'Permission denied' };
    const mixId = this._currentSession()?.layerState?.activeMixId;
    if (!mixId) return this._onAmbienceMixCreate('snapshot');
    const mix = this.soundstage.library.getMix(mixId);
    if (!mix || !this.element.ownerDocument.defaultView.confirm(this._localize('SOUNDSTAGE.ReplaceAmbient')+' '+mix.name)) return;
    const snapshot = this._ambientSnapshot();
    const result = await this.soundstage.importManager.batch(manager => manager.saveAmbientMix(mixId,snapshot))
      .catch(error => ({success:false,error:error.message}));
    if (!result?.success) this._notify('warn','SOUNDSTAGE.SaveFailed',result?.error);
    else this._notify('info','SOUNDSTAGE.AmbienceMixSaved');
    if (this.rendered) this.render();
    return result;
  }

  async _onAmbienceLinkToggle(event, layerId, add) {
    if (!this._canEdit() || !layerId) return;
    return this._editAmbience(add?'add':'remove',[layerId]);
  }

  async _onLibraryToggle() {
    if (!this._canEdit()) return;
    this._libraryOpen = !this._libraryOpen;
    this._importChannel = this._activeTab;
    this._selectedAssetId = null;
    if (this.rendered) await this.render();
  }

  async _onPlayMusic() {
    if (!this._playingPlaylistId() && this._editPlaylist) {
      const first = this.soundstage.library.getPlaylistEntries(this._editPlaylist)[0];
      if (first) return this._onMusicPlayEntry(null, first.id, this._editPlaylist);
    }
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
    this._editPlaylist = playlistId;
    if (this.rendered) this._saveLayout();
    this._musicSearch = '';
    if (this.rendered) this.render();
  }

  async _onMusicPlayEntry(event, entryId, playlistId = null) {
    const targetPlaylist = playlistId || this._activeMusicPlaylistId();
    if (!targetPlaylist || !entryId) return;
    this._failedTrack = null;
    const result = await this._submit({ type: 'playMusicEntry', playlistId: targetPlaylist, entryId });
    if (result?.error === 'Playback failed' || result?.error === 'Asset not found') {
      this._failedTrack = entryId;
      if (this.rendered) this.render();
    }
    if (result?.success === false) this._notify('warn', 'SOUNDSTAGE.MusicFailed', result?.error ?? '');
  }

  async _onMusicEntryAdd(event, assetId) {
    if (!this._canEdit() || !assetId) return { success: false, error: 'Permission denied' };
    const playlistId = this._activeMusicPlaylistId();
    if (!playlistId) return this._channelImport([], 'music', null, assetId);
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
    try {
      const result = await this.soundstage.importManager.batch(manager => manager.createPlaylist(name));
      this._notify('info', 'SOUNDSTAGE.MusicPlaylistCreated', result.playlist.name);
      this._editPlaylist = result.playlistId;
      this._musicSearch = '';
      if (this.rendered) {
        this._saveLayout();
        return this.render({ force: true });
      }
    } catch (error) {
      this._notify('warn', 'SOUNDSTAGE.SaveFailed', error.message);
    }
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
    const playing = playlistId === this._playingPlaylistId();
    if (!this.element.ownerDocument.defaultView.confirm(this._localize(playing ? 'SOUNDSTAGE.StopDelete' : 'SOUNDSTAGE.DeletePlaylist'))) return;
    try {
      await this.soundstage.importManager.batch(manager => manager.deletePlaylist(playlistId));
    } catch (error) {
      return this._notify('warn', 'SOUNDSTAGE.DeleteFailed', error.message);
    }
    this._notify('info', 'SOUNDSTAGE.MusicPlaylistDeleted');
    const lists = this.soundstage.worldStore.getCatalog().playlists;
    this._editPlaylist = lists[this._playingPlaylistId()]?.id
      ?? Object.values(lists).sort((a, b) => a.name.localeCompare(b.name))[0]?.id ?? null;
    this._musicSearch = '';
    if (this.rendered) this._saveLayout();
    if (playing) await this._submit({ type: 'unloadMusic' });
    if (this.rendered) return this.render({ force: true });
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
      if (result.assetId) this._editPlaylist = result.assetId;
      if (this.rendered) this._saveLayout();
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
    clearInterval(this._musicClock);
    await super.close(options);
    if (this._unsubscribe) {
      this._unsubscribe();
      this._unsubscribe = null;
    }
  }
}

export default ConsoleUI;
