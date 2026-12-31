// v0.5 spec-12: thrown weapons, blast damage, flare effects and energy heat.

import { beforeAll, describe, expect, it } from 'vitest';
import { mobNpcApMax } from '../server/game/entities/npc-stats';
import path from 'node:path';
import { applyAction, runEnemyTurn } from '../server/game/battle/engine';
import type { Action } from '../server/game/battle/actions';
import type { BattleState, Obstacle, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { getPerkBonuses } from '../server/game/entities/perk';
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
    ap: mobNpcApMax(def),
    apMax: mobNpcApMax(def),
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
  extra: Partial<Parameters<typeof applyAction>[0]> = {},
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
    ...extra,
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

  it('explodes a rocket in a one-hex radius and needs a reload after one shot', () => {
    const shooter = player({
      equipment: {
        weaponId: 'rpg7',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 1,
      ammoPools: { heavy: 5 },
    });
    const state = makeState([
      shooter,
      mob('mob_1', 'rust_hulk', { q: 2, r: 3 }),
      mob('mob_2', 'rust_hulk', { q: 3, r: 3 }),
      mob('mob_3', 'rust_hulk', { q: 4, r: 3 }),
    ]);
    const result = act(
      state,
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
      Array(20).fill(0),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const direct = result.newState.participants.find((entry) => entry.id === 'mob_1')!;
    const neighbour = result.newState.participants.find((entry) => entry.id === 'mob_2')!;
    const far = result.newState.participants.find((entry) => entry.id === 'mob_3')!;
    expect(direct.hp).toBeLessThan(90);
    expect(neighbour.hp).toBeLessThan(90);
    expect(far.hp).toBe(90);
    expect(result.newState.participants.find((entry) => entry.id === 'player')!.weaponCharges).toBe(0);
    expect(
      result.logEntries.some((entry) => (entry.meta as { blast?: { kind?: string } } | undefined)?.blast?.kind === 'rocket'),
    ).toBe(true);

    const reloadNeeded = act(
      result.newState,
      { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
      [0],
    );
    expect(reloadNeeded).toMatchObject({ ok: false, error: 'no_ammo' });
  });

  it('explodes a rocket ground shot at the impact hex', () => {
    const shooter = player({
      equipment: {
        weaponId: 'rpg7',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 1,
      ammoPools: { heavy: 5 },
    });
    const state = makeState([
      shooter,
      mob('mob_1', 'rust_hulk', { q: 3, r: 3 }),
    ]);
    const result = act(
      state,
      { type: 'shoot', to: { q: 2, r: 3 } },
      Array(20).fill(0),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(
      result.newState.participants.find((entry) => entry.id === 'mob_1')!.hp,
    ).toBeLessThan(90);
    expect(
      result.logEntries.some((entry) => (entry.meta as { blast?: { kind?: string } } | undefined)?.blast?.kind === 'rocket'),
    ).toBe(true);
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

  it('applies the player armor skill to explosion friendly fire', () => {
    const armored = player({
      hp: 100,
      hpMax: 100,
      zoneHp: initialZoneHp(100),
      equipment: {
        weaponId: 'rusty_pipe',
        armor: { head: null, torso: 'leather_jacket', arms: null, legs: null },
      },
    });
    const state = makeState([armored, mob('mob_1', 'rust_hulk', { q: 8, r: 3 })]);
    const throwAtSelf = { type: 'throw' as const, itemId: 'grenade_f1', inventoryId: 1, to: { q: 1, r: 3 } };
    const inventory = [{ id: 1, itemId: 'grenade_f1', qty: 1 }];
    const noSkill = act(state, throwAtSelf, [0, 0], inventory);
    const withSkill = act(state, throwAtSelf, [0, 0], inventory, { armorSkillBonus: 20 });
    expect(noSkill.ok).toBe(true);
    expect(withSkill.ok).toBe(true);
    if (!noSkill.ok || !withSkill.ok) return;
    const plainHp = noSkill.newState.participants.find((entry) => entry.id === 'player')!.hp;
    const skilledHp = withSkill.newState.participants.find((entry) => entry.id === 'player')!.hp;
    expect(skilledHp).toBeGreaterThan(plainHp);
  });

  // v1.99.4: the camper-flusher rule — a thrown grenade arcs over ANY cover,
  // so a wall between thrower and target no longer blocks the throw.
  it('throws a grenade over an intervening wall (camper flusher)', () => {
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
    expect(result.ok).toBe(true);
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
    expect(smoke.newState.areas).toEqual([
      expect.objectContaining({
        id: 'smoke_grenade',
        kind: 'smoke',
        center: { q: 2, r: 3 },
        radius: 1,
      }),
    ]);
    expect(smoke.newState.participants.find((entry) => entry.id === 'mob_1')!.effects).toEqual(
      [],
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

  it('fires a flare, spends its chamber, wears the launcher and trains the skill', () => {
    const state = makeState([
      player({
        equipment: { weaponId: 'flare_pistol', armor: { head: null, torso: null, arms: null, legs: null } },
        weaponCharges: 1,
        weaponCondition: { current: 60, max: 60, base: 60, accuracy: 0, magazine: 0, range: 0, damage: 0 },
      }),
      mob('mob_1', 'rust_hulk', { q: 2, r: 3 }),
    ]);
    const targetBefore = state.participants.find((entry) => entry.id === 'mob_1')!;
    const result = act(state, { type: 'fireFlare', to: { q: 2, r: 3 } }, [0]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const shooter = result.newState.participants.find((entry) => entry.id === 'player')!;
    expect(shooter.weaponCharges).toBe(0);
    expect(shooter.weaponShots).toBe(1);
    expect(result.weaponCategoryHit).toBe('flare');
    const target = result.newState.participants.find((entry) => entry.id === 'mob_1')!;
    expect(target.hp).toBeLessThan(targetBefore.hp);
    expect(target.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'flash',
          payload: expect.objectContaining({ hitPenalty: 20, stunRounds: 1 }),
        }),
      ]),
    );
  });

  it('applies the psi firearm penalty and monster damage to flare hits', () => {
    const make = () =>
      makeState([
        player({
          equipment: { weaponId: 'flare_pistol', armor: { head: null, torso: null, arms: null, legs: null } },
          weaponCharges: 1,
        }),
        mob('mob_1', 'rust_hulk', { q: 2, r: 3 }),
      ]);
    const neutral = act(make(), { type: 'fireFlare', to: { q: 2, r: 3 } }, [0], [], {
      playerBonuses: getPerkBonuses([], gameData.perks.perks),
    });
    const psyker = act(make(), { type: 'fireFlare', to: { q: 2, r: 3 } }, [0], [], {
      playerBonuses: getPerkBonuses(['psi_ascension'], gameData.perks.perks),
    });
    expect(neutral.ok && psyker.ok).toBe(true);
    if (!neutral.ok || !psyker.ok) return;
    const neutralHp = neutral.newState.participants.find((entry) => entry.id === 'mob_1')!.hp;
    const psykerHp = psyker.newState.participants.find((entry) => entry.id === 'mob_1')!.hp;
    expect(psykerHp).toBeGreaterThan(neutralHp);

    const monster = act(make(), { type: 'fireFlare', to: { q: 2, r: 3 } }, [0], [], {
      playerBonuses: {
        ...getPerkBonuses([], gameData.perks.perks),
        monsterDamageMult: 2,
      },
    });
    expect(monster.ok).toBe(true);
    if (!monster.ok) return;
    const monsterHp = monster.newState.participants.find((entry) => entry.id === 'mob_1')!.hp;
    expect(monsterHp).toBeLessThan(neutralHp);
  });

  it('stuns a mob for its next turn with the flare flash', () => {
    const state = makeState([
      player({
        equipment: { weaponId: 'flare_pistol', armor: { head: null, torso: null, arms: null, legs: null } },
        weaponCharges: 1,
      }),
      mob('mob_1', 'rust_hulk', { q: 2, r: 3 }),
    ]);
    const fired = act(state, { type: 'fireFlare', to: { q: 2, r: 3 } }, [0]);
    expect(fired.ok).toBe(true);
    if (!fired.ok) return;

    const enemyTurn = runEnemyTurn({
      state: { ...fired.newState, phase: 'enemy_turn' },
      config,
      items,
      mobs,
      rng: () => 0.99,
      lang: 'ru',
    });
    expect(enemyTurn.logEntries.some((entry) => entry.text.includes('пропускает ход'))).toBe(true);
    expect(enemyTurn.newState.participants.find((entry) => entry.id === 'player')!.hp).toBe(65);
  });

  it('rejects the normal shoot path for a flare gun and accepts targetId', () => {
    const state = makeState([
      player({ equipment: { weaponId: 'flare_pistol', armor: { head: null, torso: null, arms: null, legs: null } }, weaponCharges: 1 }),
      mob('mob_1', 'rust_hulk', { q: 2, r: 3 }),
    ]);
    expect(act(state, { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, [0])).toMatchObject({
      ok: false,
      error: 'flare_action_required',
    });
    const result = act(state, { type: 'fireFlare', targetId: 'mob_1' }, [0]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.newState.participants.find((entry) => entry.id === 'player')!.weaponCharges).toBe(0);
  });

  it('keeps fire on the hex and ticks anyone standing in it', () => {
    const state = makeState([player(), mob('mob_1', 'rust_hulk', { q: 3, r: 3 })]);
    const thrown = act(
      state,
      { type: 'throw', itemId: 'molotov', inventoryId: 1, to: { q: 3, r: 3 } },
      [0, 0],
      [{ id: 1, itemId: 'molotov', qty: 1 }],
    );
    expect(thrown.ok).toBe(true);
    if (!thrown.ok) return;
    expect(thrown.newState.areas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'molotov',
          kind: 'burn',
          center: { q: 3, r: 3 },
          radius: 0,
          damagePerRound: 3,
        }),
      ]),
    );
    const enemyTurn = runEnemyTurn({
      state: { ...thrown.newState, phase: 'enemy_turn' },
      config,
      items,
      mobs,
      rng: () => 0.99,
      lang: 'ru',
    });
    const burned = enemyTurn.newState.participants.find((entry) => entry.id === 'mob_1')!;
    expect(burned.hp).toBeLessThan(thrown.newState.participants.find((entry) => entry.id === 'mob_1')!.hp);
    expect(enemyTurn.newState.areas?.[0]?.ttlRounds).toBe(1);
  });

  it('keeps a directly hit target burning after it leaves the fire hex', () => {
    const state = makeState([player(), mob('mob_1', 'rust_hulk', { q: 3, r: 3 })]);
    const thrown = act(
      state,
      { type: 'throw', itemId: 'molotov', inventoryId: 1, to: { q: 3, r: 3 } },
      [0, 0],
      [{ id: 1, itemId: 'molotov', qty: 1 }],
    );
    expect(thrown.ok).toBe(true);
    if (!thrown.ok) return;

    const hit = thrown.newState.participants.find((entry) => entry.id === 'mob_1')!;
    expect(hit.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'molotov',
          kind: 'burn',
          payload: expect.objectContaining({ damagePerRound: 3 }),
        }),
      ]),
    );

    // The fire area stays behind; the burning mob walks out of it and must
    // still take the next tick.
    const moved = structuredClone(thrown.newState);
    moved.phase = 'enemy_turn';
    const runner = moved.participants.find((entry) => entry.id === 'mob_1')!;
    const hpBefore = runner.hp;
    runner.hex = { q: 7, r: 3 };

    const firstTurn = runEnemyTurn({
      state: moved,
      config,
      items,
      mobs,
      rng: () => 0.99,
      lang: 'ru',
    });
    const burned = firstTurn.newState.participants.find((entry) => entry.id === 'mob_1')!;
    expect(burned.hp).toBe(hpBefore - 3);
    expect(firstTurn.logEntries.some((entry) => entry.text.includes('от огня'))).toBe(true);

    const secondTurn = runEnemyTurn({
      state: { ...firstTurn.newState, phase: 'enemy_turn' },
      config,
      items,
      mobs,
      rng: () => 0.99,
      lang: 'ru',
    });
    expect(secondTurn.newState.participants.find((entry) => entry.id === 'mob_1')!.hp)
      .toBe(burned.hp - 3);
    expect(
      secondTurn.newState.participants.find((entry) => entry.id === 'mob_1')!.effects
        .some((effect) => effect.kind === 'burn'),
    ).toBe(false);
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

describe('v1.99.5 demolitionist perk', () => {
  // Deterministic roll: rng 0 → minimum damage, no scatter, no crit.
  const thrown = (state: BattleState, bonuses: Parameters<typeof act>[4]) => {
    const result = act(
      state,
      { type: 'throw', itemId: 'grenade_f1', inventoryId: 1, to: { q: 2, r: 3 } },
      [0, 0],
      [{ id: 1, itemId: 'grenade_f1', qty: 1 }],
      bonuses,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return 0;
    const mob = result.newState.participants.find((entry) => entry.id === 'mob_1')!;
    return mob.hpMax - mob.hp;
  };

  it('multiplies thrown grenade damage', () => {
    const base = thrown(makeState([player(), mob('mob_1', 'rust_hulk', { q: 2, r: 3 })]), {});
    const boosted = thrown(
      makeState([player(), mob('mob_1', 'rust_hulk', { q: 2, r: 3 })]),
      { playerBonuses: getPerkBonuses(['demolitionist_1'], gameData.perks.perks) },
    );
    expect(boosted).toBeGreaterThan(base);
    expect(boosted).toBe(Math.floor(base * 1.15));
  });

  it('stacks both ranks (×1.3225) and leaves non-explosives alone', () => {
    const base = thrown(makeState([player(), mob('mob_1', 'rust_hulk', { q: 2, r: 3 })]), {});
    const both = thrown(
      makeState([player(), mob('mob_1', 'rust_hulk', { q: 2, r: 3 })]),
      {
        playerBonuses: getPerkBonuses(
          ['demolitionist_1', 'demolitionist_2'],
          gameData.perks.perks,
        ),
      },
    );
    expect(both).toBe(Math.floor(base * (1.15 * 1.15)));
    // A plain firearm shot is unaffected by the perk.
    const shotState = makeState([
      player({ equipment: { weaponId: 'tt_pistol', armor: { head: null, torso: null, arms: null, legs: null } } }),
      mob('mob_1', 'rust_hulk', { q: 2, r: 3 }, 900),
    ]);
    const noPerk = act(shotState, { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, [0]);
    const withPerk = act(shotState, { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, [0], [], {
      playerBonuses: getPerkBonuses(['demolitionist_1', 'demolitionist_2'], gameData.perks.perks),
    });
    const dmg = (r: ReturnType<typeof act>) => {
      if (!r.ok) throw new Error('shot failed');
      const s = (r as { newState: BattleState }).newState;
      return 900 - s.participants.find((e) => e.id === 'mob_1')!.hp;
    };
    expect(dmg(withPerk)).toBe(dmg(noPerk));
  });

  it('perk tree exposes the chain with rank prerequisites', () => {
    const perks = new Map(gameData.perks.perks.map((p) => [p.id, p]));
    expect(perks.get('demolitionist_2')?.requirements.previousPerks).toEqual(['demolitionist_1']);
    expect(perks.get('demolitionist_1')?.effects[0]).toMatchObject({
      type: 'explosive_damage_mult',
      value: 1.15,
    });
  });
});
