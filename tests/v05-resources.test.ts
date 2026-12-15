// v0.5+: every mob can drop the common resources; amount scales with
// mob level and danger.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import {
  RESOURCE_DRY_LIMIT,
  RESOURCE_IDS,
  applyResourcePity,
  emptyResourceStreaks,
  GRADED_LEATHER_IDS,
  GRADED_METAL_IDS,
  leatherGradeFor,
  metalGradeFor,
  mobDanger,
  rollResourceDrops,
} from '../server/game/battle/resources';

const gameData = loadGameData(path.resolve(__dirname, '..', 'data'));
const mob = (id: string) => gameData.mobs.mobs.find((entry) => entry.id === id)!;

describe('v0.5 resource drops', () => {
  it('ships all common resources as misc items', () => {
    for (const id of RESOURCE_IDS) {
      const item = gameData.items.items.find((entry) => entry.id === id);
      expect(item?.type, id).toBe('misc');
      expect(item?.tags, id).toContain('resource');
      expect(item?.iconImage, id).toBe(`/assets/icons/loot/${id}.png`);
      expect(
        fs.existsSync(path.resolve(__dirname, '..', 'client', item!.iconImage!.slice(1))),
        id,
      ).toBe(true);
    }
  });

  it('ships the four prehistoric weapons with runtime icons', () => {
    for (const id of ['bone_pistol', 'pipe_carbine', 'scrap_hand_cannon', 'bone_sniper']) {
      const item = gameData.items.items.find((entry) => entry.id === id);
      expect(item?.type, id).toBe('weapon');
      expect(item?.iconImage, id).toBe(`/assets/icons/equipment/${id}.png`);
      expect(
        fs.existsSync(path.resolve(__dirname, '..', 'client', item!.iconImage!.slice(1))),
        id,
      ).toBe(true);
    }
  });

  it('rates bosses and elites as more dangerous than a pipe rat', () => {
    expect(mobDanger(mob('spore_titan'))).toBeGreaterThan(mobDanger(mob('pipe_rat')));
    expect(mobDanger(mob('pipe_rat'), { isElite: true })).toBeGreaterThan(
      mobDanger(mob('pipe_rat')),
    );
  });

  it('always yields one random resource when every independent roll fails', () => {
    const drops = rollResourceDrops(mob('pipe_rat'), () => 0.999);
    expect(drops).toHaveLength(1);
    expect(RESOURCE_IDS).toContain(drops[0].itemId);
    expect(drops[0].qty).toBe(1);
  });

  it('forces a missing resource after the dry-streak limit', () => {
    const streaks = emptyResourceStreaks();
    const scrapOnly = [{ itemId: 'scrap_metal', qty: 2 }];

    for (let fight = 1; fight < RESOURCE_DRY_LIMIT; fight += 1) {
      expect(applyResourcePity(scrapOnly, streaks)).toEqual([]);
    }
    const forced = applyResourcePity(scrapOnly, streaks);
    expect(forced).toContainEqual({ itemId: 'wood', qty: 1 });
    expect(streaks.wood).toBe(0);

    // A wood drop resets the streak instead of forcing a second unit.
    streaks.wood = RESOURCE_DRY_LIMIT - 1;
    const reset = applyResourcePity([{ itemId: 'wood', qty: 1 }], streaks);
    expect(reset).toEqual([]);
    expect(streaks.wood).toBe(0);
  });

  it('rolls independently and scales quantity upward with danger', () => {
    const alwaysDrop = () => 0;
    const low = rollResourceDrops(mob('pipe_rat'), alwaysDrop);
    const high = rollResourceDrops(mob('spore_titan'), alwaysDrop);
    // v0.88: base resources stay, plus leather/metal grades on top.
    for (const id of RESOURCE_IDS) {
      expect(low.map((entry) => entry.itemId)).toContain(id);
      expect(high.map((entry) => entry.itemId)).toContain(id);
    }
    expect(high.reduce((sum, entry) => sum + entry.qty, 0)).toBeGreaterThan(
      low.reduce((sum, entry) => sum + entry.qty, 0),
    );
  });

  it('spreads metal quality by level and danger', () => {
    expect(GRADED_METAL_IDS).toEqual(['scrap_metal', 'steel_ingot', 'heavy_alloy']);
    expect(metalGradeFor(2, 0, () => 0)).toBe('scrap_metal');
    expect(metalGradeFor(2, 9, () => 0)).toBe('scrap_metal');
    expect(metalGradeFor(10, 0, () => 0.7)).toBe('steel_ingot');
    expect(metalGradeFor(18, 0, () => 0.8)).toBe('heavy_alloy');
    // Danger shifts the same roll upward.
    expect(metalGradeFor(10, 8, () => 0.5)).toBe('steel_ingot');
  });

  it('drops leather of the mob level band', () => {
    expect(GRADED_LEATHER_IDS).toEqual(['leather', 'leather_medium', 'leather_heavy']);
    expect(leatherGradeFor(2, 0, () => 0.99)).toBe('leather');
    expect(leatherGradeFor(10, 0, () => 0.99)).toBe('leather_medium');
    expect(leatherGradeFor(18, 0, () => 0.99)).toBe('leather_heavy');
  });
});
