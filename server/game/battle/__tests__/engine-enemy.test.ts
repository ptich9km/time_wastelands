import { describe, it, expect, beforeAll } from 'vitest';
import { mobNpcApMax } from '../../entities/npc-stats';
import path from 'node:path';
import { runEnemyTurn } from '../engine';
import { decideMobAction } from '../ai';
import type { BattleState, Obstacle, Participant } from '../state';
import { initialZoneHp } from '../formulas';
import { loadGameData } from '../../../schemas/loader';
import { loadI18n, setI18n } from '../../../i18n';

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;

beforeAll(() => {
  setI18n(loadI18n(path.join(ROOT, 'data')));
});

const NOW = '2026-01-01T00:00:00.000Z';

function playerFixture(over: Partial<Participant> = {}): Participant {
  return {
    id: 'player',
    kind: 'player',
    refId: '1',
    stats: { str: 3, agi: 3, int: 3, end: 3, per: 0, intel: 0 },
    hp: 65,
    hpMax: 65,
    zoneHp: initialZoneHp(65),
    ap: 21,
    apMax: 21,
    hex: { q: 1, r: 3 },
    position: 'stand',
    facing: 0,
    equipment: {
      weaponId: 'rusty_pipe',
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    effects: [],
    characterName: 'Test',
    ...over,
  };
}

function mobFixture(
  id: string,
  mobId: string,
  hex: { q: number; r: number },
  over: Partial<Participant> = {},
): Participant {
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
    facing: 0,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects: [],
    mobLevel: def.level,
    mobNameKey: def.nameKey,
    ...over,
  };
}

function makeState(participants: Participant[], obstacles: Obstacle[] = []): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase: 'enemy_turn',
    map: { width: 10, height: 10, obstacles },
    participants,
    turnOrder: participants.map((p) => p.id),
    currentActorId: 'player',
    log: [],
    context: { locationId: 'zarya', isAmbush: false, cover: false, timeOfDay: 'day' },
    healLimit: { current: 50, max: 97, regenPerRound: 13 },
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function run(state: BattleState, rngValues: number[] = [0]) {
  let i = 0;
  const rng = () => (i < rngValues.length ? rngValues[i++] : 0.99);
  return runEnemyTurn({ state, config, items, mobs, rng, lang: 'ru' });
}

function playerOf(state: BattleState): Participant {
  return state.participants.find((p) => p.kind === 'player')!;
}

function mobOf(state: BattleState, id = 'mob_1'): Participant {
  return state.participants.find((p) => p.id === id)!;
}

const wall = (q: number, r: number): Obstacle => ({
  hex: { q, r },
  type: 'wall',
  blocksLos: true,
  blocksMove: true,
  blocksMelee: true,
});

describe('runEnemyTurn: aggressive mobs', () => {
  it('1 моб в упор, ap 17 → 2 атаки (hit + miss), игрок теряет HP, раунд +1, ОД восстановлены, healLimit +13', () => {
    const state = makeState([playerFixture(), mobFixture('mob_1', 'pipe_rat', { q: 2, r: 3 })]);
    state.round = 1;
    const { newState, logEntries } = run(state, [0, 0, 0, 0.99, 0.99, 0, 0.99]);

    expect(playerOf(newState).hp).toBe(61); // pipe_rat 4..8, min roll = 4
    expect(newState.round).toBe(2);
    expect(playerOf(newState).ap).toBe(21);
    expect(mobOf(newState).ap).toBe(mobOf(newState).apMax);
    expect(newState.healLimit.current).toBe(63); // 50 + 13
    expect(newState.phase).toBe('player_turn');
    expect(newState.currentActorId).toBe('player');
    // v1.57: 17 AP = 15 + 2*END covers two 8-AP attacks; the second one misses on rng 0.99.
    expect(logEntries.map((e) => e.type)).toEqual(['hit', 'miss', 'system']);
    expect(logEntries[0].actor).toBe('mob_1');
    // Leftover AP after the strike must not add a misleading "waits" line.
    expect(logEntries.some((e) => e.text.includes('выжидает'))).toBe(false);
  });

  it('1 моб далеко (distance 5, ap 17) → 4 move, дистанция −4', () => {
    const state = makeState([playerFixture(), mobFixture('mob_1', 'pipe_rat', { q: 6, r: 3 })]);
    const { newState, logEntries } = run(state);

    expect(mobOf(newState).hex).toEqual({ q: 2, r: 3 }); // 6→5→4→3→2 (4 moves × 4 AP = 16 ≤ 17)
    expect(logEntries.filter((e) => e.type === 'info')).toHaveLength(4);
    expect(logEntries.filter((e) => e.type === 'hit')).toHaveLength(0);
  });

  it('стрелок (distance 4, range 3) → 1 move + 1 shoot', () => {
    const state = makeState([
      playerFixture(),
      mobFixture('mob_1', 'bandit_shooter', { q: 5, r: 3 }, {
        abilityCooldowns: { aimed_shot: 2 },
      }),
    ]);
    const { newState, logEntries } = run(state, [0, 0, 0.99, 0.99]);

    expect(mobOf(newState).hex).toEqual({ q: 4, r: 3 });
    expect(playerOf(newState).hp).toBeLessThan(65);
    expect(logEntries.some((e) => e.type === 'hit')).toBe(true);
    expect(logEntries.filter((e) => e.type === 'info')).toHaveLength(1);
  });

  it('2 моба в упор → оба атакуют (мультидействия за счёт ОД)', () => {
    const state = makeState([
      playerFixture(),
      mobFixture('mob_1', 'pipe_rat', { q: 2, r: 3 }),
      mobFixture('mob_2', 'ash_dog', { q: 2, r: 4 }),
    ]);
    state.turnOrder = ['player', 'mob_1', 'mob_2'];
    const rngValues = Array.from({ length: 4 }, () => [0, 0, 0, 0.99]).flat();
    const { newState, logEntries } = run(state, rngValues);

    expect(playerOf(newState).hp).toBeLessThan(65);
    const attackers = new Set(
      logEntries
        .filter((entry) => ['hit', 'crit', 'miss'].includes(entry.type))
        .map((entry) => entry.actor),
    );
    expect(attackers.has('mob_1')).toBe(true);
    expect(attackers.has('mob_2')).toBe(true);
  });

  it('не стреляет сквозь стену (нет LOS, мало ОД до выстрела)', () => {
    const state = makeState(
      [
        playerFixture(),
        mobFixture('mob_1', 'bandit_shooter', { q: 3, r: 3 }, { ap: 8, apMax: 8 }),
      ],
      [wall(2, 3)],
    );
    const { newState, logEntries } = run(state, [0, 0, 0.99, 0.99]);

    expect(playerOf(newState).hp).toBe(65);
    expect(logEntries.some((e) => e.type === 'hit' || e.type === 'crit')).toBe(false);
    expect(logEntries.some((e) => e.type === 'info')).toBe(true); // it moved
  });

  it('не входит в занятый гекс', () => {
    const state = makeState([
      playerFixture({ hex: { q: 0, r: 3 } }),
      mobFixture('mob_1', 'pipe_rat', { q: 3, r: 3 }),
      mobFixture('mob_2', 'ash_dog', { q: 2, r: 3 }),
    ]);
    state.turnOrder = ['player', 'mob_1', 'mob_2'];
    const decision = decideMobAction({
      mob: state.participants[1],
      state,
      items,
      mobs,
      config,
      rng: () => 0,
    });
    expect(decision.type).toBe('move');
    if (decision.type === 'move') {
      expect(decision.to).not.toEqual({ q: 2, r: 3 });
    }

    const { newState } = run(state);
    const keys = newState.participants.map((p) => `${p.hex.q},${p.hex.r}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('runEnemyTurn: telegraphed abilities', () => {
  it('queues slam below 50% HP and resolves it on the next enemy turn', () => {
    const mob = mobFixture('mob_1', 'rust_hulk', { q: 3, r: 3 }, { hp: 40, hpMax: 90 });
    const state = makeState([playerFixture(), mob]);
    const queued = run(state, [0]);
    expect(mobOf(queued.newState).pendingAbility).toMatchObject({
      id: 'slam',
      targetHex: { q: 1, r: 3 },
      radius: 1,
    });
    expect(queued.logEntries.some((e) => e.text.includes('готовит'))).toBe(true);
    expect(queued.logEntries.some((e) => e.text.includes('вторую фазу'))).toBe(true);
    expect(mobOf(queued.newState).bossPhase).toBe(2);
    expect(queued.newState.phase).toBe('player_turn');

    const nextTurn = { ...queued.newState, phase: 'enemy_turn' as const };
    const resolved = run(nextTurn, [0.99, 0.99, 0.99, 0.99]);
    // Two unarmoured players would take at most 18 * 1.4 * 2 = 50 from slam.
    expect(playerOf(resolved.newState).hp).toBeLessThan(65);
    const slamHit = resolved.logEntries.find(
      (entry) => entry.type === 'hit' && entry.meta?.abilityId === 'slam',
    );
    expect(slamHit?.meta?.damage).toBe(50);
    expect(
      playerOf(resolved.newState).effects.some((e) => e.kind === 'bleed'),
    ).toBe(true);
    expect(mobOf(resolved.newState).pendingAbility).toBeUndefined();
  });

  it('resolves a support heal on the wounded ally', () => {
    const healer = mobFixture('mob_1', 'spore_priest', { q: 5, r: 3 });
    const wounded = mobFixture('mob_2', 'bandit_scout', { q: 5, r: 4 }, {
      hp: 10,
      hpMax: 30,
    });
    const state = makeState([playerFixture(), healer, wounded]);
    const queued = run(state, [0]);
    expect(mobOf(queued.newState).pendingAbility).toMatchObject({
      id: 'spore_mend',
      targetHex: { q: 5, r: 4 },
      harmless: true,
    });

    const nextTurn = { ...queued.newState, phase: 'enemy_turn' as const };
    const resolved = run(nextTurn, [0]);
    const healed = resolved.newState.participants.find((p) => p.id === 'mob_2')!;
    expect(healed.hp).toBe(26);
    expect(resolved.logEntries.some((entry) => entry.type === 'heal')).toBe(true);
  });

  it('resolves a war cry as an AP buff for nearby allies', () => {
    const leader = mobFixture('mob_1', 'marauder', { q: 5, r: 3 });
    const ally = mobFixture('mob_2', 'bandit_scout', { q: 5, r: 4 }, { ap: 0 });
    const state = makeState([playerFixture(), leader, ally]);
    const queued = run(state, [0]);
    expect(mobOf(queued.newState).pendingAbility).toMatchObject({
      id: 'warcry',
      targetHex: { q: 5, r: 3 },
      harmless: true,
    });
    const supportLog = queued.logEntries.find((entry) => entry.text.includes('готовит'));
    expect(supportLog?.text).toContain('Боевой клич');
    expect(supportLog?.text).not.toContain('Уйдите');

    const nextTurn = {
      ...queued.newState,
      phase: 'enemy_turn' as const,
      participants: queued.newState.participants.map((p) =>
        p.id === 'mob_2' ? { ...p, hex: { q: 5, r: 4 } } : p,
      ),
    };
    const resolved = run(nextTurn, [0]);
    const buffed = resolved.newState.participants.find((p) => p.id === 'mob_2')!;
    const buff = buffed.effects.find((effect) => effect.id === 'mob_ability_warcry');
    expect(buff).toBeDefined();
    expect(buff!.payload).toMatchObject({ apBonus: 2 });
    expect(resolved.logEntries.some((entry) => entry.text.includes('AP'))).toBe(true);
  });

  it('lets the player leave the marked slam area', () => {
    const mob = mobFixture('mob_1', 'rust_hulk', { q: 3, r: 3 }, { hp: 40, hpMax: 90 });
    const state = makeState([playerFixture(), mob]);
    const queued = run(state, [0]);
    const escaped = {
      ...queued.newState,
      phase: 'enemy_turn' as const,
      participants: queued.newState.participants.map((p) =>
        p.kind === 'player' ? { ...p, hex: { q: 8, r: 8 } } : p,
      ),
    };
    const resolved = run(escaped, [0, 0, 0.99]);
    expect(playerOf(resolved.newState).hp).toBe(65);
    expect(resolved.logEntries.some((e) => e.type === 'miss')).toBe(true);
  });
});

describe('runEnemyTurn: смерть игрока', () => {
  it('игрок умирает → status defeat, phase finished', () => {
    const state = makeState([
      playerFixture({ hp: 2 }),
      mobFixture('mob_1', 'pipe_rat', { q: 2, r: 3 }),
    ]);
    const { newState, logEntries } = run(state, [0, 0, 0.99, 0.99]);

    expect(playerOf(newState).hp).toBe(0);
    expect(newState.status).toBe('defeat');
    expect(newState.result).toBe('defeat');
    expect(newState.phase).toBe('finished');
    expect(logEntries.some((e) => e.type === 'death')).toBe(true);
    expect(logEntries.some((e) => e.text === 'Вы погибли.')).toBe(true);
  });
});

describe('runEnemyTurn: раунд и состояние', () => {
  it('раунд увеличивается ровно на 1 за вызов', () => {
    const state = makeState([playerFixture(), mobFixture('mob_1', 'pipe_rat', { q: 9, r: 9 })]);
    state.round = 4;
    expect(run(state).newState.round).toBe(5);
  });

  it('healLimit не превышает max', () => {
    const state = makeState([playerFixture(), mobFixture('mob_1', 'pipe_rat', { q: 9, r: 9 })]);
    state.healLimit.current = 90;
    expect(run(state).newState.healLimit.current).toBe(97);
  });

  it('ОД всех участников = apMax после хода мобов', () => {
    const state = makeState([
      playerFixture({ ap: 3 }),
      mobFixture('mob_1', 'pipe_rat', { q: 9, r: 9 }),
    ]);
    const { newState } = run(state);
    for (const p of newState.participants) {
      expect(p.ap).toBe(p.apMax);
    }
  });

  it('apBonus добавляется к стартовому ОД и тикает', () => {
    const state = makeState([playerFixture(), mobFixture('mob_1', 'pipe_rat', { q: 9, r: 9 })]);
    playerOf(state).effects.push({
      id: 'combat_stim',
      kind: 'buff',
      ttlRounds: 3,
      payload: { apBonus: 6 },
    });
    const { newState } = run(state);
    expect(playerOf(newState).ap).toBe(playerOf(newState).apMax + 6);
    expect(playerOf(newState).effects[0].ttlRounds).toBe(2);
  });

  it('после истечения apBonus ОД возвращается к apMax', () => {
    const state = makeState([playerFixture(), mobFixture('mob_1', 'pipe_rat', { q: 9, r: 9 })]);
    playerOf(state).effects.push({
      id: 'combat_stim',
      kind: 'buff',
      ttlRounds: 1,
      payload: { apBonus: 6 },
    });
    const first = run(state).newState;
    // Last buffed round: AP is already set, effect expires at its end.
    expect(playerOf(first).effects).toHaveLength(0);
    expect(playerOf(first).ap).toBe(playerOf(first).apMax + 6);

    first.phase = 'enemy_turn';
    const second = run(first).newState;
    expect(playerOf(second).ap).toBe(playerOf(second).apMax);
  });

  it('эффекты тикают и истекают на новом раунде', () => {
    const state = makeState([playerFixture(), mobFixture('mob_1', 'pipe_rat', { q: 9, r: 9 })]);
    playerOf(state).effects.push({
      id: 'aim',
      kind: 'buff',
      ttlRounds: 1,
      payload: { hitBonus: 15 },
    });
    const { newState } = run(state);
    expect(playerOf(newState).effects).toHaveLength(0);
  });

  it('phase player_turn → state как есть, пустой лог', () => {
    const state = makeState([playerFixture(), mobFixture('mob_1', 'pipe_rat', { q: 2, r: 3 })]);
    state.phase = 'player_turn';
    const before = structuredClone(state);
    const { newState, logEntries } = run(state);
    expect(logEntries).toHaveLength(0);
    expect(newState).toEqual(before);
  });

  it('мёртвые мобы пропускаются', () => {
    const state = makeState([
      playerFixture(),
      mobFixture('mob_1', 'pipe_rat', { q: 2, r: 3 }, { hp: 0 }),
      mobFixture('mob_2', 'ash_dog', { q: 2, r: 4 }),
    ]);
    state.turnOrder = ['player', 'mob_1', 'mob_2'];
    const { newState, logEntries } = run(state, [0, 0, 0.99, 0.99]);

    // Only mob_2 acted.
    expect(logEntries.filter((e) => e.actor === 'mob_1')).toHaveLength(0);
    expect(logEntries.filter((e) => e.actor === 'mob_2').length).toBeGreaterThan(0);
    expect(mobOf(newState, 'mob_1').hp).toBe(0);
  });
});

describe('runEnemyTurn: mob rocket blast (v0.52)', () => {
  const launcher = {
    weaponId: 'rpg7',
    armor: { head: null, torso: null, arms: null, legs: null },
  };

  it('a mob with a launcher also damages the hexes around its target', () => {
    // Player at (2,3), the rocket mob at range 2, and a friendly mob standing
    // next to the player: the blast must hit the neighbour, not only the target.
    const shooter = mobFixture('mob_1', 'cultist', { q: 4, r: 3 }, {
      ap: 8,
      apMax: 8,
      equipment: launcher,
    });
    const neighbour = mobFixture('mob_2', 'cultist', { q: 3, r: 3 }, { ap: 0, apMax: 8 });
    const state = makeState([playerFixture({ hex: { q: 2, r: 3 } }), shooter, neighbour]);
    state.turnOrder = ['mob_1', 'mob_2'];
    const neighbourHpBefore = neighbour.hp;

    const { newState, logEntries } = run(state, [0.1, 0.5, 0.1, 0.5]);

    expect(logEntries.some((entry) => entry.meta?.blast)).toBe(true);
    expect(mobOf(newState, 'mob_2').hp).toBeLessThan(neighbourHpBefore);
  });

  it('a mob without a launcher stays single-target', () => {
    const shooter = mobFixture('mob_1', 'cultist', { q: 4, r: 3 }, { ap: 8, apMax: 8 });
    const neighbour = mobFixture('mob_2', 'cultist', { q: 3, r: 3 }, { ap: 0, apMax: 8 });
    const state = makeState([playerFixture({ hex: { q: 2, r: 3 } }), shooter, neighbour]);
    state.turnOrder = ['mob_1', 'mob_2'];
    const neighbourHpBefore = neighbour.hp;

    const { newState, logEntries } = run(state, [0.1, 0.5, 0.1, 0.5]);

    expect(logEntries.some((entry) => entry.meta?.blast)).toBe(false);
    expect(mobOf(newState, 'mob_2').hp).toBe(neighbourHpBefore);
  });
});


describe('v1.58 zero damage after armor', () => {
  it('logs a hit with damage 0 and leaves HP unchanged when armor fully absorbs it', () => {
    const ashDog = mobs.find((m) => m.id === 'ash_dog')!;
    const zeroMob = {
      ...ashDog,
      attack: { ...ashDog.attack, min: 1, max: 1, pen: 0 },
    };
    const state = makeState([
      playerFixture({ armorBonusFlat: 500 }),
      mobFixture('mob_1', 'ash_dog', { q: 2, r: 3 }, { ap: 8, apMax: 8 }),
    ]);
    const result = runEnemyTurn({
      state,
      config,
      items,
      mobs: [zeroMob],
      // zone torso, hit, min damage 1, non-crit, no penetration
      rng: (() => {
        let i = 0;
        const values = [0, 0, 0, 0.99, 0.99];
        return () => (i < values.length ? values[i++] : 0.99);
      })(),
      lang: 'ru',
    });
    expect(playerOf(result.newState).hp).toBe(65);
    const hit = result.logEntries.find((entry) => entry.type === 'hit');
    expect(hit).toBeTruthy();
    expect(hit!.meta?.damage).toBe(0);
  });
});
