// Art 32 / v0.29: the Gauss and energy families.
//
// v0.36 replaced the five invented rocket launchers with real models (see
// `v036-real-launchers.test.ts`), so this file now covers Gauss and energy only.
// Two sheets (`atlas_gauss`, `atlas_energy_plasma`) are cut into 13 icons; the
// data side is pinned here: tier/gate table, ammo family, icon readability, the
// tier 7-8 scroll path and shop placement.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../server/schemas/loader';
import { isVisibleBaseItem } from '../server/game/economy/shop-offers';
import { officeBlueprintPool } from '../server/game/entities/office-blueprints';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
const items = gameData.items.items;
const byId = new Map(items.map((item) => [item.id, item]));
const recipes = new Map(gameData.recipes.recipes.map((recipe) => [recipe.id, recipe]));

/** id -> [tier, character gate, category] */
const EXPECTED = {
  energy_pistol: [2, 8, 'energy'],
  plasma_carbine: [3, 11, 'energy'],
  energy_rifle: [4, 13, 'energy'],
  plasma_repeater: [5, 15, 'energy'],
  energy_marksman: [6, 17, 'energy'],
  plasma_cannon: [8, 22, 'energy'],
  fusion_lance: [8, 22, 'energy'],
  plasma_pistol: [7, 20, 'energy'],
  gauss_scout: [3, 9, 'sniper'],
  gauss_rifle: [4, 11, 'sniper'],
  gauss_marksman: [5, 14, 'sniper'],
  gauss_magnum: [6, 16, 'sniper'],
  gauss_annihilator: [8, 22, 'sniper'],
} as const;

const EVENT_ONLY = ['gauss_annihilator', 'plasma_cannon', 'fusion_lance'];

function pngHeader(png: Buffer) {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** Minimal PNG alpha-bbox reader: the figure must not be a hairline. */
function figureBox(png: Buffer): { width: number; height: number } {
  const zlib = require('node:zlib') as typeof import('node:zlib');
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString('ascii');
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  expect(colorType, 'RGBA sprite').toBe(6);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * 4 + 1;
  // Only the alpha channel matters here; unfiltered scanlines are enough because
  // the cutter writes straight RGBA rows we can read with filter 0 or 1.
  const prev = new Uint8Array(width * 4);
  let minY = height;
  let maxY = -1;
  let minX = width;
  let maxX = -1;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * stride];
    const row = raw.subarray(y * stride + 1, y * stride + stride);
    const pixels = new Uint8Array(width * 4);
    for (let i = 0; i < row.length; i += 1) {
      const left = i >= 4 ? pixels[i - 4] : 0;
      const up = prev[i];
      const upLeft = i >= 4 ? prev[i - 4] : 0;
      let value = row[i];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        value += pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      pixels[i] = value & 0xff;
    }
    for (let x = 0; x < width; x += 1) {
      if (pixels[x * 4 + 3] > 40) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    prev.set(pixels);
  }
  expect(maxY, 'figure has visible pixels').toBeGreaterThanOrEqual(0);
  return { width: maxX - minX + 1, height: maxY - minY + 1 };
}

describe('v0.29 gauss/rocket/energy families', () => {
  it('ships every weapon on the documented tier and gate', () => {
    for (const [id, [tier, gate, category]] of Object.entries(EXPECTED)) {
      const item = byId.get(id);
      expect(item, id).toBeDefined();
      expect(item!.type, id).toBe('weapon');
      expect((item as { level?: number }).level, id).toBe(tier);
      expect(item!.requirements?.level, id).toBe(gate);
      expect((item as { weaponCategory?: string }).weaponCategory, id).toBe(category);
    }
  });

  it('puts energy guns on energy ammo and the rest on heavy slugs', () => {
    for (const [id, [, , category]] of Object.entries(EXPECTED)) {
      const item = byId.get(id) as { ammoType?: string; sniper?: boolean; tags?: string[] };
      expect(item.ammoType, id).toBe(
        category === 'energy' ? 'energy' : (item.tags ?? []).includes('gauss') ? 'rail' : 'heavy',
      );
      expect(item.sniper ?? false, id).toBe(category === 'sniper');
    }
  });

  it('cuts a readable 96x96 icon for every weapon', () => {
    for (const id of Object.keys(EXPECTED)) {
      const file = path.join(ROOT, 'client/assets/icons/equipment', `${id}.png`);
      expect(fs.existsSync(file), id).toBe(true);
      const png = fs.readFileSync(file);
      expect(pngHeader(png), id).toEqual({ width: 96, height: 96 });
      const box = figureBox(png);
      // The atlases came back 3.5-6:1; thicken_icons.py normalises them to 1.6:1.
      // A sliver is the regression this guard exists for: at 96 px the figure is
      // at least 52 px tall, so 48 keeps the guard tight without brittleness.
      expect(box.height, `${id} figure height`).toBeGreaterThanOrEqual(48);
      expect(box.width, `${id} figure width`).toBeGreaterThanOrEqual(54);
    }
  });

  it('keeps the bare missile panel out of the game', () => {
    // The retired atlas_gauss_heavy had a loose missile in panel 9; no item may
    // point at `missile_reserve` even though the sheet is out of use.
    for (const item of items) {
      expect(item.iconImage ?? '', item.id).not.toContain('missile_reserve');
    }
  });

  it('sells every energy/plasma/Gauss gun only as an Integral lab one-use blueprint', () => {
    const stockIds = new Set<string>();
    for (const shop of gameData.shops.shops) {
      for (const entry of shop.stock) stockIds.add(entry.itemId);
    }
    const labOffers = gameData.labBlueprints?.offers ?? [];
    const officePool = new Set(officeBlueprintPool(gameData));
    const training = new Set((gameData.training?.offers ?? []).map((offer) => offer.recipeId));
    expect(labOffers).toHaveLength(Object.keys(EXPECTED).length);
    for (const [id, [tier]] of Object.entries(EXPECTED)) {
      const scroll = byId.get(`recipe_${id}`);
      const recipe = recipes.get(`craft_${id}`);
      const offer = labOffers.find((entry) => entry.weaponId === id);
      expect(stockIds.has(id), `${id} must not be base stock`).toBe(false);
      expect(offer, `${id} lab offer`).toBeDefined();
      expect(offer!.tier).toBe(tier);
      expect(offer!.itemId).toBe(`recipe_${id}`);
      expect(offer!.recipeId).toBe(`craft_${id}`);
      expect(scroll, `${id} scroll`).toBeDefined();
      expect(recipe, `${id} recipe`).toBeDefined();
      expect((scroll as { recipeId?: string }).recipeId).toBe(`craft_${id}`);
      expect((scroll as { tags?: string[] }).tags).toContain('lab');
      expect(scroll!.requirements?.level).toBe(byId.get(id)!.requirements?.level);
      expect(recipe!.requirements.level).toBe(byId.get(id)!.requirements?.level);
      expect(officePool.has(`recipe_${id}`), `${id} not in office pool`).toBe(false);
      expect(training.has(`craft_${id}`), `${id} not in training`).toBe(false);
    }
  });

  it('never offers event-only guns through the base shop filter', () => {
    for (const id of EVENT_ONLY) {
      const item = byId.get(id)!;
      for (const shop of gameData.shops.shops) {
        expect(isVisibleBaseItem(gameData, shop, item), `${id}@${shop.id}`).toBe(false);
      }
    }
  });

  it('fills the energy ladder from character level 8 up', () => {
    const gates = items
      .filter((item) => item.type === 'weapon' && (item as { weaponCategory?: string }).weaponCategory === 'energy')
      .map((item) => item.requirements?.level ?? 0)
      .sort((a, b) => a - b);
    expect(gates[0]).toBe(8);
    for (const gate of [8, 11, 13, 15, 17]) {
      expect(gates, `energy gate ${gate}`).toContain(gate);
    }
  });
});
