/**
 * Soundstage — Type Definitions
 * JSDoc type definitions for the module.
 * These serve as documentation and IDE support.
 */

/**
 * @typedef {Object} Catalog
 * @property {number} schemaVersion
 * @property {string} worldId
 * @property {number} revision
 * @property {Object<string, Folder>} folders
 * @property {Object<string, AudioAsset>} assets
 * @property {Object<string, Soundboard>} soundboards
 * @property {Object<string, SFXButton>} sfxButtons
 * @property {Object<string, AmbientLayer>} ambientLayers
 * @property {Object<string, AmbientMix>} ambientMixes
 * @property {Object<string, Playlist>} playlists
 * @property {Object<string, PlaylistEntry>} playlistEntries
 * @property {Object<string, Soundscape>} soundscapes
 * @property {Object<string, SceneLink>} sceneLinks
 * @property {Object<string, Automation>} automations
 * @property {Object<string, string[]>} tags
 */

/**
 * @typedef {Object} CatalogSchema
 * @property {number} schemaVersion
 * @property {string} worldId
 * @property {number} revision
 * @property {Object<string, Folder>} folders
 * @property {Object<string, AudioAsset>} assets
 * @property {Object<string, Soundboard>} soundboards
 * @property {Object<string, SFXButton>} sfxButtons
 * @property {Object<string, AmbientLayer>} ambientLayers
 * @property {Object<string, AmbientMix>} ambientMixes
 * @property {Object<string, Playlist>} playlists
 * @property {Object<string, PlaylistEntry>} playlistEntries
 * @property {Object<string, Soundscape>} soundscapes
 * @property {Object<string, SceneLink>} sceneLinks
 * @property {Object<string, Automation>} automations
 * @property {Object<string, string[]>} tags
 */

/**
 * @typedef {Object} Folder
 * @property {string} id
 * @property {string} name
 * @property {string|null} parentId
 * @property {number} sortOrder
 */

/**
 * @typedef {Object} AudioAsset
 * @property {string} id
 * @property {string} name
 * @property {string|null} folderId
 * @property {string[]} tags
 * @property {string[]} categories
 * @property {string} origin
 * @property {string} locator
 * @property {string} ownership
 * @property {number|null} duration
 * @property {string|null} format
 * @property {Object<string, any>} metadata
 */

/**
 * @typedef {Object} Soundboard
 * @property {string} id
 * @property {string} name
 * @property {string[]} buttonIds
 * @property {string[]} [groupOrder]
 * @property {Object<string, string[]>} groups
 */

/**
 * @typedef {Object} SFXButtonPresentation
 * @property {string|null} icon   Font Awesome icon name (fa-*)
 * @property {string|null} image  Path or URL for button image
 * @property {string|null} color  Hex color (#rrggbb)
 */

/**
 * @typedef {Object} SFXButton
 * @property {number} [gain] Linear gain (0–1), defaults to 1.
 * @property {string} id
 * @property {string} assetId
 * @property {string} label
 * @property {string|null} groupId
 * @property {SFXButtonPresentation|null} presentation
 */

/**
 * @typedef {Object} AmbientLayer
 * @property {string} [icon]
 * @property {string|null} [image]
 * @property {string} [color]
 * @property {string} id
 * @property {string} assetId
 * @property {string} name
 * @property {Object} loopParams
 */

/**
 * @typedef {Object} AmbientMix
 * @property {string} id
 * @property {string} name
 * @property {Object<string, {layerId: string, active: boolean, gain: number, fadeIn: number, fadeOut: number}>} links
 */

/**
 * @typedef {Object} Playlist
 * @property {string} id
 * @property {string} name
 * @property {string[]} entryOrder
 * @property {string|null} nativeSourceId
 */

/**
 * @typedef {Object} PlaylistEntry
 * @property {string} id
 * @property {string} assetId
 * @property {string} label
 */

/**
 * @typedef {Object} Soundscape
 * @property {string} id
 * @property {string} name
 * @property {Object} channels
 * @property {Object|null} combatConfig
 */

/**
 * @typedef {Object} SceneLink
 * @property {string} sceneId
 * @property {string} soundscapeId
 */

/**
 * @typedef {Object} Automation
 * @property {string} id
 * @property {boolean} enabled
 * @property {string} factType
 * @property {Object} contextSelector
 * @property {string} action
 * @property {string} targetId
 */

/**
 * @typedef {Object} PermissionPolicy
 * @property {number} revision
 * @property {Object<string, Object<string, string[]>>} rules
 */

/**
 * @typedef {Object} SessionState
 * @property {string} sessionId
 * @property {string} coordinatorId
 * @property {number} mandateRevision
 * @property {number} catalogRevision
 * @property {string} mode
 * @property {boolean} suspended
 * @property {boolean} musicOverride
 * @property {string|null} activeSceneId
 * @property {string|null} activeCombatId
 * @property {string|null} activeSoundscapeId
 * @property {Object} unsavedAdjustments
 * @property {Object} boardState
 * @property {Object} layerState
 * @property {Object} transportState
 * @property {Object} gmMixerState
 */

/**
 * @typedef {Object} VoiceState
 * @property {string} instanceId
 * @property {string} origin
 * @property {number} generation
 * @property {number} transitionVersion
 * @property {string} assetId
 * @property {Object} handle
 * @property {string} observedState
 * @property {string|null} error
 */

/**
 * @typedef {Object} PersonalMix
 * @property {number} master
 * @property {number} sfx
 * @property {number} ambience
 * @property {number} music
 * @property {boolean} muted
 */

/**
 * @typedef {Object} ImportResult
 * @property {string} itemId
 * @property {string} status
 * @property {string|null} assetId
 * @property {string|null} error
 */

// Export empty to make this a module
export {};