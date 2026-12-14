// v0.19: weapon SFX mapping (pure functions, no AudioContext required).

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  meleeImpactSound,
  weaponFireSound,
  weaponReloadSound,
} from '../client/js/audio.js';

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


describe('melee impact SFX mapping', () => {
  it('uses punches for beasts and blades, axes and hammers by weapon tags', () => {
    expect(meleeImpactSound(null, () => 0)).toBe('punch1');
    expect(meleeImpactSound({ category: 'melee', tags: ['blade'] }, () => 0.99)).toBe('punch4');
    expect(meleeImpactSound({ category: 'melee', tags: ['axe'] }, () => 0)).toBe('axe1');
    expect(meleeImpactSound({ category: 'melee', tags: ['axe'] }, () => 0.99)).toBe('axe4');
    expect(meleeImpactSound({ category: 'melee', tags: ['blunt'] }, () => 0)).toBe('hammer1');
    expect(meleeImpactSound({ category: 'melee', tags: ['blunt'] }, () => 0.99)).toBe('hammer3');
  });

  it('ships every runtime melee sample', () => {
    const dir = path.resolve(__dirname, '..', 'client', 'assets', 'audio', 'sfx', 'melee');
    for (const name of [
      'punch1', 'punch2', 'punch3', 'punch4',
      'axe1', 'axe2', 'axe3', 'axe4',
      'hammer1', 'hammer2', 'hammer3',
    ]) {
      const file = path.join(dir, `${name}.mp3`);
      expect(fs.existsSync(file), file).toBe(true);
      expect(fs.statSync(file).size, file).toBeGreaterThan(1_000);
    }
  });
});
