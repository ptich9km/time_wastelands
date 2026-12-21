import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';
import { applyAction, runEnemyTurn, shootChance } from '../engine';
import { applyZoneDamage, initialZoneHp } from '../formulas';
import type { BattleState, Effect, Participant } from '../state';
import type { Action } from '../actions';
import { loadGameData } from '../../../schemas/loader';
import { loadI18n, setI18n } from '../../../i18n';

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;
const pistol = items.find((item) => item.id === 'army_pistol')!;
if (pistol.type !== 'weapon') throw new Error('test fixture: army_pistol is not a weapon');
const pipe = items.find((item) => item.id === 'rusty_pipe')!;
if (pipe.type !== 'weapon') throw new Error('test fixture: rusty_pipe is not a weapon');

beforeAll(() => {
  setI18n(loadI18n(path.join(ROOT, 'data')));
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
  const mob = mobs.find((entry) => entry.id === 'pipe_rat')!;
  return {
    id: 'mob_1',
    kind: 'mob',
    refId: mob.id,
    stats: { ...mob.stats },
    hp: mob.hp,
    hpMax: mob.hp,
    zoneHp: initialZoneHp(mob.hp),
    ap: 12,
    apMax: 12,
    hex: { q: 3, r: 3 },
    position: 'stand',
    facing: 0,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects: [],
    mobLevel: mob.level,
    mobNameKey: mob.nameKey,
    ...over,
  };
}

function makeState(
  participants: Participant[] = [playerFixture(), mobFixture()],
  phase: BattleState['phase'] = 'player_turn',
): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase,
    map: { width: 10, height: 10, obstacles: [] },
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

function effect(id: string, payload: Record<string, unknown> = {}): Effect {
  return { id, kind: 'debuff', ttlRounds: 999, payload };
}

describe('initialZoneHp', () => {
  it('uses 0.6 / 1.0 / 0.4 proportions and keeps torso current HP', () => {
    const full = initialZoneHp(65);
    expect(full.head).toEqual({ hp: 39, hpMax: 39 });
    expect(full.torso).toEqual({ hp: 65, hpMax: 65 });
    expect(full.arms).toEqual({ hp: 26, hpMax: 26 });
    expect(full.legs).toEqual({ hp: 26, hpMax: 26 });

    const injured = initialZoneHp(65, 40);
    expect(injured.torso).toEqual({ hp: 40, hpMax: 65 });
  });
});

describe('applyZoneDamage', () => {
  it('torso at 0 kills the participant', () => {
    const result = applyZoneDamage(playerFixture(), 'torso', 65);
    expect(result.zoneBroke).toBe(true);
    expect(result.newParticipant.hp).toBe(0);
    expect(result.newParticipant.zoneHp.torso.hp).toBe(0);
  });

  it('head at 0 applies concussion and keeps the participant alive', () => {
    const p = playerFixture();
    p.zoneHp.head.hp = 1;
    const result = applyZoneDamage(p, 'head', 1);
    expect(result.zoneBroke).toBe(true);
    expect(result.newParticipant.hp).toBe(64);
    expect(result.newParticipant.zoneHp.head.hp).toBe(0);
    expect(result.effect).toMatchObject({ id: 'concussion', ttlRounds: 3 });
  });

  it('arms at 0 applies arm_broken and keeps the participant alive', () => {
    const p = playerFixture();
    p.zoneHp.arms.hp = 1;
    const result = applyZoneDamage(p, 'arms', 1);
    expect(result.zoneBroke).toBe(true);
    expect(result.newParticipant.hp).toBe(64);
    expect(result.newParticipant.zoneHp.arms.hp).toBe(0);
    expect(result.effect).toMatchObject({ id: 'arm_broken', ttlRounds: 999 });
  });

  it('legs at 0 applies leg_broken and keeps the participant alive', () => {
    const p = playerFixture();
    p.zoneHp.legs.hp = 1;
    const result = applyZoneDamage(p, 'legs', 1);
    expect(result.zoneBroke).toBe(true);
    expect(result.newParticipant.hp).toBe(64);
    expect(result.newParticipant.zoneHp.legs.hp).toBe(0);
    expect(result.effect).toMatchObject({ id: 'leg_broken', ttlRounds: 999 });
  });

  it('does not duplicate an effect on a second hit to a broken limb', () => {
    const p = playerFixture();
    p.zoneHp.arms.hp = 1;
    const first = applyZoneDamage(p, 'arms', 1);
    const second = applyZoneDamage(first.newParticipant, 'arms', 5);
    expect(second.zoneBroke).toBe(false);
    expect(second.newParticipant.effects.filter((e) => e.id === 'arm_broken')).toHaveLength(1);
  });

  it('can break a limb early on the 5% chance roll', () => {
    const p = playerFixture();
    const broken = applyZoneDamage(p, 'legs', 1, { breakChance: 0.05, rng: () => 0.04 });
    expect(broken.zoneBroke).toBe(true);
    expect(broken.instantBreak).toBe(true);
    expect(broken.newParticipant.zoneHp.legs.hp).toBe(0);
    expect(broken.newParticipant.effects.some((e) => e.id === 'leg_broken')).toBe(true);

    const intact = applyZoneDamage(p, 'legs', 1, { breakChance: 0.05, rng: () => 0.06 });
    expect(intact.zoneBroke).toBe(false);
    expect(intact.instantBreak).toBeUndefined();
    expect(intact.newParticipant.effects).toHaveLength(0);
  });

  it('hybrid: four 10-damage head hits leave 25 HP and concussion', () => {
    let p = playerFixture();
    for (let i = 0; i < 4; i += 1) {
      p = applyZoneDamage(p, 'head', 10).newParticipant;
    }
    expect(p.hp).toBe(25);
    expect(p.zoneHp.head.hp).toBe(0);
    expect(p.effects.some((e) => e.id === 'concussion')).toBe(true);
  });

  it('hybrid: seven 10-damage head hits kill through general HP', () => {
    let p = playerFixture();
    for (let i = 0; i < 7; i += 1) {
      p = applyZoneDamage(p, 'head', 10).newParticipant;
    }
    expect(p.hp).toBe(0);
  });

  it('hybrid: hitting an already broken zone still reduces general HP', () => {
    let p = playerFixture();
    for (let i = 0; i < 4; i += 1) {
      p = applyZoneDamage(p, 'head', 10).newParticipant;
    }
    const after = applyZoneDamage(p, 'head', 5).newParticipant;
    expect(after.hp).toBe(20);
    expect(after.effects.filter((e) => e.id === 'concussion')).toHaveLength(1);
  });

  it('torso zone HP always mirrors general HP', () => {
    const afterHead = applyZoneDamage(playerFixture(), 'head', 10).newParticipant;
    expect(afterHead.hp).toBe(55);
    expect(afterHead.zoneHp.torso.hp).toBe(55);

    const afterTorso = applyZoneDamage(afterHead, 'torso', 10).newParticipant;
    expect(afterTorso.hp).toBe(45);
    expect(afterTorso.zoneHp.torso.hp).toBe(45);
  });

  it('hybrid: seven head hits kill a mob too', () => {
    let mob = mobFixture({
      hp: 65,
      hpMax: 65,
      zoneHp: initialZoneHp(65),
    });
    for (let i = 0; i < 7; i += 1) {
      mob = applyZoneDamage(mob, 'head', 10).newParticipant;
    }
    expect(mob.hp).toBe(0);
  });
});

describe('zone effect modifiers', () => {
  it('leg_broken raises the chance to hit by the dodge penalty', () => {
    const player = playerFixture({ stats: { ...playerFixture().stats, per: 1 } });
    const target = mobFixture();
    const base = shootChance({
      player,
      target,
      weapon: pistol,
      zone: 'head',
      distanceHexes: 3,
      config,
    });
    const broken = shootChance({
      player,
      target: { ...target, effects: [effect('leg_broken', { dodgePenalty: 40 })] },
      weapon: pistol,
      zone: 'head',
      distanceHexes: 3,
      config,
    });
    expect(broken).toBeCloseTo(base + 40, 5);
  });

  it('concussion lowers the chance to hit by the hit penalty', () => {
    const player = playerFixture({
      stats: { ...playerFixture().stats, per: 4 },
      effects: [effect('concussion', { hitPenalty: 30 })],
    });
    const target = mobFixture();
    const base = shootChance({
      player: playerFixture({ stats: { ...playerFixture().stats, per: 4 } }),
      target,
      weapon: pistol,
      zone: 'head',
      distanceHexes: 3,
      config,
    });
    const hit = shootChance({
      player,
      target,
      weapon: pistol,
      zone: 'head',
      distanceHexes: 3,
      config,
    });
    expect(hit).toBeCloseTo(base - 30, 5);
  });

  it('arm_broken lowers accuracy and shortens range', () => {
    const player = playerFixture({
      stats: { ...playerFixture().stats, per: 4 },
      effects: [effect('arm_broken', { hitPenalty: 20, rangeMultiplier: 0.5 })],
    });
    const target = mobFixture();
    const normal = shootChance({
      player: playerFixture({ stats: { ...playerFixture().stats, per: 4 } }),
      target,
      weapon: pistol,
      zone: 'head',
      distanceHexes: 3,
      config,
    });
    const broken = shootChance({
      player,
      target,
      weapon: pistol,
      zone: 'head',
      distanceHexes: 3,
      config,
    });
    expect(broken).toBeLessThan(normal);
  });
});

describe('engine zone integration', () => {
  it('head break keeps the target alive and logs zone_broke', () => {
    const mob = mobFixture();
    mob.zoneHp.head.hp = 1;
    const res = act(makeState([playerFixture(), mob]), {
      type: 'shoot', targetId: 'mob_1', zone: 'head',
    }, [0, 0, 0.99, 0.99]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const updated = res.newState.participants.find((p) => p.id === 'mob_1')!;
    expect(updated.hp).toBeGreaterThan(0);
    expect(updated.zoneHp.head.hp).toBe(0);
    expect(updated.effects.some((e) => e.id === 'concussion')).toBe(true);
    expect(res.logEntries.some((e) => e.text.includes('выбито'))).toBe(true);
  });

  it('arm_broken makes a 3-hex pistol shot out of range', () => {
    const player = playerFixture({
      effects: [effect('arm_broken', { rangeMultiplier: 0.5 })],
    });
    const mob = mobFixture({ hex: { q: 4, r: 3 } });
    expect(act(makeState([player, mob]), {
      type: 'shoot', targetId: 'mob_1', zone: 'torso',
    })).toMatchObject({ ok: false, error: 'out_of_range' });
  });

  it('arm_broken blocks a two-handed weapon', () => {
    const player = playerFixture({
      equipment: {
        weaponId: 'rusty_pipe',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: undefined,
      effects: [effect('arm_broken', { hitPenalty: 20 })],
    });
    const mob = mobFixture({ hex: { q: 2, r: 3 } });
    expect(act(makeState([player, mob]), {
      type: 'shoot', targetId: 'mob_1', zone: 'torso',
    })).toMatchObject({ ok: false, error: 'arm_broken_two_handed' });
  });

  it('arm_broken only penalizes a one-handed weapon', () => {
    const player = playerFixture({
      effects: [effect('arm_broken', { hitPenalty: 20, rangeMultiplier: 0.5 })],
    });
    const mob = mobFixture({ hex: { q: 2, r: 3 } });
    const res = act(makeState([player, mob]), {
      type: 'shoot', targetId: 'mob_1', zone: 'torso',
    }, [0, 0, 0.99, 0.99]);
    expect(res.ok).toBe(true);
  });

  it('instant break is logged separately', () => {
    // v1.03: army_pistol hits harder; use a tankier dummy so it survives.
    const mob = mobFixture({ hp: 100, hpMax: 100, zoneHp: initialZoneHp(100) });
    const res = act(makeState([playerFixture(), mob]), {
      type: 'shoot', targetId: 'mob_1', zone: 'arms',
    }, [0, 0, 0.99, 0.99, 0.01]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const updated = res.newState.participants.find((p) => p.id === 'mob_1')!;
    expect(updated.effects.some((e) => e.id === 'arm_broken')).toBe(true);
    expect(res.logEntries.some((e) => e.text.includes('вскрикивает'))).toBe(true);
  });

  it('arm_broken halves melee damage', () => {
    const player = playerFixture({
      equipment: {
        weaponId: 'hunting_knife',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: undefined,
      effects: [effect('arm_broken', { meleeDamageMultiplier: 0.5 })],
    });
    const mob = mobFixture({ hex: { q: 2, r: 3 } });
    const res = act(makeState([player, mob]), {
      type: 'shoot', targetId: 'mob_1', zone: 'torso',
    }, [0, 0, 0.99, 0.99]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.newState.participants.find((p) => p.id === 'mob_1')!.hp).toBe(20);
  });

  it('leg_broken increases movement cost', () => {
    const player = playerFixture({
      effects: [effect('leg_broken', { moveCostMultiplier: 1.5 })],
    });
    const res = act(makeState([player, mobFixture()]), {
      type: 'move', to: { q: 2, r: 3 },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.newState.participants.find((p) => p.id === 'player')!.ap).toBe(15);
  });

  it('concussion expires, permanent limb effects stay', () => {
    const player = playerFixture({
      effects: [
        { id: 'concussion', kind: 'debuff', ttlRounds: 3, payload: { hitPenalty: 30 } },
        effect('arm_broken', { hitPenalty: 20 }),
      ],
    });
    const mob = mobFixture({ hp: 0 });
    const state = makeState([player, mob], 'enemy_turn');
    const res = runEnemyTurn({ state, config, items, mobs, rng: () => 0.99, lang: 'ru' });
    const updated = res.newState.participants.find((p) => p.id === 'player')!;
    expect(updated.effects.find((e) => e.id === 'concussion')?.ttlRounds).toBe(2);
    expect(updated.effects.find((e) => e.id === 'arm_broken')?.ttlRounds).toBe(999);
  });

  it('a mob shot can break the player arm', () => {
    const player = playerFixture();
    player.zoneHp.arms.hp = 1;
    const mob = mobFixture({ hex: { q: 2, r: 3 } });
    const state = makeState([player, mob], 'enemy_turn');
    const res = runEnemyTurn({
      state,
      config,
      items,
      mobs,
      // 0.85 -> arms zone from the smart NPC aim distribution, then hit/min
      // damage/non-crit; leftover rolls miss the follow-up attack.
      rng: (() => {
        let i = 0;
        const values = [0.85, 0, 0, 0.99, 0.99, 0, 0, 0.99];
        return () => (i < values.length ? values[i++] : 0.99);
      })(),
      lang: 'ru',
    });
    const updated = res.newState.participants.find((p) => p.id === 'player')!;
    expect(updated.hp).toBeGreaterThan(0);
    expect(updated.effects.some((e) => e.id === 'arm_broken')).toBe(true);
  });
});
