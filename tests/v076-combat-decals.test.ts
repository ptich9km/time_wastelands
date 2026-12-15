// v0.76: art 52 static combat decals are cut and wired into persistent battle
// impact marks. Every decal is a 64x64 RGBA PNG.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const DECALS = [
  'bullet_hole',
  'scorch_mark',
  'explosion_crater',
  'blood_splatter',
  'acid_splat',
  'burn_scorch',
  'shrapnel_scatter',
  'oil_spill',
  'footprint_mud',
  'slag_pile',
  'crack_web',
  'spore_dust',
];

function pngSize(file: string): { width: number; height: number } {
  const png = fs.readFileSync(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

describe('v0.76 combat decals', () => {
  it('ships every 64x64 decal from the atlas', () => {
    for (const decal of DECALS) {
      const file = path.join(ROOT, `client/assets/fx/decals/${decal}.png`);
      expect(fs.existsSync(file), decal).toBe(true);
      expect(pngSize(file), decal).toEqual({ width: 64, height: 64 });
    }
  });

  it('maps every weapon effect family to a decal and falls back for unknown kinds', () => {
    const effects = fs.readFileSync(
      path.join(ROOT, 'client/js/battle/weapon-effects.js'),
      'utf8',
    );
    for (const kind of [
      'bullet',
      'shotgun',
      'sniper',
      'gauss',
      'laser',
      'plasma',
      'flare',
      'rocket',
      'grenade',
      'melee',
    ]) {
      expect(effects, kind).toContain(`${kind}:`);
    }
    expect(effects).toContain('decalFor');
    expect(effects).toContain('blood_splatter');
    const renderer = fs.readFileSync(
      path.join(ROOT, 'client/js/battle/hex-render.js'),
      'utf8',
    );
    expect(renderer).toContain('/assets/fx/decals/');
    expect(renderer).toContain('decalFor(kind)');
    expect(renderer).toContain('fx-decal-');
    const css = fs.readFileSync(path.join(ROOT, 'client/css/battle.css'), 'utf8');
    expect(css).toMatch(
      /\.battle-decal-layer \.fx-impact \{[\s\S]*?animation: none;/,
    );
  });
});
