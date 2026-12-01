// v0.5 spec-12: thrown weapons, blast damage, flare effects and energy heat.

import { beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { applyAction, runEnemyTurn } from '../server/game/battle/engine';
import type { Action } from '../server/game/battle/actions';
import type { BattleState, Obstacle, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(path.resolve(__dirname, '..', 'data'));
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
      weaponId: 'rusty_pipe',
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    effects: [],
    characterName: 'Test',
    ...over,
  };
}

function mob(id: string, mobId: string, hex: { q: number; r: number }, hp?: number): Participant {
  const def = mobs.find((entry) => entry.id === mobId)!;
  const maxHp = hp ?? def.hp;
  return {
    id,
    kind: 'mob',
    refId: def.id,
    stats: { ...def.stats },
    hp: maxHp,
    hpMax: maxHp,
    zoneHp: initialZoneHp(maxHp),
    ap: def.moveAp + def.attackAp,
    apMax: def.moveAp + def.attackAp,
    hex,
    position: 'stand',
    facing: 0,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects: [],
    mobLevel: def.level,
    mobNameKey: def.nameKey,
  };
}

function makeState(participants: Participant[], obstacles: Obstacle[] = []): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase: 'player_turn',
    map: { width: 10, height: 10, obstacles },
    participants,
    turnOrder: participants.map((entry) => entry.id),
    currentActorId: 'player',
    log: [],
    context: { locationId: 'zarya', isAmbush: false, cover: false, timeOfDay: 'day' },
    healLimit: { current: 50, max: 97, regenPerRound: 13 },
    createdAt: NOW,
    updatedAt: NOW,
  };
}

const wall = (q: number, r: number): Obstacle => ({
  hex: { q, r },
  type: 'wall',
  blocksLos: true,
  blocksMove: true,
  blocksMelee: true,
});

function act(
  state: BattleState,
  action: Action,
  rngValues: number[] = [0],
  inventory: Array<{ id: number; itemId: string; qty: number }> = [],
) {
  let index = 0;
  const rng = () => (index < rngValues.length ? rngValues[index++] : 0.99);
  return applyAction({
    state,
    action,
    config,
    items,
    mobs,
    inventory: inventory as never,
    rng,
    lang: 'ru',
  });
}

describe('v0.5 spec-12 special weapons', () => {
  it('ships throwable, flare and energy content', () => {
    const byId = new Map(items.map((item) => [item.id, item]));
    expect(byId.get('grenade_f1')?.type).toBe('throwable');
    expect(byId.get('smoke_grenade')?.type).toBe('throwable');
    expect(byId.get('flare_pistol')?.type).toBe('weapon');
    expect((byId.get('flare_pistol') as { weaponCategory?: string })?.weaponCategory).toBe('flare');
    expect((byId.get('plasma_pistol') as { weaponCategory?: string })?.weaponCategory).toBe('energy');
    expect(byId.get('ammo_flare')?.type).toBe('ammo');
  });

  it('throws a grenade and damages the centre and a neighbour', () => {
    const state = makeState([
      player(),
      mob('mob_1', 'rust_hulk', { q: 2, r: 3 }),
      mob('mob_2', 'rust_hulk', { q: 3, r: 3 }),
    ]);
    const result = act(
      state,
      { type: 'throw', itemId: 'grenade_f1', inventoryId: 1, to: { q: 2, r: 3 } },
      [0, 0],
      [{ id: 1, itemId: 'grenade_f1', qty: 1 }],
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const centre = result.newState.participants.find((entry) => entry.id === 'mob_1')!;
    const neighbour = result.newState.participants.find((entry) => entry.id === 'mob_2')!;
    expect(centre.hp).toBe(70); // 90 - minimum 20
    expect(neighbour.hp).toBe(80); // 90 - floor(20 / 2)
    expect(result.logEntries.some((entry) => entry.text.includes('Взрыв'))).toBe(true);
  });

  it('allows friendly fire when the blast catches the player', () => {
    const state = makeState([player(), mob('mob_1', 'rust_hulk', { q: 5, r: 3 })]);
    const result = act(
      state,
      { type: 'throw', itemId: 'grenade_f1', inventoryId: 1, to: { q: 1, r: 3 } },
      [0, 0],
      [{ id: 1, itemId: 'grenade_f1', qty: 1 }],
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.newState.participants.find((entry) => entry.id === 'player')!.hp).toBe(45);
  });

  it('requires line of sight for a normal grenade', () => {
    const state = makeState(
      [player(), mob('mob_1', 'rust_hulk', { q: 3, r: 3 })],
      [wall(2, 3)],
    );
    const result = act(
      state,
      { type: 'throw', itemId: 'grenade_f1', inventoryId: 1, to: { q: 3, r: 3 } },
      [0, 0],
      [{ id: 1, itemId: 'grenade_f1', qty: 1 }],
    );
    expect(result).toMatchObject({ ok: false, error: 'no_line_of_sight' });
  });

  it('applies smoke and flash effects without damage', () => {
    const state = makeState([player(), mob('mob_1', 'rust_hulk', { q: 2, r: 3 })]);
    const smoke = act(
      state,
      { type: 'throw', itemId: 'smoke_grenade', inventoryId: 1, to: { q: 2, r: 3 } },
      [0],
      [{ id: 1, itemId: 'smoke_grenade', qty: 1 }],
    );
    expect(smoke.ok).toBe(true);
    if (!smoke.ok) return;
    expect(smoke.newState.participants.find((entry) => entry.id === 'mob_1')!.effects).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'smoke' })]),
    );
    const flash = act(
      state,
      { type: 'throw', itemId: 'flashbang', inventoryId: 1, to: { q: 2, r: 3 } },
      [0],
      [{ id: 1, itemId: 'flashbang', qty: 1 }],
    );
    expect(flash.ok).toBe(true);
    if (!flash.ok) return;
    expect(flash.newState.participants.find((entry) => entry.id === 'mob_1')!.effects).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'flash' })]),
    );
  });

  it('fires a flare and spends its single chamber', () => {
    const state = makeState([
      player({ equipment: { weaponId: 'flare_pistol', armor: { head: null, torso: null, arms: null, legs: null } }, weaponCharges: 1 }),
      mob('mob_1', 'rust_hulk', { q: 2, r: 3 }),
    ]);
    const result = act(state, { type: 'fireFlare', to: { q: 2, r: 3 } }, [0]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.newState.participants.find((entry) => entry.id === 'player')!.weaponCharges).toBe(0);
    expect(result.newState.participants.find((entry) => entry.id === 'mob_1')!.effects).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'flash' })]),
    );
  });

  it('ticks burn at the start of the enemy turn', () => {
    const state = makeState([player(), mob('mob_1', 'rust_hulk', { q: 6, r: 3 })]);
    state.phase = 'enemy_turn';
    state.participants.find((entry) => entry.id === 'mob_1')!.effects = [
      { id: 'molotov', kind: 'burn', ttlRounds: 2, payload: { damagePerRound: 3 } },
    ];
    const result = runEnemyTurn({
      state,
      config,
      items,
      mobs,
      rng: () => 0.99,
      lang: 'ru',
    });
    const burned = result.newState.participants.find((entry) => entry.id === 'mob_1')!;
    expect(burned.hp).toBe(87);
    expect(result.logEntries.some((entry) => entry.text.includes('огня'))).toBe(true);
  });

  it('adds an overheat penalty after three energy shots', () => {
    let state = makeState([
      player({
        equipment: { weaponId: 'plasma_pistol', armor: { head: null, torso: null, arms: null, legs: null } },
        weaponCharges: 6,
      }),
      mob('mob_1', 'rust_hulk', { q: 2, r: 3 }, 900),
    ]);
    for (let shot = 0; shot < 3; shot += 1) {
      state.participants.find((entry) => entry.id === 'player')!.ap = 21;
      const result = act(state, { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, [0.99]);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      state = result.newState;
    }
    expect(state.participants.find((entry) => entry.id === 'player')!.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'energy_overheat',
          payload: expect.objectContaining({ hitPenalty: 10 }),
        }),
      ]),
    );
  });
});
