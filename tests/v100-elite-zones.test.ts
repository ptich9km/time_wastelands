// v1.99.6: elite group zones (level 12-16, one per faction entrance) with
// guaranteed elite mobs (x2 HP/damage/XP) and the radium material that only
// drops there, added to every Integral lab energy weapon recipe.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { rollEncounter, applyElite } from '../server/game/world/spawn';
import { collectLoot } from '../server/game/battle/sync';
import type { Mob } from '../server/schemas/mobs';
import type { BattleState } from '../server/game/battle/state';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));

const ELITE_ZONES = [
  { id: 'svarog_depths', parent: 'svarog_mine', sector: 'soviet' },
  { id: 'contamination_zone', parent: 'hazardous_mine', sector: 'usa' },
  { id: 'spore_nest', parent: 'toxic_caves_mine', sector: 'europe' },
  { id: 'forbidden_vault', parent: 'castle_mine', sector: 'china' },
] as const;

const config = gameData.battleConfig;

function zone(id: string) {
  return gameData.world.locations.find((l) => l.id === id)!;
}

function stateWithDeadMob(mob: Mob, elite: boolean): BattleState {
  return {
    participants: [
      {
        id: 'm1', kind: 'mob', refId: mob.id, side: 'enemy', hp: 0,
        hpMax: mob.hp, mobLevel: mob.level, isElite: elite,
      },
    ],
  } as unknown as BattleState;
}

describe('elite zones: world data', () => {
  it('has four elite zones, one connected to each faction top mine', () => {
    for (const z of ELITE_ZONES) {
      const loc = zone(z.id);
      expect(loc.eliteZone).toBe(true);
      expect(loc.levelRange).toEqual([12, 16]);
      // forward and back connections both exist
      expect(loc.connections.some((c) => c.to === z.parent)).toBe(true);
      expect(zone(z.parent).connections.some((c) => c.to === z.id)).toBe(true);
      expect(gameData.sectors!.assignments[z.id]).toBe(z.sector);
    }
  });

  it('zone spawn tables only contain mobs whose spawn range fits 12-16', () => {
    for (const z of ELITE_ZONES) {
      const loc = zone(z.id);
      expect(loc.spawnTable.length).toBeGreaterThan(0);
      for (const entry of loc.spawnTable) {
        const mob = gameData.mobs.mobs.find((m) => m.id === entry.mobId);
        expect(mob).toBeTruthy();
        const [mobMin, mobMax] = mob!.spawnLevelRange;
        expect(mobMax).toBeGreaterThanOrEqual(12);
        expect(mobMin).toBeLessThanOrEqual(16);
      }
    }
  });
});

describe('elite zones: spawn pipeline', () => {
  it('every rolled member is elite and golden never rolls', () => {
    const loc = zone('svarog_depths');
    for (let seed = 0; seed < 30; seed += 1) {
      let s = seed + 1;
      const rng = () => {
        s = (s * 16807) % 2147483647;
        return s / 2147483647;
      };
      const roll = rollEncounter({
        location: loc,
        worldState: null,
        config: config.spawn,
        mobs: gameData.mobs.mobs,
        rng,
        goldenBonus: 1, // even a maximal golden bonus must not apply
      });
      if (!roll.encounter) continue;
      expect(roll.isGolden.every((g) => g === false)).toBe(true);
      expect(roll.isElite.every((e) => e === true)).toBe(true);
    }
  });

  it('applyElite doubles HP and damage for mobs without an elite block', () => {
    const mob = gameData.mobs.mobs.find((m) => !m.elite)!;
    const boosted = applyElite(mob, true);
    expect(boosted.hp).toBe(mob.hp * 2);
    expect(boosted.attack.max).toBe(Math.floor(mob.attack.max * 2));
  });
});

describe('radium', () => {
  it('is an item with a price and is not in any non-elite spawn table', () => {
    const radium = gameData.items.items.find((i) => i.id === 'radium');
    expect(radium).toBeTruthy();
    for (const loc of gameData.world.locations) {
      for (const entry of loc.spawnTable) {
        const mob = gameData.mobs.mobs.find((m) => m.id === entry.mobId);
        const radiumLoot = [
          ...(mob?.loot.guaranteed ?? []),
          ...(mob?.loot.rare ?? []),
        ].some((l) => l.itemId === 'radium');
        expect(radiumLoot).toBe(false);
      }
    }
  });

  it('spawn config defines the elite zone drop', () => {
    expect(config.spawn.eliteZoneDrop?.itemId).toBe('radium');
    expect(config.spawn.eliteZoneDrop?.weight).toBeGreaterThan(0);
  });

  it('collectLoot rolls the elite zone drop only for elite members', () => {
    const mob = gameData.mobs.mobs.find((m) => m.id === 'spore_reaper')!;
    const drop = { itemId: 'radium', weight: 100, qty: [1, 1] as [number, number] };
    const rng = () => 0.5;
    const eliteLoot = collectLoot(stateWithDeadMob(mob, true), [mob], rng, 1, undefined, 1, 1, drop);
    expect(eliteLoot.some((l) => l.itemId === 'radium')).toBe(true);
    const plainLoot = collectLoot(stateWithDeadMob(mob, false), [mob], rng, 1, undefined, 1, 1, drop);
    expect(plainLoot.some((l) => l.itemId === 'radium')).toBe(false);
    const noZone = collectLoot(stateWithDeadMob(mob, true), [mob], rng, 1, undefined, 1, 1);
    expect(noZone.some((l) => l.itemId === 'radium')).toBe(false);
  });

  it('collectLoot honors the chance field on guaranteed entries (v1.99.8)', () => {
    const mob = gameData.mobs.mobs.find((m) => m.id === 'spore_reaper')!;
    const withChance: Mob = {
      ...mob,
      loot: {
        guaranteed: [
          // rng() = 0.5: 0.5 >= 0.1 drops nothing, 0.5 < 1 always grants.
          { itemId: 'scrap_metal', weight: 1, qty: [1, 1], chance: 0.1 },
          { itemId: 'medkit', weight: 1, qty: [1, 1], chance: 1 },
        ],
        rare: [],
      },
    };
    const loot = collectLoot(stateWithDeadMob(withChance, false), [withChance], () => 0.5);
    expect(loot.some((l) => l.itemId === 'scrap_metal')).toBe(false);
    expect(loot.some((l) => l.itemId === 'medkit')).toBe(true);
  });

  it('every Integral lab energy weapon recipe consumes radium', () => {
    const lab = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'data/lab-blueprints.json'), 'utf8'),
    );
    const weaponIds = lab.offers.map((o: { weaponId: string }) => o.weaponId);
    expect(weaponIds.length).toBe(13);
    for (const weaponId of weaponIds) {
      const recipe = gameData.recipes.recipes.find(
        (r) => r.output.itemId === weaponId,
      );
      expect(recipe, `recipe for ${weaponId}`).toBeTruthy();
      const radiumInput = recipe!.inputs.find((i) => i.itemId === 'radium');
      expect(radiumInput, `radium in ${recipe!.id}`).toBeTruthy();
      expect(radiumInput!.qty).toBeGreaterThan(0);
    }
  });
});
