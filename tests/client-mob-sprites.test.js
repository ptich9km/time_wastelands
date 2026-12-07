// @vitest-environment jsdom
// v0.21: every animated token must have exactly one animation image. A second
// static mob icon under it is what made pipe_rat/spore_youth look double-headed.

import { afterEach, describe, expect, it } from 'vitest';
import { hexRender } from '../client/js/battle/hex-render.js';
import { MOB_IDS } from '../client/js/battle/mob-sprites.js';
import { BOSS_IDS } from '../client/js/battle/boss-sprites.js';
import { ROBOT_IDS } from '../client/js/battle/robot-sprites.js';

afterEach(() => {
  document.body.innerHTML = '';
});

function mount(refId) {
  const root = document.createElement('div');
  document.body.append(root);
  const view = hexRender(root, {
    map: { width: 4, height: 3, obstacles: [] },
    participants: [{
      id: 'mob_1',
      kind: 'mob',
      refId,
      hp: 50,
      hpMax: 50,
      ap: 12,
      apMax: 12,
      hex: { q: 2, r: 1 },
      facing: 3,
      position: 'stand',
      mobNameKey: 'mob.pipe_rat.name',
    }],
    seed: 'animated-mob-test',
  });
  return { root, view };
}

describe('v0.21 animated token overlay', () => {
  it('draws one sprite and only a hidden fallback for every animated mob', () => {
    const ids = [...MOB_IDS, ...BOSS_IDS, ...ROBOT_IDS];
    expect(ids.length).toBeGreaterThan(30);

    for (const refId of ids) {
      const { root, view } = mount(refId);
      const group = root.querySelector('.participant.mob');
      const sprites = group.querySelectorAll('.mob-sprite, .boss-sprite');
      const icons = Array.from(group.querySelectorAll('.mob-icon'));

      expect(sprites.length, `${refId}: animation images`).toBe(1);
      expect(icons.length, `${refId}: static icons`).toBe(1);
      expect(
        icons[0].classList.contains('mob-animation-fallback') ||
          icons[0].classList.contains('boss-fallback') ||
          icons[0].classList.contains('robot-fallback'),
        `${refId}: unexpected generic icon`,
      ).toBe(true);
      expect(icons[0].style.display, `${refId}: fallback must be hidden`).toBe('none');
      expect(group.querySelector('.participant-label'), `${refId}: letter label`).toBeNull();

      view.destroy();
      root.remove();
    }
  });

  it('still draws the static icon for an unanimated mob', () => {
    const { root, view } = mount('stalker_ally');
    const group = root.querySelector('.participant.mob');
    const icons = group.querySelectorAll('.mob-icon');
    expect(icons.length).toBe(1);
    expect(icons[0].classList.contains('mob-animation-fallback')).toBe(false);
    expect(icons[0].style.display).toBe('');
    view.destroy();
    root.remove();
  });
});
