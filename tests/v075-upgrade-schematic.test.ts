// v0.75: the workshop upgrades tab is an attachment schematic. A weapon picker
// selects the gun and three slots show the muzzle device (accuracy), optic
// (range) and taped magazines (magazine capacity).

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');

function pngSize(file: string): { width: number; height: number } {
  const png = fs.readFileSync(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

describe('v0.75 upgrade attachment art', () => {
  it('ships 96x96 icons for three attachment slots at three qualities', () => {
    for (const part of ['magazine', 'scope', 'muzzle', 'melee']) {
      for (const quality of [1, 2, 3]) {
        const file = path.join(
          ROOT,
          `client/assets/icons/upgrades/${part}_${quality}.png`,
        );
        expect(fs.existsSync(file), `${part}_${quality}`).toBe(true);
        expect(pngSize(file), `${part}_${quality}`).toEqual({
          width: 96,
          height: 96,
        });
      }
      expect(
        fs.existsSync(path.join(ROOT, 'client/assets/icons/upgrades', `${part}.png`)),
        `old ${part}.png should be gone`,
      ).toBe(false);
    }
    expect(
      fs.existsSync(path.join(ROOT, 'art_extraction/56-upgrade-attachments.md')),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(ROOT, 'scripts/gen-melee-upgrade-art.py')),
    ).toBe(true);
  });

  it('wires the slots into the workshop screen', () => {
    const craft = fs.readFileSync(
      path.join(ROOT, 'client/js/screens/craft.js'),
      'utf8',
    );
    expect(craft).toContain('/assets/icons/upgrades/');
    expect(craft).toContain('upgrade-slot-part');
    expect(craft).toContain('upgrade-slot-quality');
    const css = fs.readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
    expect(css).toContain('.upgrade-schematic {');
    expect(css).toContain('.upgrade-slot-icon');
    expect(css).toContain('.upgrade-weapon-pick.active');
  });
});
