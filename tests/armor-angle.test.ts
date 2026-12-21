// v0.2-A2: armor angle — facing, getArmorAngle and angle-scaled armorAbsorb.

import { describe, it, expect, beforeAll } from 'vitest';
import { mobNpcApMax } from '../server/game/entities/npc-stats';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { applyAction, runEnemyTurn } from '../server/game/battle/engine';
import { armorAbsorb, getArmorAngle, initialZoneHp } from '../server/game/battle/formulas';
import type { BattleState, Participant } from '../server/game/battle/state';
import type { Action } from '../server/game/battle/actions';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;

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
    ap: mobNpcApMax(def),
    apMax: mobNpcApMax(def),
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

function makeState(participants: Participant[], phase: 'player_turn' | 'enemy_turn' = 'player_turn'): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase,
    map: { width: 8, height: 8, obstacles: [] },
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

function runEnemy(state: BattleState, rngValues: number[] = [0, 0, 0, 0.99, 0.99, 0, 0.99]) {
  let i = 0;
  const rng = () => (i < rngValues.length ? rngValues[i++] : 0.99);
  return runEnemyTurn({ state, config, items, mobs, rng, lang: 'ru' });
}

const absorb = (armorValue: number, angle: 'front' | 'side' | 'back', weaponLevel = 5) =>
  armorAbsorb({ armorValue, weaponLevel, angle, config: config.armor });

// --- getArmorAngle ---

describe('getArmorAngle', () => {
  const target = { q: 0, r: 0 };

  it('attacker прямо перед целью (diff 0) → front', () => {
    expect(
      getArmorAngle({ attackerHex: { q: 1, r: 0 }, targetHex: target, targetFacing: 0 }),
    ).toBe('front');
  });

  it('attacker сбоку (diff 2) → side', () => {
    expect(
      getArmorAngle({ attackerHex: { q: 0, r: -1 }, targetHex: target, targetFacing: 0 }),
    ).toBe('side');
  });

  it('attacker с другого бока (diff 4) → side', () => {
    expect(
      getArmorAngle({ attackerHex: { q: -1, r: 1 }, targetHex: target, targetFacing: 0 }),
    ).toBe('side');
  });

  it('attacker сзади (diff 3) → back', () => {
    expect(
      getArmorAngle({ attackerHex: { q: -1, r: 0 }, targetHex: target, targetFacing: 0 }),
    ).toBe('back');
  });

  it('attacker на том же гексе → front (в упор)', () => {
    expect(getArmorAngle({ attackerHex: target, targetHex: target, targetFacing: 3 })).toBe('front');
  });

  it('distance 1, прямо перед целью → front', () => {
    // Target faces W (3), attacker stands to the west.
    expect(
      getArmorAngle({ attackerHex: { q: -1, r: 0 }, targetHex: target, targetFacing: 3 }),
    ).toBe('front');
  });

  it('distance > 1 → приблизительное направление по пиксельному углу', () => {
    expect(
      getArmorAngle({ attackerHex: { q: 3, r: 0 }, targetHex: target, targetFacing: 0 }),
    ).toBe('front');
    expect(
      getArmorAngle({ attackerHex: { q: -3, r: 0 }, targetHex: target, targetFacing: 0 }),
    ).toBe('back');
  });
});

// --- armorAbsorb + angle ---

describe('armorAbsorb: угол брони', () => {
  it('конфиг: armor.angleMult = front 1.0, side 0.8, back 0.6', () => {
    expect(config.armor.angleMult).toEqual({ front: 1.0, side: 0.8, back: 0.6 });
  });

  it('base 80 front → 65 (после diminishing)', () => {
    // armorValue 140 × 50/80 = 87.5 → clamp 80 → diminishing 65.
    expect(absorb(140, 'front')).toBe(65);
  });

  it('base 80 side → 65 × 0.8 = 52', () => {
    expect(absorb(140, 'side')).toBe(52);
  });

  it('base 80 back → 65 × 0.6 = 39', () => {
    expect(absorb(140, 'back')).toBe(39);
  });

  it('base 30 front → 30 (без diminishing)', () => {
    // armorValue 48 × 50/80 = 30, below the 50% threshold.
    expect(absorb(48, 'front')).toBe(30);
  });

  it('base 30 side → 30 × 0.8 = 24', () => {
    expect(absorb(48, 'side')).toBe(24);
  });
});

// --- engine integration ---

describe('applyAction: facing и угол при выстреле', () => {
  it('facing обновляется при движении: move NE → facing 1', () => {
    const res = act(makeState([playerFixture(), mobFixture()]), {
      type: 'move',
      to: { q: 2, r: 2 },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const player = res.newState.participants.find((p) => p.kind === 'player')!;
    expect(player.facing).toBe(1);
  });

  it('facing обновляется при движении: move W → facing 3', () => {
    const first = act(makeState([playerFixture(), mobFixture()]), {
      type: 'move',
      to: { q: 2, r: 2 },
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = act(first.newState, { type: 'move', to: { q: 1, r: 2 } });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const player = second.newState.participants.find((p) => p.kind === 'player')!;
    expect(player.facing).toBe(3);
  });

  it('атака сзади → броня слабее, урон больше', () => {
    // Target faces E (0); the player shoots from the west → back.
    const backRes = act(
      makeState([
        playerFixture(),
        mobFixture({
          facing: 0,
          equipment: {
            weaponId: null,
            armor: { head: null, torso: 'hitech_vest', arms: null, legs: null },
          },
        }),
      ]),
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
      [0, 0.99, 0.99, 0.99, 0.99],
    );
    // Target faces W (3), attacker is to the west → front.
    const frontRes = act(
      makeState([
        playerFixture(),
        mobFixture({
          facing: 3,
          equipment: {
            weaponId: null,
            armor: { head: null, torso: 'hitech_vest', arms: null, legs: null },
          },
        }),
      ]),
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
      [0, 0.99, 0.99, 0.99, 0.99],
    );

    expect(backRes.ok).toBe(true);
    expect(frontRes.ok).toBe(true);
    if (!backRes.ok || !frontRes.ok) return;

    const backTarget = backRes.newState.participants.find((p) => p.kind === 'mob')!;
    const frontTarget = frontRes.newState.participants.find((p) => p.kind === 'mob')!;
    expect(backTarget.hp).toBeLessThan(frontTarget.hp);
    expect(backRes.logEntries.some((e) => e.text.includes('в спину'))).toBe(true);
  });
});

describe('runEnemyTurn: моб бьёт по углу игрока', () => {
  it('атака в спину пробивает броню сильнее, чем в лоб', () => {
    const armor = {
      head: null,
      torso: 'hitech_vest',
      arms: null,
      legs: null,
    };
    const rearState = makeState(
      [
        playerFixture({ facing: 3, equipment: { weaponId: 'rusty_pipe', armor } }),
        mobFixture({ hex: { q: 2, r: 3 } }),
      ],
      'enemy_turn',
    );
    const frontState = makeState(
      [
        playerFixture({ facing: 0, equipment: { weaponId: 'rusty_pipe', armor } }),
        mobFixture({ hex: { q: 2, r: 3 } }),
      ],
      'enemy_turn',
    );

    const rear = runEnemy(rearState);
    const front = runEnemy(frontState);
    const rearPlayer = rear.newState.participants.find((p) => p.kind === 'player')!;
    const frontPlayer = front.newState.participants.find((p) => p.kind === 'player')!;

    expect(rearPlayer.hp).toBeLessThan(frontPlayer.hp);
  });
});
