// @vitest-environment jsdom

// v0.5: the player animation atlas cut from import/animation_atlas_v0.3.0.png.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PLAYER_CLIP_NAMES,
  basePlayerClip,
  mirrorsFacing,
  playerClip,
  playerFrameUrl,
  playerSpriteDir,
} from '../client/js/battle/player-sprites.js';
import { hexRender } from '../client/js/battle/hex-render.js';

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

  it('maps clip indices, gender and stance to frames', () => {
    expect(playerFrameUrl('idle', 0)).toBe('/assets/player/player_idle_1.png');
    expect(playerFrameUrl('shootCrouch', 5)).toBe('/assets/player/player_shoot_crouch_6.png');
    expect(playerFrameUrl('walk', 6)).toBe('/assets/player/player_walk_1.png');
    expect(playerFrameUrl('idle', 0, playerSpriteDir('female'))).toBe(
      '/assets/player_female/player_idle_1.png',
    );
    expect(playerSpriteDir('male')).toBe('player');
    expect(playerSpriteDir('female')).toBe('player_female');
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
