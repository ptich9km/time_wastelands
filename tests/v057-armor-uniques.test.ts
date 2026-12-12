// v0.57: armor uniques vs the set curve.
//
// The 11 non-set armor pieces were hand-written in v0.5 and never re-balanced
// when the 36 sets moved to the tier curve (v0.6/v0.9/v0.28). The result was
// two incompatible scales: `army_vest` (gate 3, 7 torso) was worse than the
// gate-1 `drifter_vest` (14 torso), while `hitech_vest` (gate 5, 120 torso)
// out-armored tier-8 pieces. This test pins every unique to the same-gate,
// same-slot set median so the class of defect cannot come back unnoticed.

import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

type Zone = 'head' | 'torso' | 'arms' | 'legs';

interface ArmorLike {
  id: string;
  slot: string;
  level: number;
  price: number;
  setId?: string | null;
  requirements: { level?: number };
  armor: Partial<Record<Zone, number>>;
}

const ZONES: Zone[] = ['head', 'torso', 'arms', 'legs'];

const ITEMS = gameData.items.items as unknown as ArmorLike[];
const RECIPES = gameData.recipes.recipes;

const armorItems = ITEMS.filter((item) => item.armor !== undefined && item.armor !== null);
const setPieces = armorItems.filter((item) => Boolean(item.setId));
const uniques = armorItems.filter((item) => !item.setId);

const gateOf = (item: ArmorLike) => item.requirements.level ?? 1;
const zone = (item: ArmorLike, key: Zone) => item.armor[key] ?? 0;

/** Median zone value of same-slot set pieces at one character gate (0 = none). */
function setMedian(gate: number, key: Zone, slot: string): number {
  const values = setPieces
    .filter(
      (item) => gateOf(item) === gate && item.slot === slot && zone(item, key) > 0,
    )
    .map((item) => zone(item, key))
    .sort((a, b) => a - b);
  if (values.length === 0) return 0;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 === 0 ? (values[mid - 1] + values[mid]) / 2 : values[mid];
}

/**
 * Deliberate exceptions:
 * - leather_jacket / worn_boots are the opening rags: weaker than any set on
 *   purpose and priced accordingly.
 * - combat_helmet / reinforced_pants are the same defect class as the fixed
 *   items but were NOT normalized in this pass (owner decision pending). The
 *   current values are frozen below so the debt is visible instead of hidden.
 */
const WEAK_ON_PURPOSE = new Set(['leather_jacket', 'worn_boots']);
const QUARANTINED = new Set(['combat_helmet', 'reinforced_pants']);

const byId = new Map(ITEMS.map((item) => [item.id, item]));
const get = (id: string) => {
  const item = byId.get(id);
  if (!item) throw new Error(`missing item ${id}`);
  return item;
};

describe('armor uniques follow the set curve', () => {
  it('every non-exempt unique stays inside 0.3x-1.35x of the same-gate median', () => {
    for (const item of uniques) {
      if (WEAK_ON_PURPOSE.has(item.id) || QUARANTINED.has(item.id)) continue;
      const gate = gateOf(item);
      for (const key of ZONES) {
        const value = zone(item, key);
        if (value === 0) continue;
        const median = setMedian(gate, key, item.slot);
        if (median === 0) continue;
        const ratio = value / median;
        const where = `${item.id}.${key}=${value} at gate ${gate} (${item.slot}), set median ${median}`;
        expect(ratio, `${where} => x${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(0.3);
        expect(ratio, `${where} => x${ratio.toFixed(2)}`).toBeLessThanOrEqual(1.35);
      }
    }
  });

  it('the early vest and cloak match their gate and stay cheaper than the set', () => {
    // Gate 3 references: nomad_vest 28/8 @160, nomad_coat 22/11/11 @180.
    expect(get('army_vest').armor).toEqual({ head: 0, torso: 22, arms: 8, legs: 0 });
    expect(get('spore_cloak').armor).toEqual({ head: 0, torso: 22, arms: 9, legs: 9 });
    expect(get('army_vest').requirements.level).toBe(3);
    expect(get('spore_cloak').requirements.level).toBe(3);
    expect(get('army_vest').price).toBeLessThan(160);
    expect(get('spore_cloak').price).toBeLessThan(180);
  });

  it('the hi-tech pieces sit at the gate their numbers belong to', () => {
    expect(get('hitech_vest').requirements.level).toBe(20);
    expect(get('hitech_vest').level).toBe(8);
    expect(get('stalker_cloak').requirements.level).toBe(19);
    expect(get('stalker_cloak').level).toBe(7);
    expect(get('titan_armor').requirements.level).toBe(22);
    expect(get('titan_armor').level).toBe(8);
  });

  it('their recipes unlock with the item, not before', () => {
    for (const [recipeId, itemId] of [
      ['craft_hitech_vest', 'hitech_vest'],
      ['craft_stalker_cloak', 'stalker_cloak'],
      ['craft_titan_armor', 'titan_armor'],
    ] as const) {
      const recipe = RECIPES.find((entry) => entry.id === recipeId);
      expect(recipe, recipeId).toBeDefined();
      expect(recipe?.requirements?.level, recipeId).toBe(
        get(itemId).requirements.level,
      );
    }
  });

  it('freezes the known debt instead of hiding it', () => {
    // Same defect class as army_vest/hitech_vest; pending an owner decision.
    // When fixed, delete this test and move the ids out of QUARANTINED.
    expect(zone(get('combat_helmet'), 'head')).toBe(60);
    expect(zone(get('reinforced_pants'), 'legs')).toBe(50);
    expect(setMedian(4, 'head', 'head')).toBe(21);
  });
});
