// v0.21: animated ordinary-mob atlases. Each mob owns four clips under
// client/assets/mobs/<mobId>/ and a static idle_1 fallback. The level 1-6 base
// roster and the level 9-25 mobs from art_extraction/24 are both wired here;
// boss-tier mobs use boss-sprites.js.

/** @typedef {'idle'|'walk'|'attack'|'death'} MobClipName */

/**
 * @typedef {Object} MobClip
 * @property {number} frames
 * @property {number} fps
 * @property {boolean} loop
 */

/**
 * @typedef {Object} MobAnimation
 * @property {Record<MobClipName, MobClip>} clips
 * @property {number} scale
 */

/** @type {MobClipName[]} */
export const MOB_CLIP_NAMES = ['idle', 'walk', 'attack', 'death'];

const CLIP_PRIORITY = /** @type {Record<MobClipName, number>} */ ({
  idle: 1,
  walk: 2,
  attack: 3,
  death: 4,
});

const CLIP_SPECS = /** @type {Record<MobClipName, {fps: number, loop: boolean}>} */ ({
  idle: { fps: 4, loop: true },
  walk: { fps: 8, loop: true },
  attack: { fps: 12, loop: false },
  death: { fps: 6, loop: false },
});

/** @type {Record<MobClipName, MobClip>} */
const CLIPS = {
  idle: { frames: 4, ...CLIP_SPECS.idle },
  walk: { frames: 4, ...CLIP_SPECS.walk },
  attack: { frames: 4, ...CLIP_SPECS.attack },
  death: { frames: 3, ...CLIP_SPECS.death },
};

const DEFAULT_SCALE = 1.15;

/** Per-mob token multiplier; unlisted mobs use DEFAULT_SCALE. */
const MOB_SCALES = /** @type {Record<string, number>} */ ({
  ash_dog: 1.1,
  pipe_rat: 1.1,
  cave_bat: 1.1,
  bandit_brute: 1.2,
  marauder: 1.2,
  mutated_bear: 1.25,
  spore_brute: 1.25,
  bear_alpha: 1.25,
  dire_alpha: 1.25,
  robot_guardian: 1.2,
  robot_war_machine: 1.3,
  cinder_dog: 1.1,
  steel_ripper: 1.15,
  spore_stalker: 1.2,
  rust_titan: 1.3,
  plague_wraith: 1.2,
  rad_slug: 1.1,
  tunnel_worm: 1.2,
  scrap_drone: 1.0,
  ghoul_stalker: 1.15,
});

/** @type {Record<string, MobAnimation>} */
const MOBS = {};

for (const id of [
  'ash_dog',
  'pipe_rat',
  'bandit_scout',
  'rust_digger',
  'spore_youth',
  'bandit_shooter',
  'rot_walker',
  'bandit_brute',
  'cave_bat',
  'gray_widow',
  'marauder',
  'spore_hound',
  'spore_shooter',
  'cultist',
  'plague_hound',
  'spore_shaman',
  'spore_wolf',
  'mutated_bear',
  'spore_brute',
  'bandit_veteran',
  'bandit_marksman',
  'spore_horror',
  'spore_reaper',
  'spore_colossus',
  'dire_wolf',
  'mutant_wolf',
  'bear_alpha',
  'dire_alpha',
  'robot_guardian',
  'robot_war_machine',
  'cinder_dog',
  'steel_ripper',
  'spore_stalker',
  'rust_titan',
  'plague_wraith',
  'rad_slug',
  'tunnel_worm',
  'scrap_drone',
  'ghoul_stalker',
]) {
  MOBS[id] = {
    clips: CLIPS,
    scale: MOB_SCALES[id] ?? DEFAULT_SCALE,
  };
}

/** Every animated ordinary mob id, in manifest order. */
export const MOB_IDS = Object.keys(MOBS);

/**
 * Manifest entry for a mob, or null when it still uses the static icon.
 * @param {string | undefined | null} mobId
 * @returns {MobAnimation | null}
 */
export function mobArt(mobId) {
  if (!mobId) return null;
  return MOBS[mobId] ?? null;
}

/**
 * @param {string | undefined | null} mobId
 * @param {string} name
 * @returns {MobClip | null}
 */
export function mobClip(mobId, name = 'idle') {
  const art = mobArt(mobId);
  if (!art) return null;
  return art.clips[/** @type {MobClipName} */ (name)] ?? art.clips.idle;
}

/**
 * Frame URL. Indices wrap so a looping controller can pass any number.
 * @param {string | undefined | null} mobId
 * @param {string} name
 * @param {number} index
 * @returns {string | null}
 */
export function mobFrameUrl(mobId, name, index) {
  const clip = mobClip(mobId, name);
  if (!clip || !mobArt(mobId)) return null;
  const frame = ((Math.trunc(index) % clip.frames) + clip.frames) % clip.frames;
  return `/assets/mobs/${mobId}/${mobId}_${name}_${frame + 1}.png`;
}

/**
 * Priority helper used by the renderer so death/attack is not overwritten by
 * an idle or walk from the same state update.
 * @param {string} name
 */
export function mobClipPriority(name) {
  return CLIP_PRIORITY[/** @type {MobClipName} */ (name)] ?? 0;
}

/**
 * Map one fresh battle log entry to an animated mob clip.
 * @param {{ type?: string }} entry
 * @returns {MobClipName | null}
 */
export function mobClipFromEntry(entry) {
  if (!entry) return null;
  if (entry.type === 'hit' || entry.type === 'crit' || entry.type === 'miss') return 'attack';
  return null;
}
