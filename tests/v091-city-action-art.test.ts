// v0.91: city action icons and hover frames extracted from the Qwen atlases.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const KEYS = [
  'shop',
  'bank',
  'workshop',
  'missions',
  'arena',
  'contracts',
  'rest',
  'hospital',
  'dungeon',
  'expedition',
  'caravan',
  'garrison',
  'teleport',
  'prosperity',
  'patrol_crime',
  'city_robot',
];

function pngHeader(file: string) {
  const png = fs.readFileSync(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    colorType: png[25],
  };
}

describe('v0.91 city action art', () => {
  it('ships 16 static icons and 64 hover frames at 96x96 RGBA', () => {
    const dir = path.join(ROOT, 'client/assets/icons/ui/city');
    const files = fs.readdirSync(dir).filter((name) => name.endsWith('.png'));
    expect(files).toHaveLength(80);
    for (const key of KEYS) {
      for (const name of [key, `${key}_0`, `${key}_1`, `${key}_2`, `${key}_3`]) {
        const file = path.join(dir, `${name}.png`);
        expect(fs.existsSync(file), name).toBe(true);
        expect(pngHeader(file), name).toEqual({
          width: 96,
          height: 96,
          colorType: 6,
        });
        expect(fs.statSync(file).size, name).toBeGreaterThan(1000);
      }
    }
  });

  it('wires the atlas into the location strip, city rail and hover player', () => {
    const icons = fs.readFileSync(path.join(ROOT, 'client/js/city-icons.js'), 'utf8');
    expect(icons).toContain('/assets/icons/ui/city/');
    expect(icons).toContain('bindCityIconHover');
    expect(icons).toContain('prefers-reduced-motion');
    const location = fs.readFileSync(
      path.join(ROOT, 'client/js/screens/location.js'),
      'utf8',
    );
    expect(location).toContain('cityIconUrl');
    expect(location).toContain('bindCityIconHover');
    expect(location).toContain("'garrison'");
    expect(location).toContain("'expedition'");
    const panel = fs.readFileSync(
      path.join(ROOT, 'client/js/screens/city-panel.js'),
      'utf8',
    );
    expect(panel).toContain("cityIconUrl('prosperity')");
    expect(panel).toContain("cityIconUrl('patrol_crime')");
    expect(panel).toContain("cityIconUrl('city_robot')");
    expect(location).toContain('buildHelperPanel');
    const css = fs.readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
    expect(css).toMatch(/\.scene-command-strip \.btn \.ui-icon,[\s\S]*?width: 48px;[\s\S]*?height: 48px;/);
    expect(fs.existsSync(path.join(ROOT, 'scripts/extract-city-actions.py'))).toBe(true);
  });
});
