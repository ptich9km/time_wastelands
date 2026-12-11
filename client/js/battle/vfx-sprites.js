// v0.37: painted projectile frames from `import/VFX-atlas.png`.
// The sheet has four rows (rocket, laser, plasma, railgun), four frames each;
// `scripts/cut-vfx-atlas.py` cuts them to 192x96 transparent PNGs.
//
// The renderer still owns the flight path, the impact mark and the blast; this
// module only supplies the body frames. Weapons without a row (bullets, thrown
// grenades, flares, melee) stay procedural.

const BASE = '/assets/fx/projectiles';

/** @type {Record<string, string[]>} */
export const VFX_SPRITES = {
  // RPG/grenade-launcher rocket row.
  rocket: [`${BASE}/rocket_1.png`, `${BASE}/rocket_2.png`, `${BASE}/rocket_3.png`, `${BASE}/rocket_4.png`],
  laser: [`${BASE}/laser_1.png`, `${BASE}/laser_2.png`, `${BASE}/laser_3.png`, `${BASE}/laser_4.png`],
  plasma: [`${BASE}/plasma_1.png`, `${BASE}/plasma_2.png`, `${BASE}/plasma_3.png`, `${BASE}/plasma_4.png`],
  // The railgun row is mapped to the existing `gauss` weapon profile.
  gauss: [`${BASE}/railgun_1.png`, `${BASE}/railgun_2.png`, `${BASE}/railgun_3.png`, `${BASE}/railgun_4.png`],
};

const preloaded = new Set();

/**
 * Frame list for a projectile kind, or null when the kind stays procedural.
 * @param {string} kind
 * @returns {string[] | null}
 */
export function vfxFrames(kind) {
  return VFX_SPRITES[kind] ?? null;
}

/**
 * Pick a frame from 0..1 flight progress.
 * @param {string[] | null | undefined} frames
 * @param {number} progress
 * @returns {string | null}
 */
export function vfxFrameAt(frames, progress) {
  if (!Array.isArray(frames) || frames.length === 0) return null;
  const index = Math.min(
    frames.length - 1,
    Math.max(0, Math.floor(progress * frames.length)),
  );
  return frames[index];
}

/** Warm the browser cache once; a first shot must not flash a missing frame. */
export function preloadVfxSprites() {
  if (typeof Image === 'undefined') return;
  for (const frames of Object.values(VFX_SPRITES)) {
    for (const url of frames) {
      if (preloaded.has(url)) continue;
      preloaded.add(url);
      const image = new Image();
      image.src = url;
    }
  }
}
