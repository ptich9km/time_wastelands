// Art 31: the workshop background and its three tab icons must ship as real
// files, and the sprite contract (32x32 RGBA icons, 1920x1080 opaque backdrop)
// is what the CSS layer and craft.js rely on.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const read = (url) => fs.readFileSync(path.join(ROOT, url));

/** Width, height and PNG colour type straight from the file headers. */
function pngHeader(png) {
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    depth: png[24],
    colorType: png[25],
  };
}

describe('workshop art', () => {
  it('ships the three tab icons as 32x32 RGBA sprites', () => {
    for (const id of ['craft', 'upgrades', 'training']) {
      const url = `client/assets/icons/ui/craft_tab_${id}.png`;
      const header = pngHeader(read(url));
      expect(header, url).toMatchObject({ width: 32, height: 32, colorType: 6 });
    }
  });

  it('ships the workshop background as a 1920x1080 opaque PNG', () => {
    const header = pngHeader(read('client/assets/craft/workshop_bg.png'));
    // colorType 2 = truecolour without alpha: the backdrop is a CSS layer, not a sprite.
    expect(header).toMatchObject({ width: 1920, height: 1080, colorType: 2 });
  });

  it('wires the background through the craft screen layer', () => {
    const css = fs.readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
    expect(css).toContain('/assets/craft/workshop_bg.png');
    expect(css).toMatch(/\.craft-screen::before\s*\{[^}]*opacity:\s*0?\.\d+/);
  });
});
