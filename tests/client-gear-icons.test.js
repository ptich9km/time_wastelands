// v0.39: bigger equipment icons on the doll and in the inventory.
//
// The source sprites are cut at 96x96 (scripts/recut-item-icons.py), and the
// gear screen paints them into an 88 px doll slot and a 68 px inventory icon.
// Both numbers have to stay under the canvas or the browser is upscaling again,
// and the palette is painted art, so `image-rendering: auto` is the contract.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const CSS = fs.readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');
const ICON_DIR = path.join(ROOT, 'client/assets/icons/equipment');
const CANVAS = 96;

/** Returns the declaration block of a rule whose selector matches.
 *  The legacy inventory screen defines `.inv-item` / `.inv-grid` a second time,
 *  so callers pick the occurrence they mean (`-1` = the last one). */
function cssBlock(selector, index = 0) {
  const pattern = new RegExp(
    `${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`,
    'g',
  );
  const matches = [...CSS.matchAll(pattern)];
  expect(matches.length, `missing CSS block ${selector}`).toBeGreaterThan(0);
  const match = matches.at(index);
  expect(match, `missing CSS block ${selector}[${index}]`).toBeTruthy();
  return match[1];
}

function px(block, property) {
  const match = block.match(new RegExp(`${property}:\\s*(\\d+)px`));
  expect(match, `missing ${property} in block`).toBeTruthy();
  return Number(match[1]);
}

function pngHeader(file) {
  const png = fs.readFileSync(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

describe('v0.39 gear icon sizes', () => {
  it('cuts every equipment sprite at the 96x96 gear canvas', () => {
    const files = fs.readdirSync(ICON_DIR).filter((name) => name.endsWith('.png'));
    expect(files.length).toBeGreaterThan(400);
    for (const name of files) {
      expect(pngHeader(path.join(ICON_DIR, name)), name).toEqual({
        width: CANVAS,
        height: CANVAS,
      });
    }
  });

  it('keeps the doll slot art under the canvas', () => {
    const slot = cssBlock('.char-doll-slot');
    // The 8 px button texture is part of the slot box, so the painted area is
    // width - 2 * 8. It must not exceed the sprite canvas.
    const art = px(slot, 'width') - 16;
    expect(art).toBeGreaterThanOrEqual(80);
    expect(art).toBeLessThanOrEqual(CANVAS);
    expect(px(slot, 'height')).toBe(px(slot, 'width'));
  });

  it('keeps the inventory icon under the canvas and inside its cell', () => {
    const cell = cssBlock('.inv-item', -1);
    const wrap = cssBlock('.inv-item .inv-item-icon-wrap');
    const icon = cssBlock('.inv-item .inv-item-icon');
    const size = px(icon, 'width');
    expect(size).toBeGreaterThanOrEqual(64);
    expect(size).toBeLessThanOrEqual(CANVAS);
    expect(px(icon, 'height')).toBe(size);
    expect(icon).toContain('image-rendering: auto');
    // Cell content box: width - 2 * 8 px texture border - 2 * padding. The icon
    // frame has to fit inside it or the art spills over the cell frame.
    const content = px(cell, 'width') - 16 - 2 * px(cell, 'padding');
    expect(px(wrap, 'width')).toBeLessThanOrEqual(content);
    expect(px(icon, 'width')).toBeLessThanOrEqual(px(wrap, 'width'));
    expect(cssBlock('.inv-grid', -1)).toContain('92px');
  });

  it('does not force pixelated rendering on painted equipment art', () => {
    expect(cssBlock('.char-doll-slot .equip-slot-icon')).toContain(
      'image-rendering: auto',
    );
    expect(cssBlock('.inv-item .inv-item-icon')).not.toContain(
      'image-rendering: pixelated',
    );
  });
});
