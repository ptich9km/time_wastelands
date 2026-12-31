// @vitest-environment jsdom

// v0.5: the player animation atlas cut from import/animation_atlas_v0.3.0.png.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  PLAYER_CLIP_NAMES,
  basePlayerClip,
  mirrorsFacing,
  playerClip,
  playerFrameUrl,
  playerSpriteDir,
} from '../client/js/battle/player-sprites.js';
import { hexRender, HEX_Y_SCALE } from '../client/js/battle/hex-render.js';
import { hexToPixel } from '../client/js/battle/hex.js';

function screenPoint(hex, size = 28) {
  const point = hexToPixel(hex, size);
  return { x: point.x, y: point.y * HEX_Y_SCALE };
}

function mountPlayer(position = 'stand', gender = 'male') {
  const root = document.createElement('div');
  document.body.append(root);
  const view = hexRender(root, {
    map: { width: 4, height: 3, obstacles: [] },
    participants: [
      {
        id: 'player',
        kind: 'player',
        hp: 50,
        hpMax: 50,
        ap: 15,
        apMax: 15,
        hex: { q: 1, r: 1 },
        facing: 0,
        position,
        gender,
      },
    ],
    seed: 'battle-test',
  });
  return { root, view };
}

describe('player battle sprites', () => {
  it('ships six 128x128 frames for every clip in both atlases', () => {
    for (const directory of ['player', 'player_female']) {
      for (const name of PLAYER_CLIP_NAMES) {
        const clip = playerClip(name);
        expect(clip.frames).toBe(6);
        for (let frame = 0; frame < clip.frames; frame += 1) {
          const url = playerFrameUrl(name, frame, directory);
          const file = path.resolve(url.replace(/^\//, 'client/'));
          expect(fs.existsSync(file), url).toBe(true);
          const png = fs.readFileSync(file);
          expect(png.subarray(1, 4).toString()).toBe('PNG');
          expect(png.readUInt32BE(16)).toBe(128);
          expect(png.readUInt32BE(20)).toBe(128);
        }
      }
    }
  });

  it('ships the six armor-tier atlases used by the v0.6 sets', () => {
    for (const gender of ['male', 'female']) {
      for (const tier of ['light', 'medium', 'heavy']) {
        const directory = playerSpriteDir(gender, tier);
        for (const name of PLAYER_CLIP_NAMES) {
          const clip = playerClip(name);
          for (let frame = 0; frame < clip.frames; frame += 1) {
            const url = playerFrameUrl(name, frame, directory);
            const file = path.resolve(url.replace(/^\//, 'client/'));
            expect(fs.existsSync(file), url).toBe(true);
          }
        }
      }
    }
  });

  it('maps clip indices, gender and stance to frames', () => {
    expect(playerFrameUrl('idle', 0)).toBe('/assets/player/player_idle_1.png');
    expect(playerFrameUrl('shootCrouch', 5)).toBe('/assets/player/player_shoot_crouch_6.png');
    expect(playerFrameUrl('walk', 6)).toBe('/assets/player/player_walk_1.png');
    expect(playerFrameUrl('idle', 0, playerSpriteDir('female'))).toBe(
      '/assets/player_female/player_idle_1.png',
    );
    expect(playerSpriteDir('male')).toBe('player');
    expect(playerSpriteDir('female')).toBe('player_female');
    expect(playerSpriteDir('male', 'light')).toBe('player_male_light');
    expect(playerSpriteDir('female', 'heavy')).toBe('player_female_heavy');
    expect(playerSpriteDir('male', 'light', 'soviet')).toBe('player_soviet_light');
    expect(playerSpriteDir('female', 'heavy', 'china')).toBe('player_china_heavy');
    // Compact 5x4 faction bundle: 5-frame clips, death included.
    expect(playerFrameUrl('idle', 4, 'player_soviet_light')).toBe(
      '/assets/player_soviet_light/player_idle_5.png',
    );
    expect(playerFrameUrl('idle', 5, 'player_soviet_light')).toBe(
      '/assets/player_soviet_light/player_idle_1.png',
    );
    expect(playerFrameUrl('death', 4, 'player_soviet_light')).toBe(
      '/assets/player_soviet_light/player_death_5.png',
    );
    expect(playerFrameUrl('melee', 4, 'player_soviet_light')).toBe(
      '/assets/player_soviet_light/player_melee_5.png',
    );
    expect(playerFrameUrl('shootCrouch', 2, 'player_soviet_light')).toBe(
      '/assets/player_soviet_light/player_shoot_crouch_3.png',
    );
    // Row 5 frame 5 is the medkit-use pose.
    expect(playerFrameUrl('item', 0, 'player_soviet_light')).toBe(
      '/assets/player_soviet_light/player_melee_5.png',
    );
    expect(basePlayerClip('stand')).toBe('idle');
    expect(basePlayerClip('crouch')).toBe('crouch');
    expect(mirrorsFacing(0)).toBe(false);
    expect(mirrorsFacing(3)).toBe(true);
  });

  it('renders the idle frame instead of the old @ token', () => {
    const { root, view } = mountPlayer();
    const sprite = root.querySelector('.participant.player .player-sprite');
    expect(sprite).toBeTruthy();
    expect(sprite.getAttribute('href')).toBe('/assets/player/player_idle_1.png');
    expect(root.querySelector('.participant.player .participant-label')).toBeNull();
    view.destroy();
    root.remove();
  });

  it('renders the female atlas when the participant is female', () => {
    const { root, view } = mountPlayer('stand', 'female');
    const sprite = root.querySelector('.participant.player .player-sprite');
    expect(sprite.getAttribute('href')).toBe('/assets/player_female/player_idle_1.png');
    view.destroy();
    root.remove();
  });

  it('plays a one-shot action clip and mirrors left-facing frames', () => {
    const { root, view } = mountPlayer();
    view.playPlayerClip('shoot', -1);
    const sprite = root.querySelector('.participant.player .player-sprite');
    expect(sprite.getAttribute('href')).toBe('/assets/player/player_shoot_1.png');
    expect(sprite.getAttribute('transform')).toBe('scale(-1,1)');
    view.destroy();
    root.remove();
  });
});

function mountMob(overrides = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const view = hexRender(root, {
    map: { width: 4, height: 3, obstacles: [] },
    participants: [
      {
        id: 'mob_1',
        kind: 'mob',
        // A code-level patrol mob with no atlas: exercises the human/static
        // fallback, which is now the only path left for unanimated NPCs.
        refId: 'stalker_ally',
        hp: 40,
        hpMax: 40,
        ap: 12,
        apMax: 12,
        hex: { q: 2, r: 1 },
        facing: 3,
        position: 'stand',
        mobLevel: 2,
        mobNameKey: 'mob.pipe_rat.name',
        ...overrides,
      },
    ],
    seed: 'battle-test',
  });
  return { root, view };
}

describe('armor tier sprite atlases', () => {
  const TIERS = [
    'player_male_light',
    'player_male_medium',
    'player_male_heavy',
    'player_female_light',
    'player_female_medium',
    'player_female_heavy',
  ];

  it('ships 36 128x128 frames for every armor tier', () => {
    for (const directory of TIERS) {
      for (const name of PLAYER_CLIP_NAMES) {
        const clip = playerClip(name);
        for (let frame = 0; frame < clip.frames; frame += 1) {
          const url = playerFrameUrl(name, frame, directory);
          const file = path.resolve(url.replace(/^\//, 'client/'));
          expect(fs.existsSync(file), url).toBe(true);
          const png = fs.readFileSync(file);
          expect(png.subarray(1, 4).toString()).toBe('PNG');
          expect(png.readUInt32BE(16)).toBe(128);
          expect(png.readUInt32BE(20)).toBe(128);
        }
      }
    }
  });
});

describe('v1.04 faction skins are for patrols, not the player', () => {
  it('keeps the normal gender/class sheet for a player even with a factionId', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const view = hexRender(root, {
      map: { width: 4, height: 3, obstacles: [] },
      participants: [
        {
          id: 'player',
          kind: 'player',
          hp: 50,
          hpMax: 50,
          ap: 15,
          apMax: 15,
          hex: { q: 1, r: 1 },
          facing: 0,
          position: 'stand',
          gender: 'male',
          armorClass: 'light',
          factionId: 'soviet',
        },
      ],
      seed: 'player-skin-test',
    });
    const sprite = root.querySelector('.participant.player .player-sprite');
    expect(sprite).toBeTruthy();
    expect(sprite.getAttribute('href')).toBe('/assets/player_male_light/player_idle_1.png');
    view.destroy();
    root.remove();
  });

  it('uses the faction bundle for a human patrol NPC', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const view = hexRender(root, {
      map: { width: 4, height: 3, obstacles: [] },
      participants: [
        {
          id: 'player',
          kind: 'player',
          hp: 50,
          hpMax: 50,
          ap: 15,
          apMax: 15,
          hex: { q: 1, r: 1 },
          facing: 0,
          position: 'stand',
          gender: 'male',
        },
        {
          id: 'mob_1',
          kind: 'mob',
          refId: 'soviet_patrol',
          hp: 70,
          hpMax: 70,
          ap: 12,
          apMax: 12,
          hex: { q: 2, r: 1 },
          facing: 3,
          position: 'stand',
          mobLevel: 12,
          mobNameKey: 'mob.soviet_patrol.name',
          isHuman: true,
          factionId: 'soviet',
          armorClass: 'heavy',
        },
      ],
      seed: 'patrol-skin-test',
    });
    const npc = root.querySelector('.participant.mob .npc-sprite');
    expect(npc).toBeTruthy();
    expect(npc.getAttribute('href')).toBe(
      '/assets/player_soviet_heavy/player_idle_1.png',
    );
    view.destroy();
    root.remove();
  });
});

describe('player movement animation', () => {
  it('starts the token at the old hex instead of snapping to the new one', () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const root = document.createElement('div');
    document.body.append(root);
    const player = {
      id: 'player',
      kind: 'player',
      hp: 50,
      hpMax: 50,
      ap: 15,
      apMax: 15,
      hex: { q: 1, r: 1 },
      facing: 0,
      position: 'stand',
      gender: 'male',
    };
    const view = hexRender(root, {
      map: { width: 4, height: 3, obstacles: [] },
      participants: [player],
      seed: 'move-test',
    });
    const before = screenPoint({ q: 1, r: 1 }, 28);
    expect(root.querySelector('.participant.player').getAttribute('transform'))
      .toBe(`translate(${before.x},${before.y})`);

    view.update({ participants: [{ ...player, hex: { q: 2, r: 1 } }] });
    expect(raf).toHaveBeenCalled();
    // The new group is still visually at the old centre until the tween runs.
    expect(root.querySelector('.participant.player').getAttribute('transform'))
      .toBe(`translate(${before.x},${before.y})`);

    view.destroy();
    root.remove();
    vi.unstubAllGlobals();
  });

  it('keeps two player tokens on their own hexes and does not tween them between each other', () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const root = document.createElement('div');
    document.body.append(root);
    const host = {
      id: 'player',
      kind: 'player',
      refId: '1',
      hp: 50,
      hpMax: 50,
      ap: 15,
      apMax: 15,
      hex: { q: 1, r: 1 },
      facing: 0,
      position: 'stand',
      gender: 'female',
    };
    const joined = {
      id: 'player_2',
      kind: 'player',
      refId: '2',
      hp: 50,
      hpMax: 50,
      ap: 15,
      apMax: 15,
      hex: { q: 2, r: 2 },
      facing: 0,
      position: 'stand',
      gender: 'male',
    };
    const view = hexRender(root, {
      map: { width: 4, height: 3, obstacles: [] },
      participants: [host, joined],
      localPlayerId: 'player_2',
      seed: 'two-players-test',
    });
    const hostPoint = screenPoint({ q: 1, r: 1 }, 28);
    const joinedPoint = screenPoint({ q: 2, r: 2 }, 28);
    const hostEl = () => root.querySelector('[data-participant="player"]');
    const joinedEl = () => root.querySelector('[data-participant="player_2"]');
    expect(hostEl().getAttribute('transform')).toBe(`translate(${hostPoint.x},${hostPoint.y})`);
    expect(joinedEl().getAttribute('transform')).toBe(`translate(${joinedPoint.x},${joinedPoint.y})`);
    expect(raf).not.toHaveBeenCalled();

    // Only the joined player moves; her token starts at her own old hex and the
    // host token stays put (no cross-token tween).
    const movedJoined = { ...joined, hex: { q: 3, r: 2 } };
    view.update({ participants: [host, movedJoined] });
    expect(raf).toHaveBeenCalledTimes(1);
    expect(joinedEl().getAttribute('transform')).toBe(`translate(${joinedPoint.x},${joinedPoint.y})`);
    expect(hostEl().getAttribute('transform')).toBe(`translate(${hostPoint.x},${hostPoint.y})`);

    // A redraw without movement must not start any new tween on either token.
    view.update({ participants: [host, movedJoined] });
    expect(raf).toHaveBeenCalledTimes(1);

    // Local-player clips target the joined player token, not the host.
    view.playPlayerClip('shoot', -1);
    expect(joinedEl().querySelector('.player-sprite').getAttribute('href')).toBe(
      '/assets/player/player_shoot_1.png',
    );
    expect(hostEl().querySelector('.player-sprite').getAttribute('href')).toBe(
      '/assets/player_female/player_idle_1.png',
    );

    view.destroy();
    root.remove();
    vi.unstubAllGlobals();
  });
});

describe('NPC movement trail', () => {
  const baseMob = {
    id: 'mob_1',
    kind: 'mob',
    refId: 'stalker_ally',
    hp: 20,
    hpMax: 20,
    ap: 12,
    apMax: 12,
    hex: { q: 2, r: 1 },
    facing: 3,
    position: 'stand',
    mobLevel: 1,
    mobNameKey: 'mob.pipe_rat.name',
  };
  const path = [{ q: 2, r: 1 }, { q: 1, r: 1 }];

  function mountNpc(overrides = {}) {
    const root = document.createElement('div');
    document.body.append(root);
    const view = hexRender(root, {
      map: { width: 4, height: 3, obstacles: [] },
      participants: [{ ...baseMob, moveSeq: 1, movePath: path, ...overrides }],
      seed: 'npc-path-test',
    });
    return { root, view };
  }

  it('shows the trail and snaps a monster to the destination', () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const { root, view } = mountNpc();
    view.update({
      participants: [
        { ...baseMob, hex: { q: 1, r: 1 }, moveSeq: 2, movePath: path },
      ],
    });

    expect(root.querySelector('.npc-path')).toBeTruthy();
    const final = screenPoint({ q: 1, r: 1 }, 28);
    expect(root.querySelector('.participant.mob').getAttribute('transform'))
      .toBe(`translate(${final.x},${final.y})`);
    expect(raf).not.toHaveBeenCalled();

    view.destroy();
    root.remove();
    vi.unstubAllGlobals();
  });

  it('walks a humanoid along the trail with the player walk clip', () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const { root, view } = mountNpc({ isHuman: true, gender: 'female' });
    view.update({
      participants: [
        {
          ...baseMob,
          isHuman: true,
          gender: 'female',
          hex: { q: 1, r: 1 },
          moveSeq: 2,
          movePath: path,
        },
      ],
    });

    const group = root.querySelector('.participant.mob');
    const start = screenPoint({ q: 2, r: 1 }, 28);
    expect(group.getAttribute('transform')).toBe(`translate(${start.x},${start.y})`);
    expect(root.querySelector('.npc-path')).toBeTruthy();
    expect(raf).toHaveBeenCalled();
    expect(group.querySelector('.npc-sprite').getAttribute('href'))
      .toBe('/assets/player_female/player_idle_1.png');

    view.destroy();
    root.remove();
    vi.unstubAllGlobals();
  });
});

describe('human NPC battle sprites', () => {
  it('draws the player idle frame for a human mob instead of a letter', () => {
    const { root, view } = mountMob({ isHuman: true });
    const sprite = root.querySelector('.participant.mob .player-sprite');
    expect(sprite).toBeTruthy();
    expect(sprite.getAttribute('href')).toBe('/assets/player/player_idle_1.png');
    expect(sprite.getAttribute('transform')).toBe('scale(-1,1)');
    expect(root.querySelector('.participant-label')).toBeNull();
    expect(root.querySelector('.mob-icon')).toBeNull();
    view.destroy();
    root.remove();
  });

  it('uses the female atlas when a human mob carries a female gender', () => {
    const { root, view } = mountMob({ isHuman: true, gender: 'female', facing: 0 });
    const sprite = root.querySelector('.participant.mob .player-sprite');
    expect(sprite.getAttribute('href')).toBe('/assets/player_female/player_idle_1.png');
    expect(sprite.getAttribute('transform')).toBeNull();
    view.destroy();
    root.remove();
  });

  it('keeps the letter token for non-human mobs', () => {
    const { root, view } = mountMob({ isHuman: undefined, refId: 'stalker_ally' });
    expect(root.querySelector('.participant-label')).toBeTruthy();
    expect(root.querySelector('.player-sprite')).toBeNull();
    view.destroy();
    root.remove();
  });

  it('does not draw the static icon on top of an animated mob', () => {
    const { root, view } = mountMob({ isHuman: undefined, refId: 'pipe_rat' });
    const group = root.querySelector('.participant.mob');
    expect(group.querySelector('.mob-sprite')).toBeTruthy();
    expect(group.querySelector('.participant-label')).toBeNull();
    // Only the hidden animation fallback is allowed; a second visible mob icon
    // is the old double-draw that put an unmirrored sprite under the token.
    const icons = group.querySelectorAll('.mob-icon');
    expect(icons.length).toBe(1);
    expect(icons[0].classList.contains('mob-animation-fallback')).toBe(true);
    expect(icons[0].style.display).toBe('none');
    view.destroy();
    root.remove();
  });
});

describe('v1.99.7: player batch-walk route', () => {
  const basePlayer = {
    id: 'player',
    kind: 'player',
    hp: 50,
    hpMax: 50,
    ap: 15,
    apMax: 15,
    hex: { q: 2, r: 1 },
    facing: 0,
    position: 'stand',
    gender: 'male',
  };
  const path = [{ q: 2, r: 1 }, { q: 1, r: 1 }, { q: 0, r: 1 }];

  function mountWithRoute() {
    const root = document.createElement('div');
    document.body.append(root);
    const view = hexRender(root, {
      map: { width: 4, height: 3, obstacles: [] },
      participants: [{ ...basePlayer }],
      seed: 'player-route-test',
    });
    return { root, view };
  }

  it('replays a fresh movePath route with walk frames instead of snapping', () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.stubGlobal('setTimeout', vi.fn(() => 1));

    const { root, view } = mountWithRoute();
    view.update({
      participants: [
        { ...basePlayer, hex: { q: 0, r: 1 }, moveSeq: 1, movePath: path },
      ],
    });

    const group = root.querySelector('.participant.player');
    const start = screenPoint({ q: 2, r: 1 }, 28);
    // The route tween starts at the first route point, not at the destination.
    expect(group.getAttribute('transform')).toBe(`translate(${start.x},${start.y})`);
    expect(raf).toHaveBeenCalled();
    // The walk clip is armed on the anim controller until the tween ends.
    // Walk clip armed (a leftover anim tick may already have advanced it).
    expect(group.querySelector('.player-sprite').getAttribute('href'))
      .toMatch(/^\/assets\/player\/player_walk_\d+\.png$/);

    view.destroy();
    root.remove();
    vi.unstubAllGlobals();
  });
});
