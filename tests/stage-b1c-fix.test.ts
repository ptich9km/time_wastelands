// v0.2-B1c-fix: armor_bonus_flat and initiative_bonus_flat are consumed by
// the battle engine, and the simulation can run with a perk build.

import { describe, it, expect, beforeAll } from 'vitest';
import { mobNpcApMax } from '../server/game/entities/npc-stats';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { buildBattleState } from '../server/game/battle/start';
import { applyAction, runEnemyTurn } from '../server/game/battle/engine';
import { armorAbsorb, initialZoneHp } from '../server/game/battle/formulas';
import type { BattleState, Participant } from '../server/game/battle/state';
import { getPerkBonuses } from '../server/game/entities/perk';
import type { Perk } from '../server/schemas/perks';
import { simulate, makeFighter, applyPerkBuild, PERK_BUILD } from '../server/scripts/sim';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;
const PERKS = gameData.perks.perks;

beforeAll(() => {
  setI18n(loadI18n(DATA_DIR));
});

const NOW = '2026-01-01T00:00:00.000Z';
const ZERO = getPerkBonuses([], PERKS);

function playerFixture(over: Partial<Participant> = {}): Participant {
  return {
    id: 'player',
    kind: 'player',
    refId: '1',
    stats: { str: 3, agi: 3, int: 3, end: 3, per: 10, intel: 0 },
    hp: 65,
    hpMax: 65,
    zoneHp: initialZoneHp(65),
    ap: 21,
    apMax: 21,
    hex: { q: 1, r: 3 },
    position: 'stand',
    facing: 0,
    equipment: {
      weaponId: 'army_pistol',
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    weaponCharges: 8,
    effects: [],
    characterName: 'Test',
    ...over,
  };
}

function mobFixture(id: string, mobId: string, hex: { q: number; r: number }): Participant {
  const def = mobs.find((m) => m.id === mobId)!;
  return {
    id,
    kind: 'mob',
    refId: def.id,
    stats: { ...def.stats },
    hp: def.hp,
    hpMax: def.hp,
    zoneHp: initialZoneHp(def.hp),
    ap: mobNpcApMax(def),
    apMax: mobNpcApMax(def),
    hex,
    position: 'stand',
    facing: 3,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects: [],
    mobLevel: def.level,
    mobNameKey: def.nameKey,
  };
}

function makeState(participants: Participant[], phase: BattleState['phase']): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase,
    map: { width: 10, height: 10, obstacles: [] },
    participants,
    turnOrder: participants.map((p) => p.id),
    currentActorId: phase === 'player_turn' ? 'player' : 'mob_1',
    log: [],
    context: { locationId: 'zarya', isAmbush: false, cover: false, timeOfDay: 'day' },
    healLimit: { current: 50, max: 97, regenPerRound: 13 },
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function rngFrom(values: number[]): () => number {
  let i = 0;
  return () => (i < values.length ? values[i++] : 0.99);
}

describe('armor_bonus_flat', () => {
  it('armorAbsorb: 80 + 10 flat считается как база 90', () => {
    const base = armorAbsorb({ armorValue: 80, weaponLevel: 5, angle: 'front', config: config.armor });
    const boosted = armorAbsorb({
      armorValue: 80,
      weaponLevel: 5,
      angle: 'front',
      config: config.armor,
      armorBonusFlat: 10,
    });
    // 80 → 50%; 90 → 56.25, diminishing → 53.125.
    expect(base).toBe(50);
    expect(boosted).toBeCloseTo(53.125, 6);
    expect(boosted).toBeGreaterThan(base);
  });

  it('applyAction shoot: перк стрелка не защищает моба (у мобов armorBonusFlat = 0)', () => {
    const shoot = (armorBonusFlat: number) => {
      const state = makeState(
        [playerFixture(), mobFixture('mob_1', 'pipe_rat', { q: 2, r: 3 })],
        'player_turn',
      );
      const result = applyAction({
        state,
        action: { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
        config,
        items,
        mobs,
        rng: rngFrom([0, 0, 0.99]),
        lang: 'ru',
        playerBonuses: { ...ZERO, armorBonusFlat },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('shoot failed');
      return result.newState.participants.find((p) => p.id === 'mob_1')!.hp;
    };

    expect(shoot(10)).toBe(shoot(0));
  });

  it('runEnemyTurn: +10 брони игрока уменьшает входящий урон', () => {
    const incoming = (armorBonusFlat: number) => {
      const state = makeState(
        [playerFixture(), mobFixture('mob_1', 'rust_hulk', { q: 2, r: 3 })],
        'enemy_turn',
      );
      const result = runEnemyTurn({
        state,
        config,
        items,
        mobs,
        rng: rngFrom([0, 0, 0, 0.99, 0.99, 0, 0.99]),
        lang: 'ru',
        playerBonuses: { ...ZERO, armorBonusFlat },
      });
      return result.newState.participants.find((p) => p.id === 'player')!.hp;
    };

    const without = incoming(0);
    const withArmor = incoming(10);
    expect(without).toBe(65 - 10); // rust_hulk min damage
    expect(withArmor).toBe(65 - 9); // 6.25% absorbed by 10 flat armor
    expect(withArmor).toBeGreaterThan(without);
  });
});

describe('initiative_bonus_flat', () => {
  it('buildBattleState: бонус инициативы добавляется к стартовым ОД', () => {
    const make = (initiativeBonusFlat: number) => {
      const db = openDb(':memory:');
      createCharacter(db, { name: 'Странник', startLocationId: gameData.world.startLocationId, items });
      const state = buildBattleState(
        db,
        gameData.world,
        getCharacter(db)!,
        [mobs.find((m) => m.id === 'pipe_rat')!],
        'ru',
        items,
        [],
        config,
        initiativeBonusFlat,
      );
      const player = state.participants.find((p) => p.kind === 'player')!;
      db.close();
      return { ap: player.ap, apMax: player.apMax };
    };

    const base = make(0);
    const boosted = make(5);
    expect(boosted.apMax - base.apMax).toBe(5);
    expect(boosted.ap - base.ap).toBe(5);
  });

  it('getPerkBonuses возвращает armorBonusFlat и initiativeBonusFlat', () => {
    const custom: Perk = {
      ...PERKS[0],
      id: 'fix_test',
      effects: [
        { type: 'armor_bonus_flat', value: 10 },
        { type: 'initiative_bonus_flat', value: 5 },
      ],
    };
    const bonuses = getPerkBonuses(['fix_test'], [custom]);
    expect(bonuses.armorBonusFlat).toBe(10);
    expect(bonuses.initiativeBonusFlat).toBe(5);
  });
});

describe('simulation with perks', () => {
  it('1v3 с пятью перками считается и не падает', () => {
    const db: Database.Database = openDb(':memory:');
    const base = makeFighter(db);
    const applied = applyPerkBuild(db, base, PERK_BUILD);
    expect(applied.bonuses.maxHpFlat).toBe(10);
    expect(applied.bonuses.apFlat).toBe(3);

    const result = simulate(
      db,
      applied.fighter,
      ['pipe_rat', 'pipe_rat', 'pipe_rat'],
      10,
      applied.bonuses,
    );
    expect(result.rounds).toHaveLength(10);
    expect(result.wins).toBeGreaterThanOrEqual(0);
    expect(result.wins).toBeLessThanOrEqual(10);
    db.close();
  });
});
