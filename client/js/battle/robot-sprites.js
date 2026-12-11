// v0.8: minimal animated robot sprite clips. One 4x4 atlas per robot in
// art_extraction/22-robot-race.md; the static <robot>.png stays as fallback.

/** @typedef {'idle'|'walk'|'attack'|'death'} RobotClipName */
/** @typedef {{frames: number, fps: number, loop: boolean}} RobotClip */
/** @typedef {{clips: Record<RobotClipName, RobotClip>}} RobotArt */

/** @type {Record<string, RobotArt>} */
const ROBOTS = {
  robot_integral: {
    clips: {
      idle: { frames: 4, fps: 4, loop: true },
      walk: { frames: 4, fps: 8, loop: true },
      attack: { frames: 4, fps: 10, loop: false },
      death: { frames: 3, fps: 5, loop: false },
    },
  },
  robot_arduino: {
    clips: {
      idle: { frames: 4, fps: 6, loop: true },
      walk: { frames: 4, fps: 10, loop: true },
      attack: { frames: 4, fps: 12, loop: false },
      death: { frames: 3, fps: 7, loop: false },
    },
  },
  robot_stm32: {
    clips: {
      idle: { frames: 4, fps: 4, loop: true },
      walk: { frames: 4, fps: 7, loop: true },
      attack: { frames: 4, fps: 9, loop: false },
      death: { frames: 3, fps: 5, loop: false },
    },
  },
  robot_orange_pi: {
    clips: {
      idle: { frames: 4, fps: 4, loop: true },
      walk: { frames: 4, fps: 6, loop: true },
      attack: { frames: 4, fps: 8, loop: false },
      death: { frames: 3, fps: 5, loop: false },
    },
  },
  robot_raspberry_pi: {
    clips: {
      idle: { frames: 4, fps: 4, loop: true },
      walk: { frames: 4, fps: 5, loop: true },
      attack: { frames: 4, fps: 7, loop: false },
      death: { frames: 3, fps: 5, loop: false },
    },
  },
  robot_repka_pi: {
    clips: {
      idle: { frames: 4, fps: 4, loop: true },
      walk: { frames: 4, fps: 5, loop: true },
      attack: { frames: 4, fps: 8, loop: false },
      death: { frames: 3, fps: 4, loop: false },
    },
  },
};

/** Every animated robot id, in manifest order. */
export const ROBOT_IDS = Object.keys(ROBOTS);

/**
 * @param {string} id
 * @returns {RobotArt | null}
 */
export function robotArt(id) {
  return ROBOTS[id] ?? null;
}

/**
 * Clip names come from runtime state, so an unknown name simply misses the
 * manifest and falls back to idle.
 * @param {string} id
 * @param {string} [name]
 * @returns {RobotClip | null}
 */
export function robotClip(id, name = 'idle') {
  const art = robotArt(id);
  return art?.clips[/** @type {RobotClipName} */ (name)] ?? art?.clips.idle ?? null;
}

/**
 * Clip names arrive from the renderer as plain strings (state values), so this
 * entry point accepts any string and narrows it for the manifest lookup.
 * @param {string} id
 * @param {string} name
 * @param {number} index
 * @returns {string | null}
 */
export function robotFrameUrl(id, name, index) {
  const clip = robotClip(id, /** @type {RobotClipName} */ (name));
  if (!clip) return null;
  const frame = ((Math.trunc(index) % clip.frames) + clip.frames) % clip.frames;
  return `/assets/mobs/${id}/${id}_${name}_${frame + 1}.png`;
}

/**
 * @param {string} name
 * @returns {number}
 */
export function robotClipPriority(name) {
  if (name === 'death') return 4;
  if (name === 'attack') return 3;
  if (name === 'walk') return 2;
  return 1;
}
