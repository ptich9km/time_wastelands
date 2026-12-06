// v0.21: animated ordinary-mob atlases from art_extraction/24. Each mob owns
// four clips under client/assets/mobs/<mobId>/ and a static idle_1 fallback.
// The first batch is the generated set through bear_alpha; later mobs keep the
// old static icon/spriteId path until their sheets arrive.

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

/** @type {Record<string, MobAnimation>} */
const MOBS = {};

for (const id of [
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
]) {
  MOBS[id] = {
    clips: CLIPS,
    scale:
      id === 'bear_alpha' || id === 'dire_alpha'
        ? 1.25
        : id === 'robot_guardian'
          ? 1.2
          : DEFAULT_SCALE,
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
