// v0.7: animated boss atlases cut from the 6x6 sheets described in
// art_extraction/19-boss-animation-atlas.md and the boss-tier half of
// art_extraction/24-mob-animation-atlases.md. Each boss owns six clips under
// client/assets/bosses/<mobId>/. The server is unchanged: the client reads the
// existing refId / bossPhase / log contract from battle state.
//
// The source art faces right, so west-facing tokens mirror the image. Golden
// and elite variants reuse the same frames with a CSS filter; no extra sheets.

/** @typedef {'idle'|'walk'|'attack'|'special'|'phase'|'death'} BossClipName */

/**
 * @typedef {Object} BossClip
 * @property {number} frames
 * @property {number} fps
 * @property {boolean} loop
 */

/**
 * @typedef {Object} BossArt
 * @property {string} dir
 * @property {number} scale
 * @property {Record<BossClipName, BossClip>} clips
 */

/** @type {BossClipName[]} */
export const BOSS_CLIP_NAMES = ['idle', 'walk', 'attack', 'special', 'phase', 'death'];

/** Highest clip wins when several triggers arrive in one state update. */
const CLIP_PRIORITY = /** @type {Record<BossClipName, number>} */ ({
  idle: 1,
  walk: 2,
  attack: 3,
  special: 4,
  phase: 5,
  death: 6,
});

/** @type {Record<BossClipName, {fps: number, loop: boolean}>} */
const CLIP_SPECS = {
  idle: { fps: 4, loop: true },
  walk: { fps: 8, loop: true },
  attack: { fps: 12, loop: false },
  special: { fps: 10, loop: false },
  phase: { fps: 6, loop: false },
  death: { fps: 8, loop: false },
};

/**
 * @param {number} frames
 * @param {number} deathFrames
 * @returns {Record<BossClipName, BossClip>}
 */
function makeClips(frames, deathFrames) {
  /** @type {Record<BossClipName, BossClip>} */
  const clips = /** @type {Record<BossClipName, BossClip>} */ ({});
  for (const name of BOSS_CLIP_NAMES) {
    clips[name] = { frames, ...CLIP_SPECS[name] };
  }
  // The generated sheets carry the model watermark on their last death panel.
  // Stop one frame earlier and hold that pose instead of showing "Qwen" in the
  // final battle frame.
  clips.death = { frames: deathFrames, ...CLIP_SPECS.death };
  return clips;
}

const SIX_FRAME_CLIPS = makeClips(6, 5);
// rat_elder was generated as a 5x6 sheet (30 panels, no sixth column). The
// user accepted five-frame clips for this boss rather than regenerating it.
const FIVE_FRAME_CLIPS = makeClips(5, 4);

/** @type {Record<string, BossArt>} */
const BOSSES = {
  rat_elder: {
    dir: 'bosses/rat_elder',
    scale: 1.35,
    clips: FIVE_FRAME_CLIPS,
  },
  spore_priest: {
    dir: 'bosses/spore_priest',
    scale: 1.4,
    clips: SIX_FRAME_CLIPS,
  },
  rust_hulk: {
    dir: 'bosses/rust_hulk',
    scale: 1.6,
    clips: SIX_FRAME_CLIPS,
  },
  bandit_leader: {
    dir: 'bosses/bandit_leader',
    scale: 1.5,
    clips: SIX_FRAME_CLIPS,
  },
  spore_titan: {
    dir: 'bosses/spore_titan',
    scale: 1.75,
    clips: SIX_FRAME_CLIPS,
  },
  bandit_warlord: {
    dir: 'bosses/bandit_warlord',
    scale: 1.55,
    clips: SIX_FRAME_CLIPS,
  },
  bandit_overlord: {
    dir: 'bosses/bandit_overlord',
    scale: 1.6,
    clips: SIX_FRAME_CLIPS,
  },
  bandit_apex: {
    dir: 'bosses/bandit_apex',
    scale: 1.7,
    clips: SIX_FRAME_CLIPS,
  },
  robot_titan: {
    dir: 'bosses/robot_titan',
    scale: 1.65,
    clips: SIX_FRAME_CLIPS,
  },
  robot_annihilator: {
    dir: 'bosses/robot_annihilator',
    scale: 1.7,
    clips: SIX_FRAME_CLIPS,
  },
  spore_leviathan: {
    dir: 'bosses/spore_leviathan',
    scale: 1.75,
    clips: SIX_FRAME_CLIPS,
  },
  spore_god: {
    dir: 'bosses/spore_god',
    scale: 1.85,
    clips: SIX_FRAME_CLIPS,
  },
  hive_matriarch: {
    dir: 'bosses/hive_matriarch',
    scale: 1.55,
    clips: SIX_FRAME_CLIPS,
  },
};

/** Every animated boss id, in manifest order. */
export const BOSS_IDS = Object.keys(BOSSES);

/**
 * Manifest entry for a mob, or null when the mob uses the static icon.
 * @param {string | undefined | null} mobId
 * @returns {BossArt | null}
 */
export function bossArt(mobId) {
  if (!mobId) return null;
  return BOSSES[mobId] ?? null;
}

/**
 * Frame URL. Indices wrap so a looping controller can pass any number.
 * @param {string | undefined | null} mobId
 * @param {string} clip
 * @param {number} index
 * @returns {string | null}
 */
export function bossFrameUrl(mobId, clip, index) {
  const art = bossArt(mobId);
  if (!art) return null;
  const def = art.clips[/** @type {BossClipName} */ (clip)];
  if (!def) return null;
  const frame = ((Math.trunc(index) % def.frames) + def.frames) % def.frames;
  return `/assets/${art.dir}/${mobId}_${clip}_${frame + 1}.png`;
}

/**
 * Visual multiplier applied to the hex size. Unknown mobs fall back to 1.
 * @param {string | undefined | null} mobId
 */
export function bossScale(mobId) {
  return bossArt(mobId)?.scale ?? 1;
}

/**
 * Clip description, or null when the mob or clip is unknown.
 * @param {string | undefined | null} mobId
 * @param {string} clip
 * @returns {BossClip | null}
 */
export function bossClip(mobId, clip) {
  const art = bossArt(mobId);
  if (!art) return null;
  return art.clips[/** @type {BossClipName} */ (clip)] ?? null;
}

/**
 * Priority helper used by the renderer so a death/phase/special trigger is not
 * overwritten by an attack or walk from the same update.
 * @param {string} clip
 */
export function bossClipPriority(clip) {
  return CLIP_PRIORITY[/** @type {BossClipName} */ (clip)] ?? 0;
}

/**
 * Map one fresh battle log entry to a boss clip. Attack covers hit/crit/miss
 * (shots and melee), special covers ability telegraphs and heals, phase covers
 * the "boss phase" system entry. Returns null for unrelated entries.
 * @param {{ type?: string, meta?: any }} entry
 * @returns {BossClipName | null}
 */
export function bossClipFromEntry(entry) {
  if (!entry) return null;
  if (entry.type === 'hit' || entry.type === 'crit' || entry.type === 'miss') return 'attack';
  if (entry.type === 'heal') return 'special';
  if (entry.type === 'info' && entry.meta?.abilityId) return 'special';
  if (entry.type === 'system' && entry.meta?.phase) return 'phase';
  return null;
}
