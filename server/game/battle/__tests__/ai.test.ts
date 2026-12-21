import { describe, it, expect, beforeAll } from 'vitest';
import { mobNpcApMax } from '../../entities/npc-stats';
import path from 'node:path';
import { chooseNpcAimZone, decideMobAction, findBestMoveHex, NPC_AIM_WEIGHTS } from '../ai';
import { actorToMob } from '../../entities/location-actor';
import type { BattleState, Obstacle, Participant } from '../state';
import { initialZoneHp } from '../formulas';
import { hexDistance } from '../hex';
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
  mobId: string,
  hex: { q: number; r: number },
  over: Partial<Participant> = {},
): Participant {
  const def = mobs.find((m) => m.id === mobId)!;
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

function decide(mob: Participant, state: BattleState, cfg = config) {
  return decideMobAction({ mob, state, items, mobs, config: cfg, rng: () => 0 });
}

const wall = (q: number, r: number): Obstacle => ({
  hex: { q, r },
  type: 'wall',
  blocksLos: true,
  blocksMove: true,
  blocksMelee: true,
});

describe('decideMobAction: aggressive', () => {
  it('в упор (distance 1, melee) → shoot в preferZone', () => {
    const mob = mobFixture('pipe_rat', { q: 2, r: 3 });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state)).toEqual({
      type: 'shoot',
      targetId: 'player',
      zone: 'torso',
    });
  });

  it('далеко (distance 5, range 1) → move в сторону игрока', () => {
    const mob = mobFixture('pipe_rat', { q: 6, r: 3 });
    const state = makeState([playerFixture(), mob]);
    const decision = decide(mob, state);
    expect(decision.type).toBe('move');
    if (decision.type === 'move') {
      expect(decision.to.q).toBe(5);
      expect(decision.to.r).toBe(3);
    }
  });

  it('distance 2, range 1 → один шаг к игроку', () => {
    const mob = mobFixture('pipe_rat', { q: 3, r: 3 });
    const state = makeState([playerFixture(), mob]);
    const decision = decide(mob, state);
    expect(decision).toEqual({ type: 'move', to: { q: 2, r: 3 } });
  });

  it('стрелок: distance 3, range 3, есть LOS → shoot', () => {
    const mob = mobFixture('bandit_shooter', { q: 4, r: 3 }, { abilityCooldowns: { aimed_shot: 2 } });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state)).toMatchObject({ type: 'shoot', targetId: 'player' });
  });

  it('стрелок: distance 2, range 3, нет LOS (стена) → move на LOS-гекс', () => {
    const mob = mobFixture('bandit_shooter', { q: 3, r: 3 }, { abilityCooldowns: { aimed_shot: 2 } });
    const state = makeState([playerFixture(), mob], [wall(2, 3)]);
    const decision = decide(mob, state);
    expect(decision.type).toBe('move');
    if (decision.type === 'move') {
      // The mob steps off the blocked line; it must not enter the wall.
      expect(decision.to).not.toEqual({ q: 2, r: 3 });
      expect(decision.to).not.toEqual({ q: 3, r: 3 });
    }
  });

  it('сгенерированный NPC с пистолетом стреляет на дистанции 3', () => {
    const actor = {
      id: 9001,
      nameKey: 'actor.test',
      factionId: 'soviet',
      icon: '☭',
      level: 5,
      hp: 60,
      hpMax: 60,
      profession: 'engineer',
      archetype: 'faction',
      status: 'alive',
      respawnAt: null,
      equipment: {
        weaponId: 'psm_pistol',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
    } as never;
    const def = actorToMob(actor, items);
    const mob: Participant = {
      id: 'mob_1',
      kind: 'mob',
      refId: def.id,
      stats: { ...def.stats },
      hp: def.hp,
      hpMax: def.hp,
      zoneHp: initialZoneHp(def.hp),
      ap: mobNpcApMax(def),
      apMax: mobNpcApMax(def),
      hex: { q: 4, r: 3 },
      position: 'stand',
      facing: 0,
      equipment: {
        weaponId: def.equipment?.weaponId ?? 'psm_pistol',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      effects: [],
      mobLevel: def.level,
      mobNameKey: def.nameKey,
    };
    const state = makeState([playerFixture(), mob]);
    expect(def.attack.range).toBe(3);
    expect(
      decideMobAction({
        mob,
        state,
        items,
        mobs: [...mobs, def],
        config,
        rng: () => 0,
      }),
    ).toMatchObject({ type: 'shoot', targetId: 'player' });
  });

  it('сгенерированный NPC с аптечкой лечится ниже 40% HP', () => {
    const actor = {
      id: 9002,
      nameKey: 'actor.test2',
      factionId: 'usa',
      icon: '🦅',
      level: 5,
      hp: 20,
      hpMax: 60,
      profession: 'medic',
      archetype: 'faction',
      status: 'alive',
      respawnAt: null,
      equipment: {
        weaponId: 'm9',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
    } as never;
    const def = actorToMob(actor, items);
    const mob: Participant = {
      id: 'mob_2',
      kind: 'mob',
      refId: def.id,
      stats: { ...def.stats },
      hp: 20,
      hpMax: 60,
      zoneHp: initialZoneHp(60),
      ap: mobNpcApMax(def),
      apMax: mobNpcApMax(def),
      hex: { q: 4, r: 3 },
      position: 'stand',
      facing: 0,
      equipment: {
        weaponId: def.equipment?.weaponId ?? 'm9',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      effects: [],
      mobLevel: def.level,
      mobNameKey: def.nameKey,
      medkitCharges: 1,
    };
    const state = makeState([playerFixture(), mob]);
    expect(
      decideMobAction({ mob, state, items, mobs: [...mobs, def], config, rng: () => 0 }),
    ).toEqual({ type: 'heal' });
  });

  it('стрелок: distance 4, range 3 → move', () => {
    const mob = mobFixture('bandit_shooter', { q: 5, r: 3 }, { abilityCooldowns: { aimed_shot: 2 } });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state).type).toBe('move');
  });

  it('стрелок: distance 1, range 3, AP хватает → отходит на дистанцию', () => {
    const player = playerFixture();
    const mob = mobFixture('bandit_shooter', { q: 2, r: 3 }, { abilityCooldowns: { aimed_shot: 2 } });
    const state = makeState([player, mob]);
    const decision = decide(mob, state);
    expect(decision.type).toBe('move');
    if (decision.type === 'move') {
      expect(hexDistance(decision.to, player.hex)).toBeGreaterThan(1);
      expect(hexDistance(decision.to, player.hex)).toBeLessThanOrEqual(3);
    }
  });

  it('стрелок: distance 1, AP не хватает на шаг+выстрел → стреляет в упор', () => {
    const mob = mobFixture('bandit_shooter', { q: 2, r: 3 }, { ap: 11, abilityCooldowns: { aimed_shot: 2 } });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state)).toMatchObject({ type: 'shoot', targetId: 'player' });
  });

  it('стрелок: distance 2, range 3 → отходит до дистанции 3', () => {
    const player = playerFixture();
    const mob = mobFixture('bandit_shooter', { q: 3, r: 3 }, { abilityCooldowns: { aimed_shot: 2 } });
    const state = makeState([player, mob]);
    const decision = decide(mob, state);
    expect(decision.type).toBe('move');
    if (decision.type === 'move') {
      expect(hexDistance(decision.to, player.hex)).toBe(3);
    }
  });
});

describe('decideMobAction: coward', () => {
  it('wounded coward keeps fighting instead of fleeing', () => {
    const mob = mobFixture('bandit_scout', { q: 5, r: 3 }, { hp: 8, hpMax: 30 });
    const state = makeState([playerFixture(), mob]);
    const decision = decide(mob, state);
    expect(decision.type).not.toBe('flee');
    expect(['move', 'shoot', 'wait']).toContain(decision.type);
  });

  it('hp 20/30 → shoot/move как aggressive', () => {
    const mob = mobFixture('bandit_scout', { q: 2, r: 3 }, { hp: 20, hpMax: 30 });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state)).toMatchObject({ type: 'shoot', targetId: 'player' });
  });
});

describe('decideMobAction: role abilities', () => {
  it('rust_hulk ниже 50% HP в радиусе 2 → готовит slam', () => {
    const mob = mobFixture('rust_hulk', { q: 3, r: 3 }, { hp: 40, hpMax: 90 });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state)).toMatchObject({
      type: 'telegraph',
      abilityId: 'slam',
      targetId: 'player',
      targetHex: { q: 1, r: 3 },
    });
  });

  it('rust_hulk выше 50% HP → обычная атака, без slam', () => {
    const mob = mobFixture('rust_hulk', { q: 3, r: 3 }, { hp: 80, hpMax: 90 });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state)).toMatchObject({ type: 'move' });
  });

  it('spore_priest лечит раненого союзника, если он рядом', () => {
    const healer = mobFixture('spore_priest', { q: 5, r: 3 });
    const wounded = mobFixture('bandit_scout', { q: 5, r: 4 }, {
      id: 'mob_2',
      hp: 10,
      hpMax: 30,
    });
    const state = makeState([playerFixture(), healer, wounded]);
    expect(decide(healer, state)).toMatchObject({
      type: 'telegraph',
      abilityId: 'spore_mend',
      targetId: 'mob_2',
      targetHex: { q: 5, r: 4 },
    });
  });

  it('spore_priest без раненых ставит споровое облако', () => {
    const healer = mobFixture('spore_priest', { q: 3, r: 3 });
    const state = makeState([playerFixture(), healer]);
    expect(decide(healer, state)).toMatchObject({
      type: 'telegraph',
      abilityId: 'spore_cloud',
      targetId: 'player',
    });
  });

  it('spore_priest ниже 50% HP выбирает вторую фазу spore_burst', () => {
    const healer = mobFixture('spore_priest', { q: 3, r: 3 }, {
      hp: 20,
      hpMax: 60,
      abilityCooldowns: { spore_mend: 3 },
    });
    const state = makeState([playerFixture(), healer]);
    expect(decide(healer, state)).toMatchObject({
      type: 'telegraph',
      abilityId: 'spore_burst',
      targetId: 'player',
    });
  });

  it('marauder с союзником использует боевой клич', () => {
    const leader = mobFixture('marauder', { q: 5, r: 3 });
    const ally = mobFixture('bandit_scout', { q: 5, r: 4 }, { id: 'mob_2' });
    const state = makeState([playerFixture(), leader, ally]);
    expect(decide(leader, state)).toMatchObject({
      type: 'telegraph',
      abilityId: 'warcry',
      targetId: 'mob_1',
      targetHex: { q: 5, r: 3 },
    });
  });

  it('одинокий marauder не тратит ход на клич', () => {
    const mob = mobFixture('marauder', { q: 4, r: 3 });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state)).toMatchObject({ type: 'shoot', targetId: 'player' });
  });

  it('spore_shaman лечит раненого союзника', () => {
    const healer = mobFixture('spore_shaman', { q: 5, r: 3 });
    const wounded = mobFixture('bandit_scout', { q: 5, r: 4 }, {
      id: 'mob_2',
      hp: 10,
      hpMax: 30,
    });
    const state = makeState([playerFixture(), healer, wounded]);
    expect(decide(healer, state)).toMatchObject({
      type: 'telegraph',
      abilityId: 'spore_mend',
      targetId: 'mob_2',
    });
  });

  it('bandit_shooter готовит aimed_shot вместо обычного выстрела', () => {
    const mob = mobFixture('bandit_shooter', { q: 4, r: 3 });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state)).toMatchObject({
      type: 'telegraph',
      abilityId: 'aimed_shot',
      targetId: 'player',
    });
  });

  it('slam на cooldown → обычное поведение', () => {
    const mob = mobFixture('rust_hulk', { q: 3, r: 3 }, {
      hp: 40,
      hpMax: 90,
      abilityCooldowns: { slam: 2 },
    });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state)).toMatchObject({ type: 'move' });
  });
});

describe('decideMobAction: общие правила', () => {
  it('ap < moveCost при далёкой цели → wait', () => {
    const mob = mobFixture('pipe_rat', { q: 6, r: 3 }, { ap: 3 });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state)).toEqual({ type: 'wait' });
  });

  it('все враги мертвы → wait', () => {
    const mob = mobFixture('pipe_rat', { q: 2, r: 3 });
    const state = makeState([playerFixture({ hp: 0 }), mob]);
    expect(decide(mob, state)).toEqual({ type: 'wait' });
  });

  it('мёртвый моб → wait', () => {
    const mob = mobFixture('pipe_rat', { q: 2, r: 3 }, { hp: 0 });
    const state = makeState([playerFixture(), mob]);
    expect(decide(mob, state)).toEqual({ type: 'wait' });
  });
});

describe('findBestMoveHex', () => {
  const base = {
    from: { q: 3, r: 3 },
    targetHex: { q: 0, r: 0 },
    obstacles: [wall(1, 0)],
    occupiedHexes: [] as { q: number; r: number }[],
    mapWidth: 10,
    mapHeight: 10,
  };

  it('предпочитает гекс с LOS', () => {
    // "2,0" is close but the wall at (1,0) blocks LOS; "0,2" has LOS but is farther.
    const reachable = new Set(['2,0', '0,2']);
    const best = findBestMoveHex({ ...base, reachable, weaponRange: 2, needsLos: true });
    expect(best).toEqual({ q: 0, r: 2 });
  });

  it('без LOS-предпочтения выбирает ближайший', () => {
    const reachable = new Set(['0,2', '0,1']);
    const best = findBestMoveHex({ ...base, reachable, weaponRange: 1, needsLos: false });
    expect(best).toEqual({ q: 0, r: 1 });
  });

  it('пустой reachable → null', () => {
    expect(
      findBestMoveHex({
        ...base,
        reachable: new Set<string>(),
        weaponRange: 1,
        needsLos: true,
      }),
    ).toBeNull();
  });
});


describe('v1.57 smart NPC aim zone', () => {
  it('uses the 65/15/10/10 torso/legs/arms/head distribution', () => {
    expect(NPC_AIM_WEIGHTS).toEqual([
      { zone: 'torso', weight: 0.65 },
      { zone: 'legs', weight: 0.15 },
      { zone: 'arms', weight: 0.1 },
      { zone: 'head', weight: 0.1 },
    ]);
    const counts: Record<string, number> = { torso: 0, legs: 0, arms: 0, head: 0 };
    const total = 10_000;
    for (let i = 0; i < total; i += 1) {
      const zone = chooseNpcAimZone(() => (i + 0.5) / total);
      counts[zone] += 1;
    }
    expect(counts).toEqual({ torso: 6500, legs: 1500, arms: 1000, head: 1000 });
    expect(chooseNpcAimZone(() => 0)).toBe('torso');
    expect(chooseNpcAimZone(() => 0.65)).toBe('legs');
    expect(chooseNpcAimZone(() => 0.8)).toBe('arms');
    expect(chooseNpcAimZone(() => 0.9)).toBe('head');
    expect(chooseNpcAimZone(() => 1)).toBe('head');
  });

  it('passes the chosen zone into the shoot decision', () => {
    const mob = mobFixture('pipe_rat', { q: 2, r: 3 });
    const state = makeState([playerFixture(), mob]);
    const zoneFor = (roll: number) =>
      decideMobAction({
        mob,
        state,
        items,
        mobs,
        config,
        rng: () => roll,
      });
    expect(zoneFor(0.1)).toMatchObject({ type: 'shoot', zone: 'torso' });
    expect(zoneFor(0.7)).toMatchObject({ type: 'shoot', zone: 'legs' });
    expect(zoneFor(0.85)).toMatchObject({ type: 'shoot', zone: 'arms' });
    expect(zoneFor(0.95)).toMatchObject({ type: 'shoot', zone: 'head' });
  });
});
