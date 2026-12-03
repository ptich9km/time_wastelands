// v0.5: player battle sprite clips cut from the 6x6 animation atlases
// (art_extraction/06-battle-art-prompts.md, sections 11 and 11C). Every clip is
// a six-frame loop or one-shot strip stored in client/assets/player/ (male) and
// client/assets/player_female/ (female).

/** @typedef {'idle'|'walk'|'crouch'|'shoot'|'shootCrouch'|'melee'} PlayerClipName */

/** @type {Record<PlayerClipName, {file: string, frames: number, fps: number}>} */
const CLIPS = {
  idle: { file: 'player_idle', frames: 6, fps: 4 },
  walk: { file: 'player_walk', frames: 6, fps: 10 },
  crouch: { file: 'player_crouch', frames: 6, fps: 3 },
  shoot: { file: 'player_shoot', frames: 6, fps: 12 },
  shootCrouch: { file: 'player_shoot_crouch', frames: 6, fps: 12 },
  melee: { file: 'player_melee', frames: 6, fps: 12 },
};

/** @type {PlayerClipName[]} */
export const PLAYER_CLIP_NAMES = /** @type {PlayerClipName[]} */ (Object.keys(CLIPS));

// One token step takes this long; battle-map waits the same time before the
// next server move so a multi-hex path reads as walking, not teleporting.
export const PLAYER_MOVE_MS = 300;

/**
 * Uniform accessor for one animation clip.
 * @param {string} name
 */
export function playerClip(name) {
  return CLIPS[/** @type {PlayerClipName} */ (name)] ?? CLIPS.idle;
}

/**
 * Runtime sprite directory. Both atlases are cut with the same frame names.
 * v0.6: the three armor tiers use the six existing player_*_<tier> sheets.
 * @param {string | undefined | null} gender
 * @param {string | undefined | null} [armorClass]
 */
export function playerSpriteDir(gender, armorClass) {
  const tier = armorClass === 'light' || armorClass === 'medium' || armorClass === 'heavy'
    ? armorClass
    : null;
  if (tier) {
    return `player_${gender === 'female' ? 'female' : 'male'}_${tier}`;
  }
  return gender === 'female' ? 'player_female' : 'player';
}

/**
 * Frame image URL. Indices wrap, so a looping controller can pass any number.
 * @param {string} name
 * @param {number} index
 * @param {string} [directory] sprite directory from playerSpriteDir()
 */
export function playerFrameUrl(name, index, directory = 'player') {
  const clip = playerClip(name);
  const frame = ((Math.trunc(index) % clip.frames) + clip.frames) % clip.frames;
  return `/assets/${directory}/${clip.file}_${frame + 1}.png`;
}

/**
 * Standing still loops `idle`; the crouch stance uses the low idle loop.
 * @param {string | undefined | null} position
 */
export function basePlayerClip(position) {
  return position === 'crouch' ? 'crouch' : 'idle';
}

/**
 * The source art faces right. Facing indices are E, NE, NW, W, SW, SE, so the
 * western half of the ring is drawn mirrored.
 * @param {number | undefined | null} facing
 */
export function mirrorsFacing(facing) {
  return facing === 2 || facing === 3 || facing === 4;
}
