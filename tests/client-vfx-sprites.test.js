// v0.37: the painted projectile atlas is cut into four 192x96 frames per
// family. Keep the runtime files and the renderer mapping in sync.

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  VFX_SPRITES,
  vfxFrameAt,
  vfxFrames,
} from '../client/js/battle/vfx-sprites.js';

const ROOT = path.resolve(__dirname, '..');
const FX = path.join(ROOT, 'client', 'assets', 'fx', 'projectiles');

function pngSize(file) {
  const data = fs.readFileSync(file);
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

describe('painted projectile atlas', () => {
  it('has four frames for rocket, laser, plasma and gauss', () => {
    for (const kind of ['rocket', 'laser', 'plasma', 'gauss']) {
      const frames = vfxFrames(kind);
      expect(frames, kind).toHaveLength(4);
      for (const url of frames) {
        const file = path.join(ROOT, 'client', url.replace(/^\//, ''));
        expect(fs.existsSync(file), url).toBe(true);
        expect(pngSize(file), url).toEqual({ width: 192, height: 96 });
      }
    }
    expect(vfxFrames('grenade')).toBeNull();
    expect(vfxFrames('bullet')).toBeNull();
  });

  it('picks a frame by flight progress and clamps at the ends', () => {
    const frames = VFX_SPRITES.rocket;
    expect(vfxFrameAt(frames, 0)).toBe(frames[0]);
    expect(vfxFrameAt(frames, 0.3)).toBe(frames[1]);
    expect(vfxFrameAt(frames, 0.6)).toBe(frames[2]);
    expect(vfxFrameAt(frames, 1)).toBe(frames[3]);
    expect(vfxFrameAt([], 0.5)).toBeNull();
  });
});
