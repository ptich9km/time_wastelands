// v0.37: every weapon family has its own projectile/tracer profile. This is a
// pure mapping test; the SVG layer is covered by client-battle-effects.

import { describe, expect, it } from 'vitest';
import {
  effectProfile,
  weaponEffectKind,
} from '../client/js/battle/weapon-effects.js';

describe('weapon effect profiles', () => {
  it('separates launchers, Gauss, energy, plasma and flare', () => {
    expect(weaponEffectKind({ category: 'heavy', tags: ['launcher', 'rocket'] })).toBe('rocket');
    expect(weaponEffectKind({ category: 'sniper', tags: ['gauss'] })).toBe('gauss');
    expect(weaponEffectKind({ category: 'energy', tags: ['energy'] })).toBe('laser');
    expect(
      weaponEffectKind({ category: 'energy', tags: ['energy'], id: 'plasma_pistol' }),
    ).toBe('plasma');
    expect(weaponEffectKind({ category: 'flare', tags: ['flare'] })).toBe('flare');
    expect(weaponEffectKind({ category: 'melee', tags: [] })).toBe('melee');
    expect(weaponEffectKind({ category: 'medium', tags: ['shotgun'] })).toBe('shotgun');
    expect(weaponEffectKind({ category: 'sniper', tags: ['rifle'] })).toBe('sniper');
    expect(weaponEffectKind({ category: 'medium', tags: ['rifle'] })).toBe('bullet');
    expect(weaponEffectKind(null)).toBe('bullet');
  });

  it('gives explosive profiles a flight time and a blast flag', () => {
    for (const kind of ['rocket', 'grenade', 'flare']) {
      const profile = effectProfile(kind);
      expect(profile.explosive).toBe(true);
      expect(profile.duration).toBeGreaterThanOrEqual(300);
    }
    expect(effectProfile('bullet').explosive).toBe(false);
    expect(effectProfile('unknown')).toEqual(effectProfile('bullet'));
  });
});
