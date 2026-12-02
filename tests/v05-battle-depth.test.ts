// v0.5-fix: battle depth — real NPC armour, poison/bleed/stun and the psi
// ability framework with its six starter abilities.

import { beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { applyAction, runEnemyTurn } from '../server/game/battle/engine';
import type { BattleState, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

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
    psi: 40,
    psiMax: 60,
    abilityCooldowns: {},
    characterName: 'Test',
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
  rngValues: number[] = [0],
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

describe('real NPC armour', () => {
  it('absorbs a head shot instead of adding invisible HP', () => {
    const unarmored = act(makeState([player(), mob()]), {
      type: 'shoot', targetId: 'mob_1', zone: 'head',
    }, [0, 0.99, 0.99, 0.99]);
    const armored = act(makeState([
      player(),
      mob({
        equipment: {
          weaponId: null,
          armor: { head: 'combat_helmet', torso: null, arms: null, legs: null },
        },
      }),
    ]), {
      type: 'shoot', targetId: 'mob_1', zone: 'head',
    }, [0, 0.99, 0.99, 0.99]);
    expect(unarmored.ok && armored.ok).toBe(true);
    if (!unarmored.ok || !armored.ok) return;
    const plainHead = unarmored.newState.participants.find((p) => p.id === 'mob_1')!.zoneHp.head.hp;
    const armoredHead = armored.newState.participants.find((p) => p.id === 'mob_1')!.zoneHp.head.hp;
    expect(armoredHead).toBeGreaterThan(plainHead);
  });
});

describe('influence system', () => {
  it('ticks poison and bleed independently and cures them', () => {
    const poisoned = player({
      effects: [
        { id: 'poison', kind: 'poison', ttlRounds: 2, payload: { damagePerRound: 2 } },
        { id: 'bleed', kind: 'bleed', ttlRounds: 2, payload: { damagePerRound: 3 } },
      ],
    });
    const state = makeState([poisoned, mob()]);
    state.phase = 'enemy_turn';
    const turn = runEnemyTurn({ state, config, items, mobs, rng: () => 0.99, lang: 'ru' });
    const after = turn.newState.participants.find((p) => p.id === 'player')!;
    expect(after.hp).toBe(60);
    expect(turn.logEntries.some((entry) => entry.text.includes('яда'))).toBe(true);
    expect(turn.logEntries.some((entry) => entry.text.includes('кровотечения'))).toBe(true);

    const cured = act(
      makeState([poisoned, mob()]),
      { type: 'useAbility', abilityId: 'antidote' },
      [0],
    );
    expect(cured.ok).toBe(true);
    if (!cured.ok) return;
    expect(
      cured.newState.participants.find((p) => p.id === 'player')!.effects
        .some((effect) => effect.kind === 'poison' || effect.kind === 'bleed'),
    ).toBe(false);
  });
});

describe('psi framework', () => {
  it('casts Pyrokinesis: damage, burn, psi and cooldown', () => {
    const result = act(makeState([player(), mob()]), {
      type: 'useAbility', abilityId: 'pyrokinesis', targetId: 'mob_1',
    }, [0]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const caster = result.newState.participants.find((p) => p.id === 'player')!;
    const target = result.newState.participants.find((p) => p.id === 'mob_1')!;
    expect(caster.psi).toBe(30);
    expect(caster.ap).toBe(13);
    expect(caster.abilityCooldowns?.pyrokinesis).toBe(2);
    expect(target.hp).toBeLessThan(60);
    expect(target.effects.some((effect) => effect.kind === 'burn')).toBe(true);
  });

  it('rejects a second cast while the ability is cooling down', () => {
    const first = act(makeState([player(), mob()]), {
      type: 'useAbility', abilityId: 'pyrokinesis', targetId: 'mob_1',
    }, [0]);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = act(
      { ...first.newState, currentActorId: 'player', phase: 'player_turn' },
      { type: 'useAbility', abilityId: 'pyrokinesis', targetId: 'mob_1' },
      [0],
    );
    expect(second).toMatchObject({ ok: false, error: 'ability_cooldown' });
  });

  it('cures with Cure, shields with Psi Shield and stuns with Psi Stun', () => {
    const healed = act(
      makeState([player({ hp: 40 }), mob()]),
      { type: 'useAbility', abilityId: 'cure' },
      [0],
    );
    expect(healed.ok).toBe(true);
    if (!healed.ok) return;
    expect(healed.newState.participants.find((p) => p.id === 'player')!.hp).toBeGreaterThan(40);

    const shielded = act(
      makeState([player(), mob()]),
      { type: 'useAbility', abilityId: 'psi_shield' },
      [0],
    );
    expect(shielded.ok).toBe(true);
    if (!shielded.ok) return;
    expect(
      shielded.newState.participants.find((p) => p.id === 'player')!.effects
        .find((effect) => effect.id === 'ability_psi_shield')?.payload,
    ).toMatchObject({ damageReduction: 25 });

    const stunned = act(makeState([player(), mob()]), {
      type: 'useAbility', abilityId: 'psi_stun', targetId: 'mob_1',
    }, [0]);
    expect(stunned.ok).toBe(true);
    if (!stunned.ok) return;
    expect(
      stunned.newState.participants.find((p) => p.id === 'mob_1')!.effects
        .some((effect) => effect.kind === 'stun'),
    ).toBe(true);
  });
});
