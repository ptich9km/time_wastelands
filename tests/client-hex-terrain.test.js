// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import { hexRender } from '../client/js/battle/hex-render.js';
import {
  battleBackgroundUrl,
  locationBackgroundUrl,
} from '../client/js/battle/backgrounds.js';

function mount(location) {
  const root = document.createElement('div');
  document.body.append(root);
  const view = hexRender(root, {
    map: { width: 4, height: 3, obstacles: [] },
    participants: [],
    location,
    seed: 'battle-test',
  });
  return { root, view };
}

describe('v0.5 hex terrain layer', () => {
  it('renders a background, grain pattern and per-hex terrain colors', () => {
    const { root } = mount({ id: 'pine_forest', type: 'waste', art: {} });
    expect(root.querySelector('.terrain-bg')).toBeTruthy();
    expect(root.querySelector('.terrain-grain')).toBeTruthy();
    expect(root.querySelector('pattern#terrain-grain')).toBeTruthy();
    const hexes = [...root.querySelectorAll('polygon.hex')];
    expect(hexes).toHaveLength(12);
    expect(hexes[0].style.getPropertyValue('--hex-fill')).toMatch(/^#[0-9a-f]{6}$/);
    root.remove();
  });

  it('adds a location background image when a background URL is supplied', () => {
    const root = document.createElement('div');
    document.body.append(root);
    hexRender(root, {
      map: { width: 3, height: 2, obstacles: [] },
      participants: [],
      location: { id: 'pine_forest', type: 'waste', art: {} },
      backgroundUrl: '/assets/battle-bg/pine_forest.png',
      seed: 'bg-test',
    });
    expect(root.querySelector('image.battle-bg')).toBeTruthy();
    root.remove();
  });

  it('draws the caravan truck on an interception battlefield', () => {
    const root = document.createElement('div');
    document.body.append(root);
    hexRender(root, {
      map: { width: 4, height: 3, obstacles: [] },
      participants: [],
      context: { caravanId: 7, locationId: 'ash_road' },
      location: { id: 'ash_road', type: 'road', art: {} },
      seed: 'caravan-test',
    });
    const truck = root.querySelector('image.caravan-truck');
    expect(truck).toBeTruthy();
    expect(truck.getAttribute('href')).toBe('/assets/repair/repair_caravan_truck.png');
    root.remove();
  });

  it('uses the dungeon id as-is, without a second dungeon_ prefix', () => {
    expect(battleBackgroundUrl('rotten_hollow', 'deep_mine_dungeon'))
      .toBe('/assets/battle-bg/deep_mine_dungeon.png');
    expect(battleBackgroundUrl('zarya')).toBe('/assets/battle-bg/zarya.png');
  });

  it('uses dedicated interactive views for city scenes', () => {
    expect(locationBackgroundUrl('zarya')).toBe('/assets/location-bg/zarya.png');
    expect(locationBackgroundUrl('ash_road')).toBe('/assets/location-bg/ash_road.png');
    expect(locationBackgroundUrl('pepel')).toBe('/assets/battle-bg/pepel.png');
    expect(locationBackgroundUrl('no_such_place')).toBeNull();
  });

  it('changes the palette when the battle location changes', () => {
    const forest = mount({ id: 'pine_forest', type: 'waste', art: {} });
    const mine = mount({ id: 'deep_mine', type: 'mine', art: {} });
    const forestBg = forest.root.querySelector('.terrain-bg');
    const mineBg = mine.root.querySelector('.terrain-bg');
    expect(forestBg.getAttribute('fill')).not.toBe(mineBg.getAttribute('fill'));
    forest.root.remove();
    mine.root.remove();
  });
});
