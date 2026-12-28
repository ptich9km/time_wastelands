// v1.89: escaping a fight means standing in the escape zone (the leftmost
// column, q === 0) for two round-end turns. The flee action/button is gone.
// Also covers the weighted event pack size used by activities and POIs.

import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';
import { applyAction, inEscapeZone, ESCAPE_ROUNDS } from '../server/game/battle/engine';
import type { BattleState, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { rollEventPackSize, EVENT_PACK_MIN, EVENT_PACK_MAX } from '../server/game/world/pack-size';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
const mobs = gameData.mobs.mobs;

beforeAll(() => {
  setI18n(loadI18n(path.join(ROOT, 'data')));
});

const NOW = '2026-01-01T00:00:00.000Z';

function playerFixture(hex: { q: number; r: number }): Participant {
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
    hex,
    position: 'stand',
    facing: 0,
    equipment: {
      weaponId: 'army_pistol',
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    weaponCharges: 8,
    effects: [],
    characterName: 'Test',
  };
}

function mobFixture(): Participant {
  const mob = mobs.find((m) => m.id === 'pipe_rat')!;
  return {
    id: 'mob_1',
    kind: 'mob',
    refId: mob.id,
    stats: { ...mob.stats },
    hp: mob.hp,
    hpMax: mob.hp,
    zoneHp: initialZoneHp(mob.hp),
    ap: 4,
    apMax: 4,
    hex: { q: 5, r: 3 },
    position: 'stand',
    facing: 0,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects: [],
    mobLevel: mob.level,
    mobNameKey: mob.nameKey,
  };
}

function makeState(playerHex: { q: number; r: number }): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase: 'player_turn',
    map: { width: 8, height: 8, obstacles: [] },
    participants: [playerFixture(playerHex), mobFixture()],
    turnOrder: ['player', 'mob_1'],
    currentActorId: 'player',
    log: [],
    context: { locationId: 'zarya', isAmbush: false, cover: false, timeOfDay: 'day' },
    healLimit: { current: 50, max: 97, regenPerRound: 13 },
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function endTurn(state: BattleState) {
  return applyAction({
    state,
    actorId: 'player',
    action: { type: 'endTurn' },
    items: gameData.items.items,
    mobs: gameData.mobs.mobs,
    config: gameData.battleConfig,
    lang: 'en',
    rng: () => 0.5,
  });
}

describe('v1.89 escape zone', () => {
  it('rejects the direct flee action', () => {
    const result = applyAction({
      state: makeState({ q: 0, r: 3 }),
      actorId: 'player',
      action: { type: 'flee' },
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      config: gameData.battleConfig,
      lang: 'en',
      rng: () => 0.5,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('cannot_flee');
  });

  it('flags the leftmost column as the escape zone', () => {
    expect(inEscapeZone({ q: 0, r: 3 })).toBe(true);
    expect(inEscapeZone({ q: 1, r: 3 })).toBe(false);
    expect(ESCAPE_ROUNDS).toBe(2);
  });

  it('ends the battle as fled after two endTurns inside the zone', () => {
    const first = endTurn(makeState({ q: 0, r: 3 }));
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.newState.status).toBe('active');
    expect(first.newState.participants[0].escapeProgress).toBe(1);

    first.newState.phase = 'player_turn';
    first.newState.currentActorId = 'player';
    first.newState.participants[0].turnDone = false;
    const second = endTurn(first.newState);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.newState.status).toBe('fled');
    expect(second.newState.result).toBe('fled');
    expect(
      second.newState.log.some((entry) => entry.text.includes('leave the fight')),
    ).toBe(true);
  });

  it('resets the escape progress when the player leaves the zone', () => {
    const inZone = makeState({ q: 0, r: 3 });
    const step1 = endTurn(inZone);
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;
    expect(step1.newState.participants[0].escapeProgress).toBe(1);

    // Walk out of the zone (adjacent hex to the right).
    step1.newState.phase = 'player_turn';
    step1.newState.currentActorId = 'player';
    step1.newState.participants[0].turnDone = false;
    const out = applyAction({
      state: step1.newState,
      actorId: 'player',
      action: { type: 'move', to: { q: 1, r: 3 } },
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      config: gameData.battleConfig,
      lang: 'en',
      rng: () => 0.5,
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.newState.participants[0].escapeProgress).toBe(0);

    // Two turns outside the zone never flee.
    out.newState.phase = 'player_turn';
    out.newState.currentActorId = 'player';
    out.newState.participants[0].turnDone = false;
    const t2 = endTurn(out.newState);
    expect(t2.ok).toBe(true);
    if (!t2.ok) return;
    expect(t2.newState.status).toBe('active');
  });

  it('never escapes from a hex outside the zone', () => {
    const s = makeState({ q: 2, r: 3 });
    const t1 = endTurn(s);
    expect(t1.ok).toBe(true);
    if (!t1.ok) return;
    expect(t1.newState.participants[0].escapeProgress).toBe(0);
    expect(t1.newState.status).toBe('active');
  });
});

describe('v1.89 event pack size', () => {
  it('stays within 1..16', () => {
    let seed = 42;
    const rng = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 500; i += 1) {
      const n = rollEventPackSize(rng);
      expect(n).toBeGreaterThanOrEqual(EVENT_PACK_MIN);
      expect(n).toBeLessThanOrEqual(EVENT_PACK_MAX);
    }
  });

  it('favors the 1-3 band and keeps 16 rare', () => {
    let seed = 7;
    const rng = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    let common = 0;
    let top = 0;
    const runs = 5000;
    for (let i = 0; i < runs; i += 1) {
      const n = rollEventPackSize(rng);
      if (n <= 3) common += 1;
      if (n === 16) top += 1;
    }
    // 60% of the mass sits in the reliable 1-3 band.
    expect(common / runs).toBeGreaterThan(0.5);
    expect(common / runs).toBeLessThan(0.7);
    // 16 is a once-in-a-thousand surprise, not a regular evening.
    expect(top / runs).toBeLessThan(0.01);
  });
});
