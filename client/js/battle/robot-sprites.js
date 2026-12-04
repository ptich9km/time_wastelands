// v0.8: minimal animated robot sprite clips. One 4x4 atlas per robot in
// art_extraction/22-robot-race.md; the static <robot>.png stays as fallback.

/** @typedef {'idle'|'walk'|'attack'|'death'} RobotClipName */

/** @type {Record<string, {clips: Record<RobotClipName, {frames: number, fps: number, loop: boolean}>}>} */
const ROBOTS = {
  robot_integral: {
    clips: {
      idle: { frames: 4, fps: 4, loop: true },
      walk: { frames: 4, fps: 8, loop: true },
      attack: { frames: 4, fps: 10, loop: false },
      death: { frames: 3, fps: 5, loop: false },
    },
  },
};

export function robotArt(id) {
  return ROBOTS[id] ?? null;
}

export function robotClip(id, name = 'idle') {
  const art = robotArt(id);
  return art?.clips[/** @type {RobotClipName} */ (name)] ?? art?.clips.idle ?? null;
}

export function robotFrameUrl(id, name, index) {
  const clip = robotClip(id, name);
  if (!clip) return null;
  const frame = ((Math.trunc(index) % clip.frames) + clip.frames) % clip.frames;
  return `/assets/mobs/${id}/${id}_${name}_${frame + 1}.png`;
}

export function robotClipPriority(name) {
  if (name === 'death') return 4;
  if (name === 'attack') return 3;
  if (name === 'walk') return 2;
  return 1;
}
