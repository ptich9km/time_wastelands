// @vitest-environment jsdom
// v0.56 L0: the battlefield atmosphere preset is a pure mapping. Explicit art
// weather wins over the terrain kind so a foggy ruin stays foggy.

import { describe, expect, it } from 'vitest';
import { atmosphereFor } from '../client/js/screens/battle-map.js';

describe('battle atmosphere preset', () => {
  it('prefers explicit location weather', () => {
    expect(atmosphereFor('dust', 'rain')).toBe('rain');
    expect(atmosphereFor('concrete', 'fog')).toBe('fog');
    expect(atmosphereFor('grass', 'spore_mist')).toBe('spore');
  });

  it('falls back to the terrain kind', () => {
    expect(atmosphereFor('ash')).toBe('ash');
    expect(atmosphereFor('dead_grass')).toBe('ash');
    expect(atmosphereFor('mine')).toBe('ash');
    expect(atmosphereFor('spore')).toBe('spore');
    expect(atmosphereFor('grass')).toBe('dust');
    expect(atmosphereFor('dust')).toBe('dust');
    expect(atmosphereFor('concrete')).toBe('dust');
  });

  it('has a preset for a missing location', () => {
    expect(atmosphereFor(null, undefined)).toBe('dust');
  });
});
