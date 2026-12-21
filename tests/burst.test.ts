// v0.2-A4: burst fire — several shots per attack, spread and early stop.

import { describe, it, expect, beforeAll } from 'vitest';
import { mobNpcApMax } from '../server/game/entities/npc-stats';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { applyAction, runEnemyTurn } from '../server/game/battle/engine';
import { burstAccuracyPenalty, initialZoneHp } from '../server/game/battle/formulas';
import type { BattleState, Participant } from '../server/game/battle/state';
import type { Action } from '../server/game/battle/actions';
import type { Item } from '../server/schemas/items';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;

beforeAll(() => {
  setI18n(loadI18n(DATA_DIR));
});

const NOW = '2026-01-01T00:00:00.000Z';

function weapon(id: string): Extract<Item, { type: 'weapon' }> {
  const item = items.find((i) => i.id === id);
  if (!item || item.type !== 'weapon') throw new Error(`fixture: ${id} is not a weapon`);
  return item;
}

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
      weaponId: 'machine_gun',
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    weaponCharges: 30,
    effects: [],
    characterName: 'Test',
    ...over,
  };
}

// facing 3 (W): the player at (1,3) is directly in front, so no angle side logs.
function mobFixture(over: Partial<Participant> = {}): Participant {
  const def = mobs.find((m) => m.id === 'pipe_rat')!;
  return {
    id: 'mob_1',
    kind: 'mob',
    refId: def.id,
    stats: { ...def.stats },
    hp: 500,
    hpMax: 500,
    zoneHp: initialZoneHp(500),
    ap: mobNpcApMax(def),
    apMax: mobNpcApMax(def),
    hex: { q: 2, r: 3 },
    position: 'stand',
    facing: 3,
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

function act(state: BattleState, action: Action, rngValue = 0.5) {
  return applyAction({ state, action, config, items, mobs, rng: () => rngValue, lang: 'ru' });
}

function player(state: BattleState): Participant {
  return state.participants.find((p) => p.kind === 'player')!;
}

describe('burst: item data', () => {
  it('machine_gun burst 5, rusty_carbine 3, sawnoff 2', () => {
    expect(weapon('machine_gun').burst).toBe(5);
    expect(weapon('rusty_carbine').burst).toBe(3);
    expect(weapon('sawnoff').burst).toBe(2);
  });

  it('single-shot weapons default to burst 1', () => {
    expect(weapon('army_pistol').burst).toBe(1);
    expect(weapon('sniper_rifle').burst).toBe(1);
    expect(weapon('rusty_pipe').burst).toBe(1);
  });
});

describe('burst: accuracy penalty', () => {
  it('first shot has no penalty', () => {
    expect(burstAccuracyPenalty(0, config.burst)).toBe(0);
  });

  it('each next shot adds accuracyPenaltyPerShot', () => {
    expect(burstAccuracyPenalty(1, config.burst)).toBe(5);
    expect(burstAccuracyPenalty(2, config.burst)).toBe(10);
    expect(burstAccuracyPenalty(4, config.burst)).toBe(20);
  });

  it('config carries penalty 5 and maxBurst 5', () => {
    expect(config.burst.accuracyPenaltyPerShot).toBe(5);
    expect(config.burst.maxBurst).toBe(5);
  });
});

describe('applyAction: burst fire', () => {
  it('machine_gun fires 5 shots, spends 5 charges and one AP cost', () => {
    const res = act(makeState([playerFixture(), mobFixture()]), {
      type: 'shoot',
      targetId: 'mob_1',
      zone: 'torso',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const hits = res.logEntries.filter((e) => e.type === 'hit' || e.type === 'crit');
    expect(hits).toHaveLength(5);
    expect(player(res.newState).weaponCharges).toBe(25);
    expect(player(res.newState).ap).toBe(21 - config.apCosts.shootHeavy);
    // burst_start + 5 hits + burst_end
    expect(res.logEntries[0].text).toContain('очередь');
    expect(res.logEntries.at(-1)?.text).toContain('5 из 5');
  });

  it('machine_gun with only 3 charges fires 3 shots', () => {
    const res = act(
      makeState([playerFixture({ weaponCharges: 3 }), mobFixture()]),
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.logEntries.filter((e) => e.type === 'hit' || e.type === 'crit')).toHaveLength(3);
    expect(player(res.newState).weaponCharges).toBe(0);
  });

  it('machine_gun with no charges returns no_ammo', () => {
    const res = act(
      makeState([playerFixture({ weaponCharges: 0 }), mobFixture()]),
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
    );
    expect(res).toMatchObject({ ok: false, error: 'no_ammo' });
  });

  it('target dying on the second shot stops the burst and saves the rest of the ammo', () => {
    // v1.03: machine_gun hits for 7-11; 13 HP survives one shot and dies on the second.
    const deadMob = mobFixture({ hp: 13, hpMax: 13, zoneHp: initialZoneHp(13) });
    const res = act(makeState([playerFixture(), deadMob]), {
      type: 'shoot',
      targetId: 'mob_1',
      zone: 'torso',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.logEntries.filter((e) => e.type === 'hit' || e.type === 'crit')).toHaveLength(2);
    expect(res.logEntries.some((e) => e.type === 'death')).toBe(true);
    expect(player(res.newState).weaponCharges).toBe(28);
    expect(player(res.newState).ap).toBe(21 - config.apCosts.shootHeavy);
    expect(res.logEntries.some((e) => e.text.includes('2 из 2'))).toBe(true);
  });

  it('army_pistol burst 1 fires one shot without burst_start/burst_end', () => {
    const res = act(
      makeState([
        playerFixture({ equipment: { ...playerFixture().equipment, weaponId: 'army_pistol' }, weaponCharges: 8 }),
        mobFixture(),
      ]),
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.logEntries).toHaveLength(1);
    expect(res.logEntries[0].type).toBe('hit');
    expect(player(res.newState).weaponCharges).toBe(7);
  });

  it('rusty_carbine fires 3 shots', () => {
    const res = act(
      makeState([
        playerFixture({ equipment: { ...playerFixture().equipment, weaponId: 'rusty_carbine' }, weaponCharges: 15 }),
        mobFixture(),
      ]),
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.logEntries.filter((e) => e.type === 'hit' || e.type === 'crit')).toHaveLength(3);
    expect(player(res.newState).weaponCharges).toBe(12);
  });

  it('sawnoff fires 2 shots', () => {
    const res = act(
      makeState([
        playerFixture({ equipment: { ...playerFixture().equipment, weaponId: 'sawnoff' }, weaponCharges: 2 }),
        mobFixture(),
      ]),
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.logEntries.filter((e) => e.type === 'hit' || e.type === 'crit')).toHaveLength(2);
    expect(player(res.newState).weaponCharges).toBe(0);
  });

  it('accuracy penalty applies: a roll between 90 and 95 only hits the first shot', () => {
    // Point blank: torso chance is 95. Shot 1 hits at roll 94, shot 2 has 90%
    // (94 misses), shots 3–5 are at 85/80/75 and also miss.
    const res = act(
      makeState([playerFixture(), mobFixture()]),
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
      0.94,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.logEntries.filter((e) => e.type === 'hit' || e.type === 'crit')).toHaveLength(1);
    expect(res.logEntries.filter((e) => e.type === 'miss')).toHaveLength(4);
    expect(res.logEntries.at(-1)?.text).toContain('1 из 5');
  });

  it('runEnemyTurn mobs still attack normally and never burst', () => {
    const state = makeState([playerFixture({ equipment: { ...playerFixture().equipment, weaponId: null }, weaponCharges: undefined }), mobFixture()], 'enemy_turn');
    const { newState, logEntries } = runEnemyTurn({
      state,
      config,
      items,
      mobs,
      rng: () => 0.5,
      lang: 'ru',
    });

    expect(player(newState).hp).toBeLessThan(65);
    expect(logEntries.some((e) => e.text.toLowerCase().includes('очередь'))).toBe(false);
  });
});
