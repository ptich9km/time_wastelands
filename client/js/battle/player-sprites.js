// v0.5: player battle sprite clips cut from the 6x6 animation atlases
// (art_extraction/06-battle-art-prompts.md, sections 11 and 11C). Every clip is
// a six-frame loop or one-shot strip stored in client/assets/player/ (male) and
// client/assets/player_female/ (female).

/** @typedef {'idle'|'walk'|'crouch'|'shoot'|'shootCrouch'|'melee'|'death'} PlayerClipName */

/** @type {Record<Exclude<PlayerClipName, 'death'>, {file: string, frames: number, fps: number}>} */
const CLIPS = {
  idle: { file: 'player_idle', frames: 6, fps: 4 },
  walk: { file: 'player_walk', frames: 6, fps: 10 },
  crouch: { file: 'player_crouch', frames: 6, fps: 3 },
  shoot: { file: 'player_shoot', frames: 6, fps: 12 },
  shootCrouch: { file: 'player_shoot_crouch', frames: 6, fps: 12 },
  melee: { file: 'player_melee', frames: 6, fps: 12 },
};

/** @type {PlayerClipName[]} */
export const PLAYER_CLIP_NAMES = /** @type {PlayerClipName[]} */ ([
  'idle',
  'walk',
  'crouch',
  'shoot',
  'shootCrouch',
  'melee',
]);

/**
 * v1.04: compact faction bundle — 5 columns x 4 rows per faction/armor class
 * (20 frames: idle 5, walk 5, shoot 5, death 5). The legacy gender/class
 * sheets keep the older 6-clip 36-frame format.
 * @type {Record<PlayerClipName | 'item', {file: string, frames: number, fps: number, fixedFrame?: number}>}
 */
export const FACTION_CLIPS = {
  idle: { file: 'player_idle', frames: 5, fps: 4 },
  walk: { file: 'player_walk', frames: 5, fps: 10 },
  crouch: { file: 'player_crouch', frames: 5, fps: 3 },
  shoot: { file: 'player_shoot', frames: 5, fps: 12 },
  shootCrouch: { file: 'player_shoot_crouch', frames: 5, fps: 12 },
  melee: { file: 'player_melee', frames: 5, fps: 10 },
  death: { file: 'player_death', frames: 5, fps: 6 },
  // Row 5 frame 5: the medkit / consumable-use pose, held for one beat.
  item: { file: 'player_melee', frames: 1, fps: 2, fixedFrame: 5 },
};

/** Clips in the compact faction bundle (5 frames each, 5 columns x 6 rows). */
export const FACTION_CLIP_NAMES = [
  'idle',
  'walk',
  'shoot',
  'shootCrouch',
  'melee',
  'death',
];

// One token step takes this long; battle-map waits the same time before the
// next server move so a multi-hex path reads as walking, not teleporting.
export const PLAYER_MOVE_MS = 300;

/**
 * Uniform accessor for one animation clip.
 * @param {string} name
 */
export function playerClip(name) {
  const key = /** @type {Exclude<PlayerClipName, 'death'>} */ (
    name === 'death' ? 'idle' : name
  );
  return CLIPS[key] ?? CLIPS.idle;
}

/** Territorial factions with their own animated armor family (v1.04). */
export const PLAYER_FACTION_IDS = ['soviet', 'usa', 'europe', 'china'];

/**
 * Runtime sprite directory. Both atlases are cut with the same frame names.
 * v0.6: armor tiers use the player_<gender>_<tier> sheets.
 * v1.04: faction NPCs/patrols pass `factionId` and use the faction family
 * `player_<faction>_<tier>`. Player participants do not pass it, so the
 * player keeps the normal gender/armor-class sheets.
 * @param {string | undefined | null} gender
 * @param {string | undefined | null} [armorClass]
 * @param {string | undefined | null} [factionId]
 */
export function playerSpriteDir(gender, armorClass, factionId) {
  const tier = armorClass === 'light' || armorClass === 'medium' || armorClass === 'heavy'
    ? armorClass
    : null;
  if (tier) {
    if (factionId && PLAYER_FACTION_IDS.includes(factionId)) {
      return `player_${factionId}_${tier}`;
    }
    return `player_${gender === 'female' ? 'female' : 'male'}_${tier}`;
  }
  return gender === 'female' ? 'player_female' : 'player';
}

/**
 * True when the directory is one of the compact 5x4 faction armor bundles.
 * @param {string | undefined | null} directory
 */
export function isFactionSkinDir(directory) {
  return /^player_(soviet|usa|europe|china)_(light|medium|heavy)$/.test(directory ?? '');
}

/**
 * Resolves which directory and clip spec actually serve a clip request.
 * Faction bundles carry all clips at 5 frames each (5 columns x 6 rows:
 * idle, walk, shoot, shootCrouch, melee, death).
 * @param {string | undefined | null} directory
 * @param {string} name
 */
export function playerFrameSpec(directory, name) {
  const dir = directory ?? 'player';
  if (isFactionSkinDir(dir)) {
    const factionClip =
      FACTION_CLIPS[/** @type {keyof typeof FACTION_CLIPS} */ (name)] ?? FACTION_CLIPS.idle;
    return { dir, clip: factionClip };
  }
  if (name === 'item') return { dir, clip: playerClip('melee') };
  return { dir, clip: playerClip(name) };
}

/**
 * Clip spec (frames/fps/file) used for a clip in a given directory.
 * @param {string | undefined | null} directory
 * @param {string} name
 */
export function playerClipFor(directory, name) {
  return playerFrameSpec(directory, name).clip;
}

/**
 * True when the directory ships the 5-frame death clip (faction bundles).
 * @param {string | undefined | null} directory
 */
export function playerHasDeath(directory) {
  return isFactionSkinDir(directory);
}

/**
 * Frame image URL. Indices wrap, so a looping controller can pass any number.
 * @param {string} name
 * @param {number} index
 * @param {string} [directory] sprite directory from playerSpriteDir()
 */
export function playerFrameUrl(name, index, directory = 'player') {
  const spec = playerFrameSpec(directory, name);
  const fixed = 'fixedFrame' in spec.clip ? spec.clip.fixedFrame : undefined;
  if (fixed !== undefined) {
    return `/assets/${spec.dir}/${spec.clip.file}_${fixed}.png`;
  }
  const frame = ((Math.trunc(index) % spec.clip.frames) + spec.clip.frames) % spec.clip.frames;
  return `/assets/${spec.dir}/${spec.clip.file}_${frame + 1}.png`;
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
