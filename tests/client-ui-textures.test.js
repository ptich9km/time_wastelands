// v0.5: UI textures must actually be referenced by the stylesheet.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const CSS = fs.readFileSync(path.join(ROOT, 'client/css/ui-textures.css'), 'utf8');
const NAMES = [
  'panel_body.png',
  'header_bar.png',
  'slot_frame.png',
  'button_primary.png',
  'button_secondary.png',
  'tooltip_backing.png',
];

describe('v0.5 UI textures', () => {
  it('all cropped runtime textures exist', () => {
    for (const name of NAMES) {
      expect(fs.existsSync(path.join(ROOT, 'client/assets/textures/ui', name)), name).toBe(true);
    }
  });

  it('styles reference every texture through border-image', () => {
    for (const name of NAMES) {
      expect(CSS, name).toContain(`/assets/textures/ui/${name}`);
    }
  });

  it('the stylesheet is loaded after the base CSS', () => {
    const html = fs.readFileSync(path.join(ROOT, 'client/index.html'), 'utf8');
    expect(html.indexOf('/css/ui-textures.css')).toBeGreaterThan(
      html.indexOf('/css/battle.css'),
    );
  });
});
