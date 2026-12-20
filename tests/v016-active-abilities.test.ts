// v0.16: active abilities — gating, area psi, ally heal, barricade, poison,
// profession actives and psi kits.

import { beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { applyAction, runEnemyTurn } from '../server/game/battle/engine';
import type { BattleState, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  abilityLockReason,
  unlockedAbilities,
} from '../server/game/entities/ability';
import { psiRegenPerMinute } from '../server/game/entities/regeneration';

const ROOT = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(ROOT);
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;
const abilities = gameData.abilities.abilities;
const NOW = '2026-01-01T00:00:00.000Z';

beforeAll(() => {
  setI18n(loadI18n(ROOT));
});

function player(over: Partial<Participant> = {}): Participant {
  return {
    id: 'player',
    kind: 'player',
    refId: '1',
    stats: { str: 3, agi: 3, int: 6, end: 3, per: 10, intel: 6 },
    hp: 65,
    hpMax: 65,
    zoneHp: initialZoneHp(65),
    ap: 21,
    apMax: 21,
    hex: { q: 1, r: 3 },
    position: 'stand',
    facing: 0,
    equipment: {
      weaponId: 'pipe_carbine',
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    weaponCharges: 1,
    effects: [],
    psi: 60,
    psiMax: 60,
    abilityCooldowns: {},
    characterName: 'Test',
    level: 12,
    side: 'player',
    ...over,
  };
}

function mob(over: Partial<Participant> = {}): Participant {
  return {
    id: 'mob_1',
    kind: 'mob',
    refId: 'pipe_rat',
    stats: { str: 3, agi: 3, int: 3, end: 3, per: 3, intel: 3 },
    hp: 60,
    hpMax: 60,
    zoneHp: initialZoneHp(60),
    ap: 12,
    apMax: 12,
    hex: { q: 2, r: 3 },
    position: 'stand',
    facing: 3,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects: [],
    mobLevel: 1,
    mobNameKey: 'mob.pipe_rat.name',
    side: 'enemy',
    ...over,
  };
}

function makeState(participants: Participant[]): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase: 'player_turn',
    map: { width: 10, height: 10, obstacles: [] },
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

function act(
  state: BattleState,
  action: Parameters<typeof applyAction>[0]['action'],
  rngValues: number[] = [0.5],
) {
  let index = 0;
  const rng = () => (index < rngValues.length ? rngValues[index++] : 0.99);
  return applyAction({
    state,
    action,
    config,
    items,
    mobs,
    abilities,
    rng,
    lang: 'ru',
  });
}

describe('ability gating', () => {
  it('gates psi by awakening and level', () => {
    const locked = abilityLockReason(
      abilities.find((ability) => ability.id === 'pyrokinesis')!,
      { level: 1, profession: null },
      abilities,
    );
    expect(locked).toBe('level');
    expect(unlockedAbilities(abilities, {
      level: 6,
      profession: 'psionik',
      psi_awakened: 0,
    })).toHaveLength(0);
    expect(unlockedAbilities(abilities, {
      level: 6,
      profession: 'psionik',
      psi_awakened: 1,
    }).map((ability) => ability.id)).toContain('pyrokinesis');
    expect(unlockedAbilities(abilities, {
      level: 6,
      profession: null,
      psi_awakened: 0,
    })).toHaveLength(0);
  });

  it('gives each profession only its own active', () => {
    const mercenary = unlockedAbilities(abilities, {
      level: 20,
      profession: 'mercenary',
    }).map((ability) => ability.id);
    expect(mercenary).toEqual(['one_shot_one_death']);
    const stalker = unlockedAbilities(abilities, {
      level: 20,
      profession: 'stalker',
    }).map((ability) => ability.id);
    expect(stalker).toEqual(['sneak']);
  });

  it('hides later psi powers below their unlock level', () => {
    const low = unlockedAbilities(abilities, {
      level: 9,
      profession: 'psionik',
      psi_awakened: 1,
    }).map((ability) => ability.id);
    expect(low).not.toContain('inferno');
    expect(low).toContain('supernova');
  });
});

describe('psi area and ally abilities', () => {
  it('Supernova damages every target inside the radius', () => {
    const second = mob({ id: 'mob_2', hex: { q: 3, r: 3 } });
    const result = act(makeState([player(), mob(), second]), {
      type: 'useAbility',
      abilityId: 'supernova',
      to: { q: 2, r: 3 },
    }, [0.99, 0.5, 0.5]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const hit = result.newState.participants.filter((entry) => entry.kind === 'mob');
    expect(hit[0].hp).toBeLessThan(60);
    expect(hit[1].hp).toBeLessThan(60);
    const caster = result.newState.participants.find((entry) => entry.id === 'player')!;
    expect(caster.psi).toBe(44);
    expect(caster.abilityCooldowns?.supernova).toBe(3);
  });

  it('Distant cure heals an ally instead of the caster', () => {
    const ally = player({
      id: 'player_2',
      refId: '2',
      characterName: 'Ally',
      hp: 30,
      hex: { q: 3, r: 3 },
    });
    const result = act(makeState([player(), ally, mob()]), {
      type: 'useAbility',
      abilityId: 'distant_cure',
      targetId: 'player_2',
    }, [0.5]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const healed = result.newState.participants.find((entry) => entry.id === 'player_2')!;
    expect(healed.hp).toBeGreaterThan(30);
    expect(result.newState.participants.find((entry) => entry.id === 'player')!.hp).toBe(65);
  });

  it('Inferno leaves burning ground that hurts late arrivals', () => {
    const result = act(makeState([player(), mob({ hex: { q: 4, r: 3 } })]), {
      type: 'useAbility',
      abilityId: 'inferno',
      to: { q: 3, r: 3 },
    }, [0.9, 0.9, 0.9, 0.9]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const area = result.newState.areas?.find((entry) => entry.id === 'ability_inferno');
    expect(area).toMatchObject({
      kind: 'burn',
      center: { q: 3, r: 3 },
      radius: 2,
      damagePerRound: 3,
    });
    // A target that walks into the zone after the cast still burns.
    const late = mob({
      id: 'mob_2',
      refId: 'pipe_rat',
      hex: { q: 3, r: 3 },
      hp: 60,
      hpMax: 60,
      zoneHp: initialZoneHp(60),
    });
    const state: BattleState = {
      ...result.newState,
      participants: [...result.newState.participants, late],
      turnOrder: [...result.newState.turnOrder, 'mob_2'],
      phase: 'enemy_turn',
    };
    const tick = runEnemyTurn({
      state,
      config,
      items,
      mobs,
      rng: () => 0.99,
      lang: 'ru',
    });
    expect(tick.newState.participants.find((entry) => entry.id === 'mob_2')!.hp)
      .toBeLessThan(60);
  });

  it('Viper bite applies poison with an AP penalty', () => {
    const result = act(makeState([player(), mob()]), {
      type: 'useAbility',
      abilityId: 'viper_bite',
      targetId: 'mob_1',
    }, [0.5, 0.5]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const target = result.newState.participants.find((entry) => entry.id === 'mob_1')!;
    const poison = target.effects.find((effect) => effect.kind === 'poison');
    expect(poison?.payload).toMatchObject({ damagePerRound: 3, apPenalty: 2 });
  });
});

describe('barricade terrain', () => {
  it('creates a barricade that blocks movement and expires', () => {
    const result = act(makeState([player(), mob()]), {
      type: 'useAbility',
      abilityId: 'barricade',
      to: { q: 2, r: 4 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const obstacle = result.newState.map.obstacles.find(
      (entry) => entry.type === 'barricade',
    );
    expect(obstacle).toMatchObject({
      blocksMove: true,
      blocksMelee: true,
      blocksLos: false,
      ttlRounds: 3,
    });

    let state = result.newState;
    for (let round = 0; round < 3; round += 1) {
      const tick = runEnemyTurn({
        state: { ...state, phase: 'enemy_turn' },
        config,
        items,
        mobs,
        rng: () => 0.99,
        lang: 'ru',
      });
      state = tick.newState;
    }
    expect(state.map.obstacles.filter((entry) => entry.type === 'barricade')).toHaveLength(0);
  });

  it('rejects a barricade on an occupied hex', () => {
    const result = act(makeState([player(), mob()]), {
      type: 'useAbility',
      abilityId: 'barricade',
      to: { q: 2, r: 3 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('occupied');
  });
});

describe('profession actives and psi kits', () => {
  it('One shot, one death sets a guaranteed crit buff', () => {
    const result = act(makeState([player(), mob()]), {
      type: 'useAbility',
      abilityId: 'one_shot_one_death',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const caster = result.newState.participants.find((entry) => entry.id === 'player')!;
    const buff = caster.effects.find((effect) => effect.id === 'ability_one_shot_one_death');
    expect(buff?.payload).toMatchObject({ critReady: 1 });
  });

  it('Run! grants AP immediately', () => {
    const result = act(makeState([player({ ap: 10 }), mob()]), {
      type: 'useAbility',
      abilityId: 'run',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const caster = result.newState.participants.find((entry) => entry.id === 'player')!;
    expect(caster.ap).toBe(12);
  });

  it('PsiKit restores psi in battle', () => {
    const kit = items.find((item) => item.id === 'psi_kit_crude')!;
    const result = act(makeState([player({ psi: 10 }), mob()]), {
      type: 'useItem',
      itemId: kit.id,
      inventoryId: 1,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.newState.participants.find((entry) => entry.id === 'player')!.psi).toBe(50);
  });

  it('shoots the ground with an empty hex and spends a round', () => {
    const result = act(makeState([player({ weaponCharges: 2 }), mob()]), {
      type: 'shoot',
      to: { q: 2, r: 4 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const caster = result.newState.participants.find((entry) => entry.id === 'player')!;
    expect(caster.ap).toBe(11);
    expect(caster.weaponCharges).toBe(1);
    expect(result.newState.log.some((entry) => entry.meta?.to)).toBe(true);
  });

  it('resolves a ground shot at an occupied hex as a normal hit', () => {
    const result = act(makeState([player(), mob()]), {
      type: 'shoot',
      to: { q: 2, r: 3 },
    }, [0, 0.99, 0.99, 0.99]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.newState.participants.find((entry) => entry.id === 'mob_1')!.hp)
      .toBeLessThan(60);
  });

  it('psi regeneration is 5% of the pool per minute', () => {
    expect(psiRegenPerMinute(210)).toBe(10);
    expect(psiRegenPerMinute(20)).toBe(1);
  });
});
