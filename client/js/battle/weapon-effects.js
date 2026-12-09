// v0.37: one place that maps a weapon to its projectile/tracer profile.
// The battle renderer and the audio layer both use this so a rocket never
// borrows the machine-gun tracer or sound again.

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
  melee: {
    duration: 170,
    arc: 0,
    explosive: false,
    color: '#d8c9b0',
    label: 'melee',
  },
};

/** `info` is `{ category, tags, id }` from the equipped weapon. */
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

export function effectProfile(kind) {
  return EFFECT_PROFILES[kind] ?? EFFECT_PROFILES.bullet;
}
