// v0.37: one place that maps a weapon to its projectile/tracer profile.
// The battle renderer and the audio layer both use this so a rocket never
// borrows the machine-gun tracer or sound again.

/**
 * @typedef {object} EffectProfile
 * @property {number} duration
 * @property {number} arc
 * @property {boolean} explosive
 * @property {string} color
 * @property {string} label
 */

/**
 * @typedef {'bullet' | 'shotgun' | 'sniper' | 'gauss' | 'laser' | 'plasma' | 'flare' | 'rocket' | 'grenade' | 'molotov' | 'melee'} EffectKind
 */

/** @type {Record<EffectKind, EffectProfile>} */
export const EFFECT_PROFILES = {
  bullet: {
    duration: 150,
    arc: 0,
    explosive: false,
    color: '#ffd27a',
    label: 'bullet',
  },
  shotgun: {
    duration: 130,
    arc: 0,
    explosive: false,
    color: '#ffb45a',
    label: 'shotgun',
  },
  sniper: {
    duration: 180,
    arc: 0.02,
    explosive: false,
    color: '#ffe8a3',
    label: 'sniper',
  },
  gauss: {
    duration: 130,
    arc: 0,
    explosive: false,
    color: '#9fe8ff',
    label: 'gauss',
  },
  laser: {
    duration: 120,
    arc: 0,
    explosive: false,
    color: '#ff5a3c',
    label: 'laser',
  },
  plasma: {
    duration: 240,
    arc: 0.03,
    explosive: false,
    color: '#7dffb0',
    label: 'plasma',
  },
  flare: {
    duration: 300,
    arc: 0.12,
    explosive: true,
    color: '#ff9a3c',
    label: 'flare',
  },
  rocket: {
    duration: 430,
    arc: 0.06,
    explosive: true,
    color: '#ff8a3c',
    label: 'rocket',
  },
  grenade: {
    duration: 540,
    arc: 0.3,
    explosive: true,
    color: '#b8c46a',
    label: 'grenade',
  },
  molotov: {
    duration: 560,
    arc: 0.34,
    explosive: true,
    color: '#ff7a2a',
    label: 'molotov',
  },
  melee: {
    duration: 170,
    arc: 0,
    explosive: false,
    color: '#d8c9b0',
    label: 'melee',
  },
};

// v0.76: static ground decals (art 52) for persistent impact marks. The map
// renderer falls back to its procedural marks only when a kind has no decal.
/** @type {Record<string, string>} */
export const IMPACT_DECALS = {
  bullet: 'bullet_hole',
  shotgun: 'shrapnel_scatter',
  sniper: 'bullet_hole',
  gauss: 'crack_web',
  laser: 'burn_scorch',
  plasma: 'acid_splat',
  flare: 'scorch_mark',
  rocket: 'explosion_crater',
  grenade: 'slag_pile',
  molotov: 'burn_scorch',
  melee: 'blood_splatter',
};

/** @param {string} kind */
export function decalFor(kind) {
  return IMPACT_DECALS[kind] ?? null;
}

/**
 * `info` is `{ category, tags, id }` from the equipped weapon.
 * @param {{ category?: string, tags?: string[], id?: string } | null | undefined} info
 * @returns {EffectKind}
 */
export function weaponEffectKind(info) {
  if (!info) return 'bullet';
  const tags = Array.isArray(info.tags) ? info.tags : [];
  const category = info.category ?? '';
  if (tags.includes('launcher') || tags.includes('rocket')) return 'rocket';
  if (tags.includes('gauss')) return 'gauss';
  if (category === 'flare' || tags.includes('flare')) return 'flare';
  if (category === 'energy' || tags.includes('energy')) {
    return /plasma/i.test(info.id ?? '') ? 'plasma' : 'laser';
  }
  if (category === 'melee') return 'melee';
  if (tags.includes('shotgun')) return 'shotgun';
  if (category === 'sniper') return 'sniper';
  return 'bullet';
}

/**
 * @param {string} kind
 * @returns {EffectProfile}
 */
export function effectProfile(kind) {
  return EFFECT_PROFILES[/** @type {EffectKind} */ (kind)] ?? EFFECT_PROFILES.bullet;
}
