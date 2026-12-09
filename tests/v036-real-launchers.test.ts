// v0.36: real rocket launchers instead of the five invented models.
//
// `rpg_light`, `rpg_standard`, `rpg_heavy`, `rocket_lance` and `siege_launcher`
// were fiction. The game now ships eight real launchers per faction, mapped to
// the heavy-weapon tiers 1-8: tiers 1-2 on the faction counter, tiers 3-8 as
// one-use front-token blueprints. This test pins the roster, the gates, the
// icon files and the blueprint coverage.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../server/schemas/loader';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
const items = gameData.items.items;
const byId = new Map(items.map((item) => [item.id, item]));
const recipes = new Map(gameData.recipes.recipes.map((recipe) => [recipe.id, recipe]));
const offers = gameData.factionBlueprints?.offers ?? [];

const FICTIONAL = [
  'rpg_light',
  'rpg_standard',
  'rpg_heavy',
  'rocket_lance',
  'siege_launcher',
];

/** faction -> eight ids in tier order. */
const ROSTER: Record<string, string[]> = {
  soviet: ['rpg2', 'rpg7', 'rpg18', 'rpg22', 'rpg26', 'rpg29', 'rpg30', 'rpg32'],
  usa: ['m9a1', 'm20', 'm72', 'm67', 'm202', 'smaw', 'javelin', 'm3maaws'],
  europe: ['cgm1', 'pf44', 'armbrust', 'lracf1', 'apilas', 'pf3', 'eryx', 'nlaw'],
  china: ['type56_rpg', 'type69_rpg', 'type65_rr', 'pf89', 'pf98', 'hj73', 'hj8', 'hj12'],
};

const GATES = [6, 8, 10, 12, 14, 16, 19, 22];

const SHOP_BY_FACTION: Record<string, string[]> = {
  soviet: ['zarya_shop', 'soviet_base_shop'],
  usa: ['pepel_shop'],
  europe: ['rusty_key_shop'],
  china: ['caravan_shop'],
};

function pngHeader(png: Buffer) {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** Minimal alpha-bbox reader; the same helper as v029. */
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

const stock = new Map<string, Set<string>>();
for (const shop of gameData.shops.shops) {
  stock.set(shop.id, new Set(shop.stock.map((entry) => entry.itemId)));
}

describe('v0.36 real launcher roster', () => {
  it('removes the five invented launchers completely', () => {
    for (const id of FICTIONAL) {
      expect(byId.has(id), id).toBe(false);
      expect(recipes.has(`craft_${id}`), id).toBe(false);
      for (const shop of gameData.shops.shops) {
        expect(shop.stock.some((entry) => entry.itemId === id), `${id}@${shop.id}`).toBe(false);
      }
    }
  });

  it('ships eight real models per faction on the heavy ladder', () => {
    for (const [faction, ids] of Object.entries(ROSTER)) {
      expect(ids).toHaveLength(8);
      ids.forEach((id, index) => {
        const item = byId.get(id);
        expect(item, id).toBeDefined();
        expect(item!.type).toBe('weapon');
        expect((item as { weaponCategory?: string }).weaponCategory).toBe('heavy');
        expect((item as { sniper?: boolean }).sniper).toBe(false);
        expect((item as { ammoType?: string }).ammoType).toBe('rocket');
        expect((item as { level?: number }).level).toBe(index + 1);
        expect(item!.requirements?.level).toBe(GATES[index]);
        expect(item!.tags).toContain(`faction:${faction}`);
        expect(item!.iconImage).toBe(`/assets/icons/equipment/${id}.png`);
      });
    }
  });

  it('fires one rocket per magazine and reloads after every shot', () => {
    for (const ids of Object.values(ROSTER)) {
      for (const id of ids) {
        const item = byId.get(id)!;
        expect((item as { charges?: number }).charges, id).toBe(1);
        expect((item as { burst?: number }).burst, id).toBe(1);
      }
    }
  });

  it('cuts a readable 96x96 icon for every launcher', () => {
    for (const ids of Object.values(ROSTER)) {
      for (const id of ids) {
        const file = path.join(ROOT, 'client/assets/icons/equipment', `${id}.png`);
        expect(fs.existsSync(file), id).toBe(true);
        const png = fs.readFileSync(file);
        expect(pngHeader(png), id).toEqual({ width: 96, height: 96 });
        const box = figureBox(png);
        // v0.39: the launcher sheets are gone from import/, so these icons are
        // 3x upscales of the 32 px cuts; the old 12/18 px floors scale with them.
        expect(box.height, `${id} figure height`).toBeGreaterThanOrEqual(36);
        expect(box.width, `${id} figure width`).toBeGreaterThanOrEqual(54);
      }
    }
  });

  it('stocks tier 1-2 only in the owning faction shops', () => {
    for (const [faction, ids] of Object.entries(ROSTER)) {
      for (const id of ids.slice(0, 2)) {
        for (const shopId of SHOP_BY_FACTION[faction]) {
          expect(stock.get(shopId)?.has(id), `${id}@${shopId}`).toBe(true);
        }
        for (const [shopId, entries] of stock) {
          if (SHOP_BY_FACTION[faction].includes(shopId)) continue;
          expect(entries.has(id), `${id}@${shopId}`).toBe(false);
        }
      }
    }
  });

  it('sells tiers 3-8 as one-use faction blueprints', () => {
    for (const [faction, ids] of Object.entries(ROSTER)) {
      for (const [index, id] of ids.slice(2).entries()) {
        const tier = index + 3;
        const offer = offers.find((entry) => entry.weaponId === id);
        expect(offer, id).toBeDefined();
        expect(offer!.factionId).toBe(faction);
        expect(offer!.tier).toBe(tier);
        expect(offer!.itemId).toBe(`recipe_${id}`);
        expect(offer!.recipeId).toBe(`craft_${id}`);
        const scroll = byId.get(`recipe_${id}`);
        expect(scroll, `${id} scroll`).toBeDefined();
        expect((scroll as { recipeId?: string }).recipeId).toBe(`craft_${id}`);
        expect(scroll!.requirements?.level).toBe(byId.get(id)!.requirements?.level);
        expect(recipes.has(`craft_${id}`), `${id} recipe`).toBe(true);
        expect(stock.get(SHOP_BY_FACTION[faction][0])?.has(id), `${id} base stock`).toBe(false);
      }
    }
  });

  it('adds the missing gauss_magnum between marksman and annihilator', () => {
    const magnum = byId.get('gauss_magnum');
    expect(magnum).toBeDefined();
    expect((magnum as { weaponCategory?: string }).weaponCategory).toBe('sniper');
    expect((magnum as { level?: number }).level).toBe(6);
    expect(magnum!.requirements?.level).toBe(16);
    const file = path.join(ROOT, 'client/assets/icons/equipment/gauss_magnum.png');
    expect(fs.existsSync(file)).toBe(true);
    // v0.39: the sheet for this one is gone too, so it rides the upscale pass.
    expect(pngHeader(fs.readFileSync(file))).toEqual({ width: 96, height: 96 });
  });
});
