// v0.19: weapon SFX mapping (pure functions, no AudioContext required).

import { describe, expect, it } from 'vitest';
import { weaponFireSound, weaponReloadSound } from '../client/js/audio.js';

describe('weapon SFX mapping', () => {
  it('maps firearm categories and tags to samples', () => {
    expect(weaponFireSound({ category: 'light', tags: ['pistol'] })).toBe('pistol');
    expect(weaponFireSound({ category: 'medium', tags: ['rifle'] })).toBe('rifle');
    expect(weaponFireSound({ category: 'medium', tags: ['rifle'], id: 'm4a1' })).toBe('carbine');
    expect(weaponFireSound({ category: 'medium', tags: ['smg'] })).toBe('smg');
    expect(weaponFireSound({ category: 'medium', tags: ['shotgun'] })).toBe('shotgun');
    expect(weaponFireSound({ category: 'sniper', tags: ['rifle'] })).toBe('sniper');
    expect(weaponFireSound({ category: 'heavy', tags: ['machine_gun'] })).toBe('mg');
  });

  it('maps special weapons to their own synth profiles', () => {
    expect(weaponFireSound({ category: 'heavy', tags: ['launcher'] })).toBe('rocket');
    expect(weaponFireSound({ category: 'sniper', tags: ['gauss'] })).toBe('gauss');
    expect(weaponFireSound({ category: 'flare', tags: ['flare'] })).toBe('flare');
    expect(weaponFireSound({ category: 'energy', tags: ['energy'] })).toBe('laser');
    expect(
      weaponFireSound({ category: 'energy', tags: ['energy'], id: 'plasma_pistol' }),
    ).toBe('plasma');
    expect(weaponFireSound({ category: 'melee', tags: [] })).toBeNull();
    expect(weaponFireSound(null)).toBeNull();
  });

  it('maps reloads by class', () => {
    expect(weaponReloadSound({ category: 'light', tags: ['pistol'] })).toBe('reload_pistol');
    expect(weaponReloadSound({ category: 'medium', tags: ['rifle'] })).toBe('reload_rifle');
    expect(weaponReloadSound({ category: 'sniper', tags: ['sniper'] })).toBe('reload_rifle');
    expect(weaponReloadSound({ category: 'medium', tags: ['shotgun'] })).toBe('reload_shotgun');
    expect(weaponReloadSound({ category: 'heavy', tags: ['launcher'] })).toBe('reload_rifle');
    expect(weaponReloadSound({ category: 'energy', tags: ['energy'] })).toBe('reload_rifle');
    expect(weaponReloadSound({ category: 'melee', tags: [] })).toBeNull();
  });
});
