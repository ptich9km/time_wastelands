// @vitest-environment jsdom
// v1.47: clicking a token or a prop child element (shadow, HP bar, glow) must
// resolve to the parent data-hex, not only the exposed map polygon.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { hexRender } from '../client/js/battle/hex-render.js';

afterEach(() => {
  document.body.innerHTML = '';
});

function mob(overrides = {}) {
  return {
    id: 'mob_1',
    kind: 'mob',
    refId: 'pipe_rat',
    hp: 20,
    hpMax: 20,
    hex: { q: 2, r: 1 },
    position: 'stand',
    facing: 0,
    effects: [],
    equipment: { weaponId: null, armor: {} },
    ...overrides,
  };
}

describe('v1.47 hex click resolution', () => {
  it('maps clicks on token children to the token hex', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const onHexClick = vi.fn();
    const view = hexRender(container, {
      map: { width: 5, height: 5, obstacles: [] },
      participants: [mob()],
      seed: 'click-test',
      hexSize: 28,
      location: { id: 'ash_fields', type: 'waste' },
      onHexClick,
    });
    const token = container.querySelector('.participant[data-participant="mob_1"]');
    expect(token).toBeTruthy();
    expect(token.dataset.hex).toBe('2,1');

    const shadow = token.querySelector('.token-shadow');
    expect(shadow.hasAttribute('data-hex')).toBe(false);
    shadow.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onHexClick).toHaveBeenLastCalledWith({ q: 2, r: 1 }, expect.any(MouseEvent));

    const hpBg = token.querySelector('.hp-bg');
    hpBg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onHexClick).toHaveBeenCalledTimes(2);
    expect(onHexClick).toHaveBeenLastCalledWith({ q: 2, r: 1 }, expect.any(MouseEvent));
    view.destroy();
  });

  it('maps clicks on crate and forage glow children to their hex', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const onHexClick = vi.fn();
    const view = hexRender(container, {
      map: { width: 6, height: 5, obstacles: [] },
      participants: [mob({ id: 'player', kind: 'player', refId: '1', hex: { q: 0, r: 1 } })],
      crates: [{ id: 'crate_1', hex: { q: 3, r: 2 }, itemId: 'scrap_metal', qty: 1, opened: false }],
      forageables: [
        { id: 'forage_1', hex: { q: 4, r: 1 }, itemId: 'wild_mushroom', qty: 1, gathered: false },
      ],
      seed: 'click-prop-test',
      hexSize: 28,
      location: { id: 'ash_fields', type: 'waste' },
      onHexClick,
    });
    const crateGlow = container.querySelector('.battle-crate .battle-crate-glow');
    expect(crateGlow).toBeTruthy();
    crateGlow.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onHexClick).toHaveBeenLastCalledWith({ q: 3, r: 2 }, expect.any(MouseEvent));

    const forageGlow = container.querySelector('.battle-forage .battle-forage-glow');
    expect(forageGlow).toBeTruthy();
    forageGlow.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onHexClick).toHaveBeenLastCalledWith({ q: 4, r: 1 }, expect.any(MouseEvent));
    view.destroy();
  });
});
