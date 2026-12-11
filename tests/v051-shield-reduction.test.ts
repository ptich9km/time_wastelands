// v0.51: damageReduction (psi_shield, trench) must protect against every
// damage source, not only mob attacks. These tests pin player shots and
// explosions, the two paths that used to ignore the effect.

import { beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { applyAction } from '../server/game/battle/engine';
import type { Action } from '../server/game/battle/actions';
import type { BattleState, Effect, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;
const NOW = '2026-01-01T00:00:00.000Z';

beforeAll(() => {
  setI18n(loadI18n(DATA_DIR));
});

const SHIELD: Effect = {
  id: 'psi_shield',
  kind: 'buff',
  ttlRounds: 3,
  payload: { damageReduction: 50 },
};

function player(): Participant {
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
    side: 'player',
  };
}

function mob(effects: Effect[] = []): Participant {
  return {
    id: 'mob_1',
    kind: 'mob',
    refId: 'pipe_rat',
    stats: { str: 3, agi: 3, int: 3, end: 3, per: 3, intel: 3 },
    hp: 60,
    hpMax: 60,
    zoneHp: initialZoneHp(60),
    ap: 4,
    apMax: 4,
    hex: { q: 3, r: 3 },
    position: 'stand',
    facing: 0,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects,
    mobLevel: 1,
    mobNameKey: 'mob.pipe_rat.name',
    side: 'enemy',
  };
}

function makeState(effects: Effect[] = []): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase: 'player_turn',
    map: { width: 8, height: 8, obstacles: [] },
    participants: [player(), mob(effects)],
    turnOrder: ['player', 'mob_1'],
    currentActorId: 'player',
    log: [],
    context: { locationId: 'zarya', isAmbush: false, cover: false, timeOfDay: 'day' },
    healLimit: { current: 50, max: 97, regenPerRound: 13 },
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function run(action: Action, effects: Effect[] = []) {
  return applyAction({
    state: makeState(effects),
    action,
    config,
    items,
    mobs,
    inventory: [{ id: 1, itemId: 'grenade_f1', qty: 1 }] as never,
    rng: () => 0.5,
    lang: 'ru',
  });
}

function damage(result: ReturnType<typeof run>): number {
  if (!result.ok) throw new Error(`action failed: ${result.error}`);
  const target = result.newState.participants.find((entry) => entry.id === 'mob_1')!;
  return target.hpMax - target.hp;
}

describe('v0.51 damageReduction', () => {
  it('reduces a player shot by the effect value', () => {
    const plain = damage(run({ type: 'shoot', targetId: 'mob_1', zone: 'torso' }));
    const shielded = damage(
      run({ type: 'shoot', targetId: 'mob_1', zone: 'torso' }, [SHIELD]),
    );
    expect(plain).toBeGreaterThan(0);
    expect(shielded).toBe(Math.max(1, Math.round(plain * 0.5)));
  });

  it('reduces explosion damage by the effect value', () => {
    const plain = damage(run({ type: 'throw', itemId: 'grenade_f1', inventoryId: 1, to: { q: 3, r: 3 } }));
    const shielded = damage(
      run({ type: 'throw', itemId: 'grenade_f1', inventoryId: 1, to: { q: 3, r: 3 } }, [SHIELD]),
    );
    expect(plain).toBeGreaterThan(0);
    expect(shielded).toBe(Math.max(1, Math.round(plain * 0.5)));
  });
});
