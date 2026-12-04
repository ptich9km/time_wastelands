// @vitest-environment jsdom

// v0.8: first animated robot race (Integral, Arduino). The static icon is a
// fallback; the 15 runtime frames live in client/assets/mobs/<robot>/.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  robotArt,
  robotClip,
  robotClipPriority,
  robotFrameUrl,
} from '../client/js/battle/robot-sprites.js';
import { hexRender } from '../client/js/battle/hex-render.js';

const CLIPS = /** @type {const} */ (['idle', 'walk', 'attack', 'death']);
const ANIMATED_ROBOTS = [
  'robot_integral',
  'robot_arduino',
  'robot_stm32',
  'robot_orange_pi',
  'robot_raspberry_pi',
  'robot_repka_pi',
];

describe('robot animation sprites', () => {
  it('ships the clip frames and keeps the static fallback', () => {
    for (const robot of ANIMATED_ROBOTS) {
      expect(robotArt(robot)).toBeTruthy();
      for (const name of CLIPS) {
        const clip = robotClip(robot, name);
        expect(clip).toBeTruthy();
        for (let frame = 0; frame < clip.frames; frame += 1) {
          const url = robotFrameUrl(robot, name, frame);
          const file = path.resolve(url.replace(/^\//, 'client/'));
          expect(fs.existsSync(file), url).toBe(true);
          const png = fs.readFileSync(file);
          expect(png.subarray(1, 4).toString()).toBe('PNG');
          expect(png.readUInt32BE(16)).toBe(48);
          expect(png.readUInt32BE(20)).toBe(48);
        }
      }
      expect(fs.existsSync(`client/assets/mobs/${robot}.png`)).toBe(true);
    }
  });

  it('resolves clips by priority and renders the idle frame on the map', () => {
    expect(robotClipPriority('death')).toBeGreaterThan(robotClipPriority('attack'));
    expect(robotClipPriority('attack')).toBeGreaterThan(robotClipPriority('walk'));
    expect(robotClipPriority('walk')).toBeGreaterThan(robotClipPriority('idle'));

    const root = document.createElement('div');
    document.body.append(root);
    const view = hexRender(root, {
      map: { width: 4, height: 3, obstacles: [] },
      participants: [
        {
          id: 'mob_1',
          kind: 'mob',
          refId: 'robot_integral',
          hp: 20,
          hpMax: 20,
          hex: { q: 2, r: 1 },
          facing: 3,
        },
      ],
      seed: 'robot-test',
    });
    const image = root.querySelector('.robot-sprite');
    expect(image).toBeTruthy();
    expect(image.getAttribute('href')).toBe(
      '/assets/mobs/robot_integral/robot_integral_idle_1.png',
    );
    view.playRobotClip('mob_1', 'attack');
    expect(image.getAttribute('href')).toBe(
      '/assets/mobs/robot_integral/robot_integral_attack_1.png',
    );
    view.destroy();
    root.remove();
  });
});
