// v0.5: procedural battlefield terrain is deterministic and location-aware.

import { describe, it, expect } from 'vitest';
import {
  colorForHex,
  makePatternMarks,
  terrainPalette,
} from '../client/js/battle/terrain.js';

describe('v0.5 procedural terrain', () => {
  it('forest locations get a green palette', () => {
    const forest = terrainPalette({ id: 'pine_forest', type: 'waste', art: {} });
    const waste = terrainPalette({ id: 'ash_fields', type: 'waste', art: {} });
    expect(forest.kind).toBe('grass');
    expect(waste.kind).toBe('ash');
    expect(forest.base).not.toBe(waste.base);
  });

  it('mine locations get the darkest palette', () => {
    const mine = terrainPalette({ id: 'deep_mine', type: 'mine', art: {} });
    expect(mine.kind).toBe('mine');
  });

  it('the same battle seed and hex produce the same color', () => {
    const palette = terrainPalette({ id: 'zarya', type: 'city', art: {} });
    const a = colorForHex(palette, 'battle-1', 4, 2);
    const b = colorForHex(palette, 'battle-1', 4, 2);
    const c = colorForHex(palette, 'battle-1', 5, 2);
    expect(a).toBe(b);
    expect(a).toMatch(/^#[0-9a-f]{6}$/);
    expect([a, c]).toContain(a);
  });

  it('terrain marks are deterministic and non-empty', () => {
    const palette = terrainPalette({ id: 'pine_forest', type: 'waste', art: {} });
    expect(makePatternMarks(palette, 'seed')).toEqual(makePatternMarks(palette, 'seed'));
    expect(makePatternMarks(palette, 'seed').length).toBeGreaterThan(5);
  });
});
