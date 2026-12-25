/**
 * Soundstage Reboot Hardening (WBS-05.1) — Pure ES module.
 * - Atomic catalog registration + channel binding (sfx / ambience / music).
 * - Equal-power / linear crossfade envelopes (Playlist Plus).
 * - Compact Mini-Player view model.
 */

export const SUPPORTED_CHANNELS = Object.freeze(["sfx", "ambience", "music"]);

export function importAndBind({ catalog = {}, asset, channel, groupId = null, playlistId = null } = {}) {
  if (!SUPPORTED_CHANNELS.includes(channel)) {
    throw new Error(`INVALID_CHANNEL: '${channel}'`);
  }
  if (!asset || typeof asset.id !== "string" || !asset.id.trim() || typeof asset.locator !== "string" || !asset.locator.trim()) {
    throw new Error("INVALID_ASSET");
  }

  const next = structuredClone({
    assets: [],
    sfxButtons: [],
    ambienceLayers: [],
    musicPlaylists: [],
    ...catalog,
  });

  if (!next.assets.some((a) => a.id === asset.id)) {
    next.assets.push(structuredClone(asset));
  }

  if (channel === "sfx") {
    const exists = next.sfxButtons.some((b) => b.assetId === asset.id && (b.groupId ?? null) === (groupId ?? null));
    if (!exists) {
      next.sfxButtons.push({
        id: `sfx_${asset.id}`,
        assetId: asset.id,
        label: asset.name ?? asset.id,
        groupId: groupId ?? null,
        volume: 1,
      });
    }
  } else if (channel === "ambience") {
    const exists = next.ambienceLayers.some((l) => l.assetId === asset.id);
    if (!exists) {
      next.ambienceLayers.push({
        id: `amb_${asset.id}`,
        assetId: asset.id,
        label: asset.name ?? asset.id,
        loop: true,
        volume: 0.7,
      });
    }
  } else if (channel === "music") {
    const targetId = playlistId ?? "default";
    let playlist = next.musicPlaylists.find((p) => p.id === targetId);
    if (!playlist) {
      playlist = { id: targetId, name: targetId === "default" ? "Main Playlist" : targetId, tracks: [] };
      next.musicPlaylists.push(playlist);
    }
    if (!playlist.tracks.some((t) => t.assetId === asset.id)) {
      playlist.tracks.push({
        id: `trk_${asset.id}`,
        assetId: asset.id,
        label: asset.name ?? asset.id,
      });
    }
  }

  return next;
}

export function computeCrossfadeEnvelope({ durationMs = 2000, steps = 10, curve = "equal-power" } = {}) {
  const n = Math.max(2, Math.trunc(Number(steps) || 10));
  const dur = Math.max(0, Number(durationMs) || 0);
  const points = [];
  for (let i = 0; i < n; i++) {
    const ratio = i / (n - 1);
    const fadeOut = curve === "linear" ? 1 - ratio : Math.cos(ratio * (Math.PI / 2));
    const fadeIn = curve === "linear" ? ratio : Math.sin(ratio * (Math.PI / 2));
    points.push({
      t: Math.round(ratio * dur),
      fadeOut: Number(fadeOut.toFixed(4)),
      fadeIn: Number(fadeIn.toFixed(4)),
    });
  }
  return points;
}

export function buildMiniPlayerView({ music = null, ambience = [], sfx = [], mixer = {} } = {}) {
  return Object.freeze({
    activeTrack: music?.playing ? (music.title ?? music.assetId ?? "Playing") : null,
    isPlaying: Boolean(music?.playing),
    activeLayers: (Array.isArray(ambience) ? ambience : []).filter((l) => l?.playing).length,
    playingSfxCount: (Array.isArray(sfx) ? sfx : []).filter((v) => v?.playing).length,
    masterVolume: Number.isFinite(mixer.master) ? Math.min(1, Math.max(0, mixer.master)) : 1,
    muted: Boolean(mixer.muted),
  });
}
