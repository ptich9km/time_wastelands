// v1.64: perk board art contract — five branch backdrops, sixteen icon tiles,
// colored taken icons and dimmed pending icons.

import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

function pngHeader(file) {
  const buf = readFileSync(file);
  expect(buf.subarray(1, 4).toString('ascii')).toBe('PNG');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    colorType: buf[25],
  };
}

describe('v1.64 perk board art', () => {
  it('ships five branch backdrops at 512x768', () => {
    for (const branch of ['combat', 'survival', 'social', 'military', 'psi']) {
      const file = path.join(ROOT, 'client/assets/perks', `bg_${branch}.png`);
      expect(existsSync(file), branch).toBe(true);
      const { width, height } = pngHeader(file);
      expect(width, branch).toBe(512);
      expect(height, branch).toBe(768);
    }
  });

  it('ships fifteen 64x64 RGBA perk icon tiles', () => {
    const names = [
      'crossed_swords', 'crosshair', 'burst', 'lightning',
      'shield', 'heart', 'coin', 'book',
      'rifle', 'axe', 'medkit', 'boot',
      'psi', 'backpack', 'pickaxe',
    ];
    for (const name of names) {
      const file = path.join(ROOT, 'client/assets/icons/perks', `${name}.png`);
      expect(existsSync(file), name).toBe(true);
      expect(pngHeader(file), name).toEqual({ width: 64, height: 64, colorType: 6 });
      expect(readFileSync(file).length, name).toBeGreaterThan(500);
    }
  });

  it('dims pending perk icons and colors taken ones in CSS', () => {
    const css = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
    expect(css).toMatch(/\.perks-screen \.perk-tree-frame \{[\s\S]*?var\(--perk-branch-bg/);
    expect(css).toMatch(/\.perks-screen \.perk-node-icon-img \{[\s\S]*?filter: grayscale/);
    expect(css).toMatch(/\.perks-screen \.perk-node\.taken \.perk-node-icon-img \{[\s\S]*?filter: none;/);
    expect(css).toMatch(/\.perks-screen \.perk-node\.locked \.perk-node-icon-img \{[\s\S]*?grayscale\(1\)/);
    expect(css).toMatch(/\.perks-screen \.perk-detail\[data-status='taken'\] \.perk-detail-icon-img \{[\s\S]*?filter: none;/);
    expect(css).toMatch(/\.perk-hover-tooltip\[data-status='taken'\] \.perk-tooltip-icon \{[\s\S]*?filter: none;/);
    expect(css).toMatch(/\.perks-screen\[data-branch='combat'\] \{[\s\S]*?--perk-accent: #e0784f;/);
  });
});
