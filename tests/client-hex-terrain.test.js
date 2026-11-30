// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import { hexRender } from '../client/js/battle/hex-render.js';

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
