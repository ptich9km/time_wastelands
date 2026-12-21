// v1.07: robot laser mechanic — telegraphed line, line dodge/LOS, cooldown,
// short beam fallback, piercing STM32, laser mark and active-telegraph cap.

import { beforeAll, describe, expect, it } from 'vitest';
import { mobNpcApMax } from '../server/game/entities/npc-stats';
import path from 'node:path';
import { runEnemyTurn } from '../server/game/battle/engine';
import type { BattleState, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(ROOT);
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;
const NOW = '2026-01-01T00:00:00.000Z';

beforeAll(() => {
  setI18n(loadI18n(ROOT));
});

function player(over: Partial<Participant> = {}): Participant {
  return {
    id: 'player',
    kind: 'player',
    refId: '1',
    stats: { str: 5, agi: 5, int: 5, end: 5, per: 5, intel: 5 },
    hp: 500,
    hpMax: 500,
    zoneHp: initialZoneHp(500),
    ap: 21,
    apMax: 21,
    hex: { q: 1, r: 2 },
    position: 'stand',
    facing: 0,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects: [],
    characterName: 'Test',
    side: 'player',
    ...over,
  };
}

function mob(id: string, over: Partial<Participant> = {}): Participant {
  const def = mobs.find((entry) => entry.id === id)!;
  return {
    id: 'mob_1',
    kind: 'mob',
    refId: id,
    stats: { ...def.stats },
    hp: def.hp,
    hpMax: def.hp,
    zoneHp: initialZoneHp(def.hp),
    ap: mobNpcApMax(def),
    apMax: mobNpcApMax(def),
    hex: { q: 4, r: 2 },
    position: 'stand',
    facing: 3,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects: [],
    mobLevel: def.level,
    mobNameKey: def.nameKey,
    side: 'enemy',
    ...over,
  };
}

function makeState(participants: Participant[], obstacles: BattleState['map']['obstacles'] = []): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase: 'enemy_turn',
    map: { width: 10, height: 6, obstacles },
    participants,
    turnOrder: participants.map((entry) => entry.id),
    currentActorId: 'player',
    log: [],
    context: { locationId: 'rusty_factory', isAmbush: false, cover: false, timeOfDay: 'day' },
    healLimit: { current: 50, max: 97, regenPerRound: 13 },
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function enemyTurn(state: BattleState) {
  return runEnemyTurn({
    state: { ...state, phase: 'enemy_turn' },
    config,
    items,
    mobs,
    rng: () => 0.5,
    lang: 'ru',
  }).newState;
}

describe('v1.07 robot laser data', () => {
  it('gives every robot mob a laser profile and localized keys', () => {
    const robots = gameData.mobs.mobs.filter((entry) => entry.tags.includes('robot'));
    expect(robots.length).toBeGreaterThan(5);
    const ru = gameData.i18n.ru as unknown as Record<string, string>;
    const en = gameData.i18n.en as unknown as Record<string, string>;
    for (const robot of robots) {
      const laser = robot.abilities.find((entry) => entry.kind === 'laser');
      expect(laser, robot.id).toBeDefined();
      expect(laser?.telegraph, robot.id).toBe(true);
      expect(laser?.range, robot.id).toBeGreaterThan(1);
      expect(laser?.shortRange, robot.id).toBeGreaterThanOrEqual(1);
      expect(laser?.shortRange, robot.id).toBeLessThan(laser?.range ?? 0);
      expect(laser?.shortDamageMult, robot.id).toBeLessThan(1);
      expect(laser?.cooldown, robot.id).toBeGreaterThanOrEqual(2);
      expect(ru[laser!.nameKey], robot.id).toBeTruthy();
      expect(en[laser!.nameKey], robot.id).toBeTruthy();
      expect(ru[laser!.descriptionKey!], robot.id).toBeTruthy();
      expect(en[laser!.descriptionKey!], robot.id).toBeTruthy();
    }
  });

  it('ships the chassis variations from the robot race contract', () => {
    const byId = new Map(mobs.map((entry) => [entry.id, entry]));
    const laserOf = (id: string) => byId.get(id)!.abilities.find((a) => a.kind === 'laser')!;
    expect(laserOf('robot_stm32').pierce).toBe(true);
    expect(laserOf('robot_integral').width).toBeGreaterThan(0);
    for (const robot of mobs.filter((entry) => entry.tags.includes('robot'))) {
      const laser = robot.abilities.find((a) => a.kind === 'laser');
      if (laser) expect(laser.chargeRounds, robot.id).toBe(1);
    }
    expect(laserOf('robot_orange_pi').markTarget).toBe(true);
    expect(laserOf('robot_raspberry_pi').range).toBeGreaterThan(laserOf('robot_arduino').range);
  });
});

describe('v1.07 robot laser telegraph and resolution', () => {
  it('telegraphs a line with a turn to step out; moving off the line avoids the beam', () => {
    const first = enemyTurn(makeState([player(), mob('robot_stm32')]));
    const robot = first.participants.find((p) => p.id === 'mob_1')!;
    expect(robot.pendingAbility?.shape).toBe('line');
    expect(robot.pendingAbility?.path.length).toBeGreaterThan(0);
    expect(robot.pendingAbility?.axis.length).toBeGreaterThan(0);
    expect(first.log.some((entry) => entry.meta?.shape === 'line')).toBe(true);
    expect(robot.abilityCooldowns?.laser ?? 0).toBeGreaterThanOrEqual(0);

    // Player leaves the marked line before the next enemy turn.
    const moved = first.participants.map((entry) =>
      entry.id === 'player' ? { ...entry, hex: { q: 1, r: 0 } } : entry,
    );
    const second = enemyTurn({ ...first, participants: moved });
    expect(second.participants.find((p) => p.id === 'player')!.hp).toBe(500);
    expect(second.participants.find((p) => p.id === 'mob_1')!.pendingAbility).toBeUndefined();
    expect(second.log.some((entry) => entry.type === 'miss' && entry.meta?.laser === 'full')).toBe(true);
  });

  it('hits a target that stays on the line and ignores same-side robots', () => {
    const ally = mob('robot_arduino', { id: 'mob_ally', side: 'enemy', hex: { q: 2, r: 2 } });
    const first = enemyTurn(makeState([player(), mob('robot_stm32'), ally]));
    const second = enemyTurn(first);
    expect(second.participants.find((p) => p.id === 'player')!.hp).toBeLessThan(500);
    expect(second.participants.find((p) => p.id === 'mob_ally')!.hp).toBe(ally.hp);
    expect(
      second.log.some(
        (entry) => entry.type === 'hit' && entry.meta?.laser === 'full' && entry.meta?.targetId === 'player',
      ),
    ).toBe(true);
  });

  it('misses when an obstacle breaks line of sight before the beam fires', () => {
    const first = enemyTurn(makeState([player(), mob('robot_stm32')]));
    const withWall = {
      ...first,
      map: {
        ...first.map,
        obstacles: [{
          hex: { q: 2, r: 2 },
          type: 'wall' as const,
          blocksLos: true,
          blocksMove: true,
          blocksMelee: true,
        }],
      },
    };
    const second = enemyTurn(withWall);
    expect(second.participants.find((p) => p.id === 'player')!.hp).toBe(500);
    expect(second.log.some((entry) => entry.type === 'miss' && entry.meta?.laser === 'full')).toBe(true);
  });

  it('piercing STM32 hits two targets on the line; non-piercing stops at the first', () => {
    const secondTarget = player({ id: 'player_2', refId: '2', hex: { q: 1, r: 2 } });
    const firstTarget = player({ id: 'player_3', refId: '3', hex: { q: 2, r: 2 } });
    const stm = makeState([firstTarget, secondTarget, mob('robot_stm32')]);
    // The robot is at 4,2; the nearest target is 2,2, and the axis continues to 1,2.
    const afterStm = enemyTurn(enemyTurn(stm));
    expect(afterStm.participants.find((p) => p.id === 'player_3')!.hp).toBeLessThan(500);
    expect(afterStm.participants.find((p) => p.id === 'player_2')!.hp).toBeLessThan(500);

    const nonPiercing = enemyTurn(enemyTurn(makeState([firstTarget, secondTarget, mob('robot_arduino')])));
    // Arduino's cooldown/range profile ends at the nearest target; both may be
    // in range but only the first target on the axis is hit by its 2-hex reach.
    expect(nonPiercing.participants.find((p) => p.id === 'player_3')!.hp).toBeLessThan(500);
    expect(nonPiercing.participants.find((p) => p.id === 'player_2')!.hp).toBe(500);
  });

  it('enters a short-beam cooldown after firing and returns to telegraphing afterwards', () => {
    let state = makeState([player(), mob('robot_stm32')]);
    state = enemyTurn(state); // round 1: telegraph
    expect(state.participants.find((p) => p.id === 'mob_1')!.pendingAbility?.shape).toBe('line');
    state = enemyTurn(state); // round 2: resolve, cooldown starts
    const afterResolve = state.participants.find((p) => p.id === 'mob_1')!;
    expect(afterResolve.pendingAbility).toBeUndefined();
    expect(afterResolve.abilityCooldowns?.laser ?? 0).toBeGreaterThan(0);
    state = enemyTurn(state); // round 3: short beam, no telegraph
    expect(state.participants.find((p) => p.id === 'mob_1')!.pendingAbility).toBeUndefined();
    expect(state.log.some((entry) => entry.meta?.laser === 'short')).toBe(true);
    // Keep going until the full laser locks again.
    let lockedAgain = false;
    for (let i = 0; i < 5; i += 1) {
      state = enemyTurn(state);
      if (state.participants.find((p) => p.id === 'mob_1')!.pendingAbility?.shape === 'line') {
        lockedAgain = true;
        break;
      }
    }
    expect(lockedAgain).toBe(true);
  });

  it('keeps Integral laser visible for one turn and fires on the next', () => {
    let state = makeState([player(), mob('robot_integral')]);
    state = enemyTurn(state); // round 1: telegraph
    expect(state.participants.find((p) => p.id === 'mob_1')!.pendingAbility).toMatchObject({
      shape: 'line',
    });
    expect(state.participants.find((p) => p.id === 'player')!.hp).toBe(500);
    state = enemyTurn(state); // round 2: beam fires
    expect(state.participants.find((p) => p.id === 'mob_1')!.pendingAbility).toBeUndefined();
    expect(state.participants.find((p) => p.id === 'player')!.hp).toBeLessThan(500);
  });

  it('aimed shot telegraphs and damages the whole line', () => {
    const front = player({ id: 'player', hex: { q: 3, r: 2 } });
    const back = player({ id: 'player_2', refId: '2', hex: { q: 1, r: 2 } });
    const shooter = mob('bandit_shooter', { hex: { q: 5, r: 2 } });
    const first = enemyTurn(makeState([front, back, shooter]));
    const pending = first.participants.find((p) => p.id === 'mob_1')!.pendingAbility;
    expect(pending?.shape).toBe('line');
    expect(pending?.axis.map((h) => `${h.q},${h.r}`)).toEqual([
      '4,2',
      '3,2',
      '2,2',
      '1,2',
      '0,2',
    ]);
    expect(first.participants.find((p) => p.id === 'player')!.hp).toBe(500);
    expect(first.participants.find((p) => p.id === 'player_2')!.hp).toBe(500);

    const second = enemyTurn(first);
    expect(second.participants.find((p) => p.id === 'player')!.hp).toBeLessThan(500);
    expect(second.participants.find((p) => p.id === 'player_2')!.hp).toBeLessThan(500);
  });

  it('caps active laser telegraphs from one side to two', () => {
    const robots = [
      mob('robot_stm32', { id: 'mob_1', hex: { q: 4, r: 2 } }),
      mob('robot_stm32', { id: 'mob_2', hex: { q: 4, r: 1 } }),
      mob('robot_stm32', { id: 'mob_3', hex: { q: 4, r: 0 } }),
    ];
    const first = enemyTurn(makeState([player(), ...robots]));
    const pending = first.participants.filter((p) => p.pendingAbility?.shape === 'line');
    expect(pending).toHaveLength(2);
    // The third robot must not add a third telegraph; it gets a normal turn.
    expect(first.participants.find((p) => p.id === 'mob_3')!.pendingAbility).toBeUndefined();
    expect(first.log.some((entry) => entry.actor === 'mob_3')).toBe(true);
  });
});
