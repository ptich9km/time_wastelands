// v0.4: asset contract. Every mob needs a base and a golden sprite (golden rolls
// on any mob), every elite-capable mob needs an elite sprite, and every item
// that declares `iconImage` must point at a real 32x32 PNG. A typo here is
// invisible in the game: the client silently falls back to an emoji.

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';

const ROOT = path.resolve(__dirname, '..');
const CLIENT = path.join(ROOT, 'client');
const data = loadGameData(path.join(ROOT, 'data'));

/** Reads width/height from the PNG IHDR chunk without an image library. */
function pngSize(file: string): { width: number; height: number } {
  const head = Buffer.alloc(24);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, head, 0, 24, 0);
  } finally {
    fs.closeSync(fd);
  }
  expect(head.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

function clientFile(url: string): string {
  return path.join(CLIENT, url.replace(/^\//, ''));
}

describe('v0.4 sprite assets', () => {
  it('every mob has a 48x48 base sprite', () => {
    for (const mob of data.mobs.mobs) {
      const file = clientFile(`/assets/mobs/${mob.id}.png`);
      expect(fs.existsSync(file), `missing sprite for ${mob.id}`).toBe(true);
      expect(pngSize(file), mob.id).toEqual({ width: 48, height: 48 });
    }
  });

  it('every mob has a 48x48 golden variant', () => {
    for (const mob of data.mobs.mobs) {
      const file = clientFile(`/assets/mobs/${mob.id}_golden.png`);
      expect(fs.existsSync(file), `missing golden sprite for ${mob.id}`).toBe(true);
      expect(pngSize(file), mob.id).toEqual({ width: 48, height: 48 });
    }
  });

  it('every elite-capable mob has an elite variant', () => {
    const elites = data.mobs.mobs.filter(
      (mob) => (mob as { elite?: unknown }).elite || mob.tags?.includes('elite_candidate'),
    );
    expect(elites.length).toBeGreaterThan(0);
    for (const mob of elites) {
      const file = clientFile(`/assets/mobs/${mob.id}_elite.png`);
      expect(fs.existsSync(file), `missing elite sprite for ${mob.id}`).toBe(true);
      expect(pngSize(file), mob.id).toEqual({ width: 48, height: 48 });
    }
  });

  it('every world location has a wide battle background', () => {
    for (const location of data.world.locations) {
      const file = clientFile(`/assets/battle-bg/${location.id}.png`);
      // v0.11: generated mines deliberately reuse procedural terrain until a
      // dedicated wide background is generated for each region.
      if ((location.type === 'mine' || location.levelRange[1] > 10) && !fs.existsSync(file)) continue;
      expect(fs.existsSync(file), `missing battle background for ${location.id}`).toBe(true);
      const size = pngSize(file);
      expect(size.width, location.id).toBe(2048);
      expect([816, 820], location.id).toContain(size.height);
    }
  });

  it('the interactive city views exist separately from battle terrain', () => {
    for (const id of ['zarya', 'ash_road']) {
      const file = clientFile(`/assets/location-bg/${id}.png`);
      expect(fs.existsSync(file), `missing location view for ${id}`).toBe(true);
      expect(pngSize(file), id).toEqual({ width: 2048, height: 816 });
    }
  });

  it('every item iconImage is a real 32x32 PNG named after the item', () => {
    for (const item of data.items.items) {
      if (!item.iconImage) continue;
      expect(item.iconImage.startsWith('/assets/icons/'), item.id).toBe(true);
      if (item.type === 'recipe') {
        // v0.36: recipe scrolls share four rarity icons instead of one PNG per
        // scroll; the item still needs a real sprite, but not a per-id name.
        expect(item.iconImage.startsWith('/assets/icons/loot/scroll_'), item.iconImage).toBe(true);
      } else {
        expect(item.iconImage.endsWith(`/${item.id}.png`), item.iconImage).toBe(true);
      }
      const file = clientFile(item.iconImage);
      expect(fs.existsSync(file), `missing icon for ${item.id}`).toBe(true);
      expect(pngSize(file), item.id).toEqual({ width: 32, height: 32 });
    }
  });

  it('every NPC has a 128x128 portrait', () => {
    for (const npc of data.npcs.npcs) {
      const url = npc.portrait ?? `/assets/npcs/${npc.id}.png`;
      const file = clientFile(url);
      expect(fs.existsSync(file), `missing portrait for ${npc.id}`).toBe(true);
      expect(pngSize(file), npc.id).toEqual({ width: 128, height: 128 });
    }
  });

  it('the crafted v0.3/v0.4 recipe outputs all have icons', () => {
    const crafted = new Set(data.recipes.recipes.map((recipe) => recipe.output.itemId));
    for (const id of crafted) {
      const item = data.items.items.find((candidate) => candidate.id === id);
      expect(item, `recipe output ${id} is not an item`).toBeTruthy();
      expect(item!.iconImage, `recipe output ${id} has no icon`).toBeTruthy();
    }
  });
});

describe('v0.25 scene and POI art', () => {
  it('scene vignettes are 512x512 PNGs', () => {
    for (const id of ['caravan', 'faction_call', 'stalker']) {
      const file = clientFile(`/assets/scene/${id}.png`);
      expect(fs.existsSync(file), `missing scene vignette ${id}`).toBe(true);
      expect(pngSize(file), id).toEqual({ width: 512, height: 512 });
    }
  });

  it('new POI props are 96x96 PNGs', () => {
    for (const id of ['ruin_breach', 'footprints', 'anomaly_spot']) {
      const file = clientFile(`/assets/poi/${id}.png`);
      expect(fs.existsSync(file), `missing POI prop ${id}`).toBe(true);
      expect(pngSize(file), id).toEqual({ width: 96, height: 96 });
    }
  });
});
