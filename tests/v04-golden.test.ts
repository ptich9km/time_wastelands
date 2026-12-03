// v0.4: golden mobs — a rare loot variant of any mob, mutually exclusive with
// elites. These tests pin the spawn roll, the stat/variant handling, the loot
// table and the XP multiplier that used to be a dead config field.

import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { DEFAULT_SPAWN_GOLDEN, spawnConfigGolden } from '../server/schemas/battle_config';
import type { SpawnConfig } from '../server/schemas/battle_config';
import { loadI18n, setI18n, t } from '../server/i18n';
import { applyGolden, rollEncounter } from '../server/game/world/spawn';
import { buildBattleState } from '../server/game/battle/start';
import { battleVictoryXp } from '../server/game/battle/engine';
import { xpForKill } from '../server/game/battle/formulas';
import { syncAfterBattle } from '../server/game/battle/sync';
import { createCharacter as createChar } from '../server/game/entities/character';
import type { Location } from '../server/schemas/world';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const i18n = loadI18n(DATA_DIR);
setI18n(i18n);

const SPAWN: SpawnConfig = gameData.battleConfig.spawn;
const GOLDEN = spawnConfigGolden(SPAWN);

function makeLocation(over: Partial<Location> = {}): Location {
  return {
    id: 'test_waste',
    type: 'waste',
    nameKey: 'location.pine_forest.name',
    descriptionKey: 'location.pine_forest.desc',
    ambientKeys: ['location.pine_forest.ambient.1'],
    coords: { x: 0, y: 0 },
    dangerLevel: 50,
    levelRange: [3, 5],
    connections: [{ to: 'zarya', type: 'plain' }],
    spawnTable: [{ mobId: 'rat_elder', weight: 1, min: 0, max: 1 }],
    cover: false,
    npcIds: [],
    art: { sky: ['#000000', '#111111'], ground: '#222222', weather: 'fog', silhouettes: [] },
    ...over,
  } as Location;
}

// Deterministic but cycling: rollObstacles hangs on a constant Math.random.
function seqRng(values: number[]): () => number {
  let i = 0;
  return () => values[i++] ?? 0;
}

describe('data: golden config', () => {
  it('battle.json carries a golden block with a bonus loot table', () => {
    expect(SPAWN.golden).toBeDefined();
    expect(GOLDEN.chance).toBeGreaterThan(0);
    expect(GOLDEN.bonusLoot.length).toBeGreaterThan(0);
    for (const entry of GOLDEN.bonusLoot) {
      expect(gameData.items.items.some((item) => item.id === entry.itemId)).toBe(true);
    }
  });

  it('spawnConfigGolden falls back for configs without the block', () => {
    const { golden: _ignored, ...bare } = SPAWN;
    expect(spawnConfigGolden(bare as SpawnConfig)).toEqual(DEFAULT_SPAWN_GOLDEN);
  });

  it('every elite_candidate mob has an elite config (tag is not decoration)', () => {
    const tagged = gameData.mobs.mobs.filter((m) => m.tags.includes('elite_candidate'));
    expect(tagged.length).toBeGreaterThan(0);
    for (const mob of tagged) expect(mob.elite, mob.id).toBeDefined();
  });
});

describe('rollEncounter: golden roll', () => {
  it('golden chance 1.0 → every mob is golden and none is elite', () => {
    const roll = rollEncounter({
      location: makeLocation(),
      worldState: null,
      config: {
        ...SPAWN,
        eliteChance: 1,
        golden: { ...GOLDEN, chance: 1 },
      },
      mobs: gameData.mobs.mobs,
      rng: () => 0,
    });
    expect(roll.encounter).toBe(true);
    if (!roll.encounter) return;
    expect(roll.isGolden.every(Boolean)).toBe(true);
    expect(roll.isElite.every((flag) => flag === false)).toBe(true);
  });

  it('golden chance 0 → elites still roll independently', () => {
    const roll = rollEncounter({
      location: makeLocation(),
      worldState: null,
      config: {
        ...SPAWN,
        eliteChance: 1,
        golden: { ...GOLDEN, chance: 0 },
      },
      mobs: gameData.mobs.mobs,
      rng: () => 0,
    });
    expect(roll.encounter).toBe(true);
    if (!roll.encounter) return;
    expect(roll.isGolden.every((flag) => flag === false)).toBe(true);
    expect(roll.isElite.every(Boolean)).toBe(true);
  });

  it('a failing golden roll leaves the elite roll untouched', () => {
    // 0.99 fails golden (chance 0.02) and passes elite (eliteChance 1).
    const roll = rollEncounter({
      location: makeLocation(),
      worldState: null,
      config: { ...SPAWN, eliteChance: 1 },
      mobs: gameData.mobs.mobs,
      rng: seqRng([0, 0.99, 0, 0.99, 0, 0.99]),
    });
    expect(roll.encounter).toBe(true);
    if (!roll.encounter) return;
    expect(roll.isGolden.some(Boolean)).toBe(false);
    expect(roll.isElite.every(Boolean)).toBe(true);
  });
});

describe('applyGolden', () => {
  it('scales HP and damage, never below the source values', () => {
    const mob = gameData.mobs.mobs.find((m) => m.id === 'pipe_rat')!;
    const golden = applyGolden(mob, true, GOLDEN);
    expect(golden).not.toBe(mob);
    expect(golden.hp).toBe(Math.max(1, Math.round(mob.hp * GOLDEN.hpMult)));
    expect(golden.attack.min).toBe(Math.max(0, Math.floor(mob.attack.min * GOLDEN.dmgMult)));
  });

  it('returns the same object when the flag is off', () => {
    const mob = gameData.mobs.mobs.find((m) => m.id === 'pipe_rat')!;
    expect(applyGolden(mob, false, GOLDEN)).toBe(mob);
  });
});

describe('buildBattleState: golden participants', () => {
  const rat = gameData.mobs.mobs.find((m) => m.id === 'rat_elder')!;

  function makeState(isElite: boolean[], isGolden: boolean[]) {
    const db = openDb(':memory:');
    const char = createChar(db, {
      name: 'Тестер',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    const state = buildBattleState(
      db,
      gameData.world,
      char,
      [rat],
      'ru',
      gameData.items.items,
      isElite,
      gameData.battleConfig,
      0,
      isGolden,
    );
    db.close();
    return state;
  }

  it('marks the participant golden and logs it', () => {
    const state = makeState([], [true]);
    const mob = state.participants.find((p) => p.kind === 'mob')!;
    expect(mob.isGolden).toBe(true);
    expect(mob.isElite).toBeUndefined();
    expect(mob.hpMax).toBe(Math.max(1, Math.round(rat.hp * GOLDEN.hpMult)));
    const expected = t('battle.log.golden_spawn', 'ru', { mob: t(rat.nameKey, 'ru') });
    expect(state.log.some((entry) => entry.text === expected)).toBe(true);
  });

  it('golden wins when a caller sets both flags', () => {
    const state = makeState([true], [true]);
    const mob = state.participants.find((p) => p.kind === 'mob')!;
    expect(mob.isGolden).toBe(true);
    expect(mob.isElite).toBeUndefined();
  });

  it('a plain battle carries no golden flag', () => {
    const state = makeState([], []);
    const mob = state.participants.find((p) => p.kind === 'mob')!;
    expect(mob.isGolden).toBeUndefined();
  });
});

describe('XP: variant multipliers are applied', () => {
  const rat = gameData.mobs.mobs.find((m) => m.id === 'rat_elder')!;

  function xpFor(isElite: boolean[], isGolden: boolean[]): number {
    const db = openDb(':memory:');
    const char = createChar(db, {
      name: 'Тестер',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    const state = buildBattleState(
      db,
      gameData.world,
      char,
      [rat],
      'ru',
      gameData.items.items,
      isElite,
      gameData.battleConfig,
      0,
      isGolden,
    );
    db.close();
    state.status = 'victory';
    state.participants.filter((p) => p.kind === 'mob').forEach((p) => {
      p.hp = 0;
    });
    return battleVictoryXp({
      state,
      mobs: gameData.mobs.mobs,
      playerLevel: char.level,
      config: gameData.battleConfig,
    });
  }

  it('an elite gets its elite.xpMult on top of the HP-based value', () => {
    const plainXp = xpFor([], []);
    const eliteXp = xpFor([true], []);
    const cfg = gameData.battleConfig.xp;
    const expectedPlain = xpForKill({
      mobHp: rat.hp,
      mobLevel: rat.level,
      playerLevel: 1,
      config: cfg,
    });
    const expectedElite = Math.round(
      xpForKill({
        mobHp: Math.floor(rat.hp * rat.elite!.hpMult),
        mobLevel: rat.level,
        playerLevel: 1,
        config: cfg,
      }) * rat.elite!.xpMult,
    );
    expect(plainXp).toBe(expectedPlain);
    expect(eliteXp).toBe(expectedElite);
    expect(eliteXp).toBeGreaterThan(plainXp);
  });

  it('a golden mob earns clearly more than a plain one', () => {
    const goldenXp = xpFor([], [true]);
    const plainXp = xpFor([], []);
    expect(goldenXp).toBeGreaterThan(plainXp * 2);
  });
});

describe('loot: golden bonuses', () => {
  const rat = gameData.mobs.mobs.find((m) => m.id === 'rat_elder')!;

  function lootFor(isGolden: boolean[]): string[] {
    const db = openDb(':memory:');
    const char = createChar(db, {
      name: 'Тестер',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    const state = buildBattleState(
      db,
      gameData.world,
      char,
      [rat],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
      0,
      isGolden,
    );
    state.status = 'victory';
    state.result = 'victory';
    state.phase = 'finished';
    state.participants.filter((p) => p.kind === 'mob').forEach((p) => {
      p.hp = 0;
    });
    const result = syncAfterBattle({
      db,
      state,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      config: gameData.battleConfig,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang: 'ru',
      rng: () => 0.05,
    });
    db.close();
    return result.rewards.loot.map((reward) => reward.itemId);
  }

  it('always pays the level-scaled golden army tags', () => {
    const golden = lootFor([true]);
    expect(golden).toContain('army_tag');
  });

  it('rolls the golden-only bonus table', () => {
    const golden = lootFor([true]);
    const plain = lootFor([false]);
    for (const entry of GOLDEN.bonusLoot) {
      // rng 0.05 clears every bonusLoot weight in battle.json.
      if (entry.weight / 100 > 0.05) expect(golden).toContain(entry.itemId);
    }
    expect(plain).not.toContain('rare_crystal');
  });
});

describe('i18n: golden keys', () => {
  it('ru and en both define the golden strings', () => {
    for (const lang of ['ru', 'en'] as const) {
      expect(i18n[lang]['battle.log.golden_spawn']).toBeTruthy();
      expect(i18n[lang]['battle.log.loot_golden']).toBeTruthy();
      expect(i18n[lang]['ui.travel.encounter_golden']).toBeTruthy();
    }
  });
});
