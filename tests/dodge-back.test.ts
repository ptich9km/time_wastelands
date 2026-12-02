// v0.2-A3: a shot in the back disables the target's dodge (agility).

import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { applyAction, shootChance } from '../server/game/battle/engine';
import {
  hitChance,
  initialZoneHp,
  type HitChanceParams,
} from '../server/game/battle/formulas';
import type { BattleState, Effect, Participant } from '../server/game/battle/state';
import type { Action } from '../server/game/battle/actions';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;
const pistol = items.find((item) => item.id === 'army_pistol')!;
if (pistol.type !== 'weapon') throw new Error('test fixture: army_pistol is not a weapon');

beforeAll(() => {
  setI18n(loadI18n(DATA_DIR));
});

const NOW = '2026-01-01T00:00:00.000Z';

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

function mobFixture(over: Partial<Participant> = {}): Participant {
  const def = mobs.find((m) => m.id === 'pipe_rat')!;
  return {
    id: 'mob_1',
    kind: 'mob',
    refId: def.id,
    stats: { ...def.stats },
    hp: def.hp,
    hpMax: def.hp,
    zoneHp: initialZoneHp(def.hp),
    ap: def.moveAp + def.attackAp,
    apMax: def.moveAp + def.attackAp,
    hex: { q: 3, r: 3 },
    position: 'stand',
    facing: 0,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects: [],
    mobLevel: def.level,
    mobNameKey: def.nameKey,
    ...over,
  };
}

function makeState(participants: Participant[]): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase: 'player_turn',
    map: { width: 12, height: 12, obstacles: [] },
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

function act(state: BattleState, action: Action, rngValues: number[] = [0]) {
  let i = 0;
  const rng = () => (i < rngValues.length ? rngValues[i++] : 0.99);
  return applyAction({ state, action, config, items, mobs, rng, lang: 'ru' });
}

function hitParams(over: Partial<HitChanceParams> = {}): HitChanceParams {
  return {
    perAttacker: 1,
    agiTarget: 10,
    zone: 'torso',
    distanceHexes: 3,
    weapon: { range: 8, spread: 30, sniper: false },
    positionAttacker: 'stand',
    positionTarget: 'stand',
    coverTarget: false,
    config: config.hit,
    perConfig: config.per,
    sniperConfig: config.distance.sniper,
    ...over,
  };
}

function effect(id: string, payload: Record<string, unknown> = {}): Effect {
  return { id, kind: 'debuff', ttlRounds: 999, payload };
}

describe('hitChance: dodge and hit angle', () => {
  it('angle back → dodgeTarget 0 and the agility ratio drops out', () => {
    const front = hitChance(hitParams({ angle: 'front' }));
    const back = hitChance(hitParams({ angle: 'back' }));

    expect(back.dodgeTarget).toBe(0);
    expect(front.dodgeTarget).toBe(10);

    const expectedBack =
      100 * (1 / 1) * back.zoneMod * back.distanceMod * back.positionMod * back.coverMod;
    expect(back.chance).toBeCloseTo(expectedBack, 5);
    expect(back.chance).toBeGreaterThan(front.chance);
    // 1 PER vs 10 AGI front: the ratio 0.1 is floored to 0.2 (v0.5-fix) → 16%,
    // the same shot in the back ignores dodge → 80%.
    expect(front.chance).toBeCloseTo(16, 5);
    expect(back.chance).toBeCloseTo(80, 5);
  });

  it('angle front keeps normal dodge', () => {
    const res = hitChance(hitParams({ angle: 'front' }));
    expect(res.dodgeTarget).toBe(10);
    // v0.5-fix: PER/AGI = 0.1 is floored to the 0.2 minimum ratio.
    expect(res.chance).toBeCloseTo(100 * 0.2 * res.zoneMod * res.distanceMod, 5);
  });

  it('angle side keeps normal dodge (only back disables it)', () => {
    const side = hitChance(hitParams({ angle: 'side' }));
    const front = hitChance(hitParams({ angle: 'front' }));
    expect(side.dodgeTarget).toBe(10);
    expect(side.chance).toBeCloseTo(front.chance, 5);
  });

  it('angle back + run still applies the position penalty', () => {
    const backStand = hitChance(hitParams({ angle: 'back' }));
    const backRun = hitChance(hitParams({ angle: 'back', positionTarget: 'run' }));

    expect(backRun.dodgeTarget).toBe(0);
    // run: enemyPenalty -30 → ×0.7
    expect(backRun.positionMod).toBeCloseTo(0.7, 5);
    expect(backRun.chance).toBeCloseTo(backStand.chance * 0.7, 5);
  });

  it('angle back + leg_broken still applies the dodge penalty (it is an injury)', () => {
    const params = hitParams({ angle: 'back', distanceHexes: 7 });
    const base = hitChance(params);
    const broken = hitChance({ ...params, targetDodgePenalty: 40 });

    expect(broken.dodgeTarget).toBe(0);
    expect(broken.chance).toBeCloseTo(base.chance + 40, 5);
    expect(base.chance).toBeCloseTo(40, 5);
    expect(broken.chance).toBeCloseTo(80, 5);
  });
});

describe('applyAction: back shots bypass dodge', () => {
  it('back hit still lands on an agile target at point blank', () => {
    // Adjacent point-blank torso chance is 95; roll 0.94 still hits.
    const res = act(
      makeState([
        playerFixture(),
        mobFixture({
          hex: { q: 2, r: 3 },
          facing: 0,
          stats: { ...mobFixture().stats, agi: 99 },
        }),
      ]),
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
      [0.94, 0.5, 0.99, 0.99, 0.99],
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const target = res.newState.participants.find((p) => p.kind === 'mob')!;
    expect(target.hp).toBeLessThan(mobFixture().hp);
  });

  it('front shot lets the target dodge (chance < 100, high roll misses)', () => {
    const state = makeState([playerFixture(), mobFixture({ facing: 3 })]);
    const chance = shootChance({
      player: playerFixture(),
      target: mobFixture({ facing: 3 }),
      weapon: pistol,
      zone: 'torso',
      distanceHexes: 2,
      config,
      angle: 'front',
    });
    expect(chance).toBeLessThan(100);

    const res = act(state, { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, [0.95]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const target = res.newState.participants.find((p) => p.kind === 'mob')!;
    expect(target.hp).toBe(mobFixture().hp);
  });

  it('back hit logs the disabled-dodge message', () => {
    const res = act(
      makeState([playerFixture(), mobFixture({ hex: { q: 2, r: 3 }, facing: 0 })]),
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
      [0, 0.5, 0.99, 0.99, 0.99],
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(
      res.logEntries.some((entry) => entry.text.includes('уклонение не работает')),
    ).toBe(true);
  });
});
