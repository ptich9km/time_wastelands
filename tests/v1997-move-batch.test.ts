// v1.99.7: multi-step move batching — one movePath action applies a whole
// walk (per-step AP, partial walk on AP exhaustion, single-state round trip).

import { describe, it, expect, beforeAll } from 'vitest';
import { mobNpcApMax } from '../server/game/entities/npc-stats';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { applyAction } from '../server/game/battle/engine';
import { initialZoneHp } from '../server/game/battle/formulas';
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
    hex: { q: 7, r: 7 },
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

function act(state: BattleState, action: Action) {
  return applyAction({ state, action, config, items, mobs, rng: () => 0.99, lang: 'ru' });
}

function walkFrom(q: number, r: number, steps: number): Array<{ q: number; r: number }> {
  // A straight adjacent-step path along q, guaranteed to be walkable.
  const path: Array<{ q: number; r: number }> = [];
  for (let i = 1; i <= steps; i += 1) path.push({ q: q + i, r });
  return path;
}

describe('movePath (v1.99.7 batch walk)', () => {
  it('applies the whole walk in one action and records the route', () => {
    const player = playerFixture();
    const state = makeState([player, mobFixture()]);
    const result = act(state, { type: 'movePath', path: walkFrom(1, 3, 4) });
    if (!result.ok) throw new Error(result.error);
    const moved = result.newState.participants.find((p) => p.id === 'player')!;
    const standCost = config.apCosts.moveStand;
    expect(moved.hex).toEqual({ q: 5, r: 3 });
    expect(moved.ap).toBe(21 - 4 * standCost);
    expect(moved.movePath).toEqual([{ q: 1, r: 3 }, ...walkFrom(1, 3, 4)]);
    expect(moved.moveSeq).toBe(1);
    // One log entry for the whole walk, not one per hex.
    const moveEntries = result.logEntries.filter((e) => e.type === 'info');
    expect(moveEntries.length).toBe(1);
  });

  it('stops the walk when the AP pool runs out (partial walk is ok)', () => {
    const standCost = config.apCosts.moveStand;
    const player = playerFixture({ ap: standCost * 2 + 1, apMax: 21 });
    const state = makeState([player, mobFixture()]);
    const result = act(state, { type: 'movePath', path: walkFrom(1, 3, 5) });
    if (!result.ok) throw new Error(result.error);
    const moved = result.newState.participants.find((p) => p.id === 'player')!;
    expect(moved.hex).toEqual({ q: 3, r: 3 });
    expect(moved.ap).toBe(1);
    expect(moved.movePath).toEqual([{ q: 1, r: 3 }, ...walkFrom(1, 3, 2)]);
  });

  it('rejects when even the first step is unaffordable', () => {
    const player = playerFixture({ ap: 0 });
    const state = makeState([player, mobFixture()]);
    const result = act(state, { type: 'movePath', path: walkFrom(1, 3, 2) });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('not_enough_ap');
  });

  it('rejects a path through an occupied hex without moving the player', () => {
    const player = playerFixture();
    const blocker = mobFixture({ hex: { q: 3, r: 3 } });
    const state = makeState([player, blocker]);
    const result = act(state, { type: 'movePath', path: walkFrom(1, 3, 4) });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('occupied');
    expect(state.participants.find((p) => p.id === 'player')!.hex).toEqual({ q: 1, r: 3 });
  });

  it('rejects a non-adjacent step', () => {
    const player = playerFixture();
    const state = makeState([player, mobFixture()]);
    const result = act(state, {
      type: 'movePath',
      path: [{ q: 4, r: 3 }],
    });
    expect(result.ok).toBe(false);
  });

  it('single move still works and records no route', () => {
    const player = playerFixture();
    const state = makeState([player, mobFixture()]);
    const result = act(state, { type: 'move', to: { q: 2, r: 3 } });
    if (!result.ok) throw new Error(result.error);
    const moved = result.newState.participants.find((p) => p.id === 'player')!;
    expect(moved.hex).toEqual({ q: 2, r: 3 });
    expect(moved.movePath).toBeUndefined();
    expect(moved.moveSeq).toBeUndefined();
  });
});
