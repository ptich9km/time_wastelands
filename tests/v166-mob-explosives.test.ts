// v1.66: NPC grenades/molotovs and rocket launchers use a yellow area
// telegraph, finite munitions (except bosses), delayed opening use and leftover
// ammo drops from defeated finite-ammo NPCs.

import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';
import type { BattleState, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { decideMobAction } from '../server/game/battle/ai';
import { runEnemyTurn } from '../server/game/battle/engine';
import { buildMobParticipant } from '../server/game/battle/start';
import {
  MOB_EXPLOSIVE_MIN_ROUND,
  deriveMobMunitions,
  pickLauncherForLevel,
  patrolLauncherIdForLevel,
} from '../server/game/battle/mob-munitions';
import { collectLoot } from '../server/game/battle/sync';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { mobNpcApMax } from '../server/game/entities/npc-stats';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;
const NOW = '2026-01-01T00:00:00.000Z';

beforeAll(() => {
  setI18n(loadI18n(path.join(ROOT, 'data')));
});

function playerFixture(over: Partial<Participant> = {}): Participant {
  return {
    id: 'player',
    kind: 'player',
    refId: '1',
    stats: { str: 3, agi: 3, int: 3, end: 3, per: 0, intel: 0 },
    hp: 200,
    hpMax: 200,
    zoneHp: initialZoneHp(200),
    ap: 21,
    apMax: 21,
    hex: { q: 2, r: 3 },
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

function makeState(participants: Participant[]): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 2,
    status: 'active',
    phase: 'enemy_turn',
    map: { width: 12, height: 10, obstacles: [] },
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

describe('v1.66 NPC munitions generation', () => {
  it('gives rats no explosives, human NPCs grenades by level and bosses infinite ammo', () => {
    expect(deriveMobMunitions({ level: 1, tags: ['animal', 'vermin'] })).toBeUndefined();
    expect(deriveMobMunitions({ level: 3, tags: ['human'] })).toBeUndefined();
    expect(deriveMobMunitions({ level: 4, tags: ['human'] })).toEqual({
      throwables: { grenade_f1: 1 },
      rockets: 0,
      infinite: false,
    });
    const veteran = deriveMobMunitions({ level: 8, tags: ['human'] })!;
    expect(veteran.throwables).toEqual({ grenade_f1: 1, molotov: 1 });
    expect(veteran.infinite).toBe(false);
    const boss = deriveMobMunitions({ level: 14, tags: ['human', 'boss_candidate'] })!;
    expect(boss.infinite).toBe(true);
    // Even an explicit infinite flag is stripped from non-boss NPCs.
    const forged = deriveMobMunitions({
      level: 4,
      tags: ['human'],
      explicit: { throwables: { grenade_f1: 1 }, rockets: 0, infinite: true },
    })!;
    expect(forged.infinite).toBe(false);
  });

  it('gives launcher owners finite rockets and keeps rats/data mobs safe', () => {
    const rpg = items.find((item) => item.id === 'rpg7')!;
    expect(pickLauncherForLevel(items, 6, { factionId: 'soviet' })?.id).toBe('rpg2');
    expect(pickLauncherForLevel(items, 22, { factionId: 'soviet' })?.id).toBe('rpg32');
    expect(patrolLauncherIdForLevel('soviet_patrol', 12)?.id).toBe('rpg22');
    expect(patrolLauncherIdForLevel('soviet_patrol', 6)).toBeNull();
    const armed = deriveMobMunitions({ level: 8, tags: ['human'], weapon: rpg })!;
    expect(armed.rockets).toBe(2);
    expect(armed.infinite).toBe(false);
    const bossArmed = deriveMobMunitions({
      level: 14,
      tags: ['human', 'boss_candidate'],
      weapon: rpg,
    })!;
    expect(bossArmed.infinite).toBe(true);

    const ratMob = mobs.find((mob) => mob.id === 'pipe_rat')!;
    const ratParticipant = buildMobParticipant(ratMob, 'mob_rat', { q: 0, r: 0 });
    expect(ratParticipant.munitions).toBeUndefined();

    const marauder = mobs.find((mob) => mob.id === 'marauder')!;
    const marauderParticipant = buildMobParticipant(marauder, 'mob_human', { q: 0, r: 0 });
    expect(marauderParticipant.munitions?.throwables.grenade_f1).toBe(1);
  });
});

describe('v1.66 NPC explosive AI timing', () => {
  it('does not throw grenades on round 1, but does on round 2 when in range', () => {
    const mob = mobFixture('mob_1', 'marauder', { q: 4, r: 3 }, {
      munitions: { throwables: { grenade_f1: 1 }, rockets: 0, infinite: false },
    });
    const state = makeState([playerFixture(), mob]);
    const roundOne = decideMobAction({
      mob,
      state: { ...state, round: 1 },
      items,
      mobs,
      config,
      rng: () => 0,
    });
    expect(roundOne.type).not.toBe('explosive');

    const roundTwo = decideMobAction({
      mob,
      state: { ...state, round: MOB_EXPLOSIVE_MIN_ROUND },
      items,
      mobs,
      config,
      rng: () => 0,
    });
    expect(roundTwo).toMatchObject({
      type: 'explosive',
      source: 'throwable',
      itemId: 'grenade_f1',
      targetHex: { q: 2, r: 3 },
    });
  });

  it('plans two throws when two charges and enough AP exist, with spread target hexes', () => {
    const mob = mobFixture('mob_1', 'bandit_scout', { q: 4, r: 3 }, {
      ap: 16,
      apMax: 16,
      munitions: { throwables: { grenade_f1: 2 }, rockets: 0, infinite: false },
    });
    const state = makeState([playerFixture(), mob]);
    const double = decideMobAction({
      mob,
      state,
      items,
      mobs,
      config,
      rng: () => 0,
    });
    expect(double).toMatchObject({
      type: 'explosive',
      source: 'throwable',
      itemId: 'grenade_f1',
      targetHex: { q: 2, r: 3 },
    });
    if (double.type === 'explosive') {
      expect(double.second).toBeTruthy();
      expect(double.second?.itemId).toBe('grenade_f1');
      expect(double.second?.targetHex).not.toEqual(double.targetHex);
    }

    const lowAp = decideMobAction({
      mob: { ...mob, ap: 15 },
      state,
      items,
      mobs,
      config,
      rng: () => 0,
    });
    expect(lowAp.type).toBe('explosive');
    if (lowAp.type === 'explosive') expect(lowAp.second).toBeUndefined();

    const oneCharge = decideMobAction({
      mob: {
        ...mob,
        munitions: { throwables: { grenade_f1: 1 }, rockets: 0, infinite: false },
      },
      state,
      items,
      mobs,
      config,
      rng: () => 0,
    });
    expect(oneCharge.type).toBe('explosive');
    if (oneCharge.type === 'explosive') expect(oneCharge.second).toBeUndefined();
  });

  it('plans two rocket shots only with two rockets and enough AP for shot+reload+shot', () => {
    const launcher = {
      weaponId: 'rpg7',
      armor: { head: null, torso: null, arms: null, legs: null },
    };
    const mob = mobFixture('mob_1', 'bandit_scout', { q: 4, r: 3 }, {
      ap: 23,
      apMax: 23,
      equipment: launcher,
      munitions: { throwables: {}, rockets: 2, infinite: false },
    });
    const state = makeState([playerFixture(), mob]);
    const double = decideMobAction({
      mob,
      state,
      items,
      mobs,
      config,
      rng: () => 0,
    });
    expect(double).toMatchObject({
      type: 'explosive',
      source: 'rocket',
      itemId: 'rpg7',
    });
    if (double.type === 'explosive') {
      expect(double.second).toMatchObject({ itemId: 'rpg7' });
      expect(double.second?.targetHex).not.toEqual(double.targetHex);
    }

    const lowAp = decideMobAction({
      mob: { ...mob, ap: 22 },
      state,
      items,
      mobs,
      config,
      rng: () => 0,
    });
    expect(lowAp.type).toBe('explosive');
    if (lowAp.type === 'explosive') expect(lowAp.second).toBeUndefined();

    const oneRocket = decideMobAction({
      mob: {
        ...mob,
        munitions: { throwables: {}, rockets: 1, infinite: false },
      },
      state,
      items,
      mobs,
      config,
      rng: () => 0,
    });
    expect(oneRocket.type).toBe('explosive');
    if (oneRocket.type === 'explosive') expect(oneRocket.second).toBeUndefined();
  });

  it('limits each side to one active explosive telegraph and respects cooldown', () => {
    const mob = mobFixture('mob_1', 'marauder', { q: 4, r: 3 }, {
      munitions: { throwables: { grenade_f1: 1 }, rockets: 0, infinite: false },
    });
    const other = mobFixture('mob_2', 'marauder', { q: 5, r: 3 }, {
      munitions: { throwables: { grenade_f1: 1 }, rockets: 0, infinite: false },
    });
    const player = playerFixture();
    const state = makeState([player, mob, other]);
    const decision = decideMobAction({
      mob: other,
      state: {
        ...state,
        participants: [
          player,
          {
            ...mob,
            pendingAbility: {
              id: 'mob_throw_grenade_f1',
              nameKey: 'item.grenade_f1.name',
              targetHex: { q: 2, r: 3 },
              radius: 1,
              resolveRound: 3,
              harmless: false,
              explosive: true,
              source: 'throwable',
              itemId: 'grenade_f1',
              shape: 'circle',
              path: [],
              axis: [],
              width: 0,
            },
          },
          other,
        ],
      },
      items,
      mobs,
      config,
      rng: () => 0,
    });
    expect(decision.type).not.toBe('explosive');

    const cooling = decideMobAction({
      mob: { ...mob, abilityCooldowns: { mob_throw: 2 } },
      state,
      items,
      mobs,
      config,
      rng: () => 0,
    });
    expect(cooling.type).not.toBe('explosive');
  });
});

describe('v1.66 NPC explosive telegraph resolution', () => {
  it('skips the throw when a squadmate stands in the blast', () => {
    // v1.72: a grenade hurts everyone in the area, so the AI refuses to throw
    // when a teammate would be caught. The caster falls back to a normal turn.
    const thrower = mobFixture('mob_1', 'bandit_scout', { q: 4, r: 3 }, {
      ap: 8,
      apMax: 8,
      munitions: { throwables: { grenade_f1: 2 }, rockets: 0, infinite: false },
    });
    const casterAlly = mobFixture('mob_2', 'cultist', { q: 3, r: 3 }, {
      hp: 100,
      effects: [{ id: 'test_stun', kind: 'stun', ttlRounds: 5 }],
    });
    const state = makeState([playerFixture(), thrower, casterAlly]);
    state.turnOrder = ['mob_1', 'mob_2'];
    const queued = run(state, [0]);
    const pending = queued.newState.participants.find((p) => p.id === 'mob_1')!
      .pendingAbility;
    expect(pending).toBeUndefined();
    expect(
      queued.newState.participants.find((p) => p.id === 'mob_1')!.munitions?.throwables
        .grenade_f1,
    ).toBe(2);
  });

  it('throws a grenade at round 2+ and damages everyone in the 3x3 area', () => {
    // v1.72: a clear landing area — the squad sits out of the blast.
    const thrower = mobFixture('mob_1', 'bandit_scout', { q: 4, r: 3 }, {
      // 8 AP buys exactly one throw, isolating the single-area check.
      ap: 8,
      apMax: 8,
      munitions: { throwables: { grenade_f1: 2 }, rockets: 0, infinite: false },
    });
    const ally = playerFixture({
      id: 'player_2',
      refId: '2',
      characterName: 'Ally',
      hp: 200,
      hex: { q: 2, r: 4 },
    });
    const far = playerFixture({
      id: 'player_3',
      refId: '3',
      characterName: 'Far',
      hp: 200,
      hex: { q: 8, r: 8 },
    });
    // The squadmate waits far from the impact hex so the throw is allowed.
    const casterAlly = mobFixture('mob_2', 'cultist', { q: 6, r: 6 }, {
      hp: 100,
      effects: [{ id: 'test_stun', kind: 'stun', ttlRounds: 5 }],
    });
    const state = makeState([playerFixture(), ally, far, thrower, casterAlly]);
    state.turnOrder = ['mob_1', 'mob_2'];

    const queued = run(state, [0]);
    const pending = [...queued.newState.participants].find((p) => p.id === 'mob_1')!
      .pendingAbility!;
    expect(pending).toMatchObject({
      explosive: true,
      source: 'throwable',
      itemId: 'grenade_f1',
      radius: 1,
      targetHex: { q: 2, r: 3 },
    });
    expect(queued.logEntries.some((entry) => entry.meta?.explosive === true)).toBe(true);

    const resolved = run(
      { ...queued.newState, phase: 'enemy_turn' as const },
      [0, 0, 0, 0, 0, 0, 0],
    );
    const byId = new Map(resolved.newState.participants.map((p) => [p.id, p]));
    // 20..30 base * 2 telegraph * 2 mob-explosive (v1.80): rolled minimum
    // 20*4 = 80 at the epicentre, a neighbour hex takes half = 40.
    expect(byId.get('player')!.hp).toBe(200 - 80);
    expect(byId.get('player_2')!.hp).toBe(200 - 40);
    expect(byId.get('player_3')!.hp).toBe(200);
    expect(byId.get('mob_2')!.hp).toBe(100);
    expect(byId.get('mob_1')!.munitions?.throwables.grenade_f1).toBe(1);
    const projectileLog = resolved.logEntries.find((entry) => entry.meta?.projectile);
    expect(projectileLog?.meta?.projectile).toBe('grenade');
    expect(projectileLog?.meta?.blast).toMatchObject({
      center: { q: 2, r: 3 },
      radius: 1,
      kind: 'grenade',
    });
  });

  it('resolves two planned throws on the next turn at spread centers and spends both charges', () => {
    const thrower = mobFixture('mob_1', 'bandit_scout', { q: 4, r: 3 }, {
      ap: 16,
      apMax: 16,
      munitions: { throwables: { grenade_f1: 2 }, rockets: 0, infinite: false },
    });
    const state = makeState([playerFixture(), thrower]);
    state.turnOrder = ['mob_1'];
    const queued = run(state, [0]);
    const mobAfterQueue = queued.newState.participants.find((p) => p.id === 'mob_1')!;
    expect(mobAfterQueue.pendingAbilities).toHaveLength(2);
    expect(mobAfterQueue.pendingAbilities?.[0]?.targetHex).toEqual({ q: 2, r: 3 });
    expect(mobAfterQueue.pendingAbilities?.[1]?.targetHex).not.toEqual({ q: 2, r: 3 });
    // Ammo is spent at resolution, not when the telegraph is queued.
    expect(mobAfterQueue.munitions?.throwables.grenade_f1).toBe(2);

    const resolved = run(
      { ...queued.newState, phase: 'enemy_turn' as const },
      Array(12).fill(0),
    );
    const mobAfterResolve = resolved.newState.participants.find((p) => p.id === 'mob_1')!;
    expect(mobAfterResolve.pendingAbilities).toBeUndefined();
    expect(mobAfterResolve.munitions?.throwables.grenade_f1 ?? 0).toBe(0);
    const projectiles = resolved.logEntries.filter(
      (entry) => entry.meta?.projectile === 'grenade',
    );
    expect(projectiles).toHaveLength(2);
    const centers = projectiles.map(
      (entry) =>
        (entry.meta as { blast?: { center?: { q: number; r: number } } } | undefined)
          ?.blast?.center,
    );
    expect(centers[0]).toEqual({ q: 2, r: 3 });
    expect(centers[1]).not.toEqual({ q: 2, r: 3 });
  });

  it('resolves two rocket shots with reload cost and spends both rockets', () => {
    const rocketMob = mobFixture('mob_1', 'bandit_scout', { q: 4, r: 3 }, {
      // bandit_scout attackAp 8 + reloadHeavy 7 + 8 = 23 AP for two shots.
      ap: 23,
      apMax: 23,
      equipment: {
        weaponId: 'rpg7',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      munitions: { throwables: {}, rockets: 2, infinite: false },
    });
    const state = makeState([playerFixture(), rocketMob]);
    state.turnOrder = ['mob_1'];
    const queued = run(state, [0]);
    const mobAfterQueue = queued.newState.participants.find((p) => p.id === 'mob_1')!;
    expect(mobAfterQueue.pendingAbilities).toHaveLength(2);
    expect(mobAfterQueue.pendingAbilities?.[0]?.targetHex).toEqual({ q: 2, r: 3 });
    expect(mobAfterQueue.pendingAbilities?.[1]?.targetHex).not.toEqual({ q: 2, r: 3 });

    const resolved = run(
      { ...queued.newState, phase: 'enemy_turn' as const },
      Array(12).fill(0),
    );
    const mobAfterResolve = resolved.newState.participants.find((p) => p.id === 'mob_1')!;
    expect(mobAfterResolve.munitions?.rockets ?? 0).toBe(0);
    const projectiles = resolved.logEntries.filter(
      (entry) => entry.meta?.projectile === 'rocket',
    );
    expect(projectiles).toHaveLength(2);
    const centers = projectiles.map(
      (entry) =>
        (entry.meta as { blast?: { center?: { q: number; r: number } } } | undefined)
          ?.blast?.center,
    );
    expect(centers[0]).not.toEqual(centers[1]);
  });

  it('molotov leaves a burn area at the epicenter', () => {
    const thrower = mobFixture('mob_1', 'marauder', { q: 4, r: 3 }, {
      munitions: { throwables: { molotov: 1 }, rockets: 0, infinite: false },
    });
    const state = makeState([playerFixture(), thrower]);
    state.turnOrder = ['mob_1'];
    const queued = run(state, [0]);
    expect(queued.newState.participants.find((p) => p.id === 'mob_1')!.pendingAbility).toMatchObject({
      itemId: 'molotov',
      explosive: true,
    });
    const resolved = run(
      { ...queued.newState, phase: 'enemy_turn' as const },
      [0, 0, 0, 0, 0],
    );
    expect(resolved.newState.areas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'molotov', kind: 'burn', center: { q: 2, r: 3 } }),
      ]),
    );
    expect(
      resolved.logEntries.find((entry) => entry.meta?.projectile)?.meta?.projectile,
    ).toBe('molotov');
  });

  it('keeps boss infinite ammo unchanged while finite NPC ammo drops from loot', () => {
    const boss = buildMobParticipant(
      mobs.find((mob) => mob.id === 'bandit_warlord')!,
      'mob_boss',
      { q: 8, r: 8 },
    );
    expect(boss.munitions?.infinite).toBe(true);
    const bossState = makeState([playerFixture({ hex: { q: 6, r: 8 } }), boss]);
    bossState.round = 2;
    bossState.turnOrder = ['mob_boss'];
    const queued = run(bossState, [0]);
    expect(bossState.turnOrder).toEqual(['mob_boss']);
    if (queued.newState.participants[1]!.pendingAbility) {
      const before = structuredClone(boss.munitions!);
      const resolved = run(
        { ...queued.newState, phase: 'enemy_turn' as const },
        [0, 0, 0, 0],
      );
      expect(resolved.newState.participants[1]!.munitions).toEqual(before);
    }

    const deadFinite = mobFixture('mob_1', 'marauder', { q: 4, r: 3 }, {
      hp: 0,
      munitions: {
        throwables: { grenade_f1: 1, molotov: 1 },
        rockets: 2,
        infinite: false,
      },
    });
    const deadBoss = mobFixture('mob_2', 'bandit_warlord', { q: 5, r: 3 }, {
      hp: 0,
      munitions: {
        throwables: { grenade_f1: 2, molotov: 2 },
        rockets: 2,
        infinite: true,
      },
    });
    const lootState = makeState([playerFixture(), deadFinite, deadBoss]);
    const loot = collectLoot(lootState, mobs, () => 0.99);
    const qty = (itemId: string) =>
      loot.find((entry) => entry.itemId === itemId)?.qty ?? 0;
    expect(qty('grenade_f1')).toBe(1);
    expect(qty('molotov')).toBe(1);
    expect(qty('ammo_rocket')).toBe(2);
  });
});
