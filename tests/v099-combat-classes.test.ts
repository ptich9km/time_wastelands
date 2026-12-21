// v0.99: make weapon classes mechanically distinct.
//
// Physical / energy / radiation defenses, plasma split damage, shotgun
// pellets + cone + range profile + limb break, Gauss charge, laser vs plasma
// heat/anti-armor, and machine-gun suppression/recoil.

import { beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { applyAction, runEnemyTurn } from '../server/game/battle/engine';
import type { Action } from '../server/game/battle/actions';
import type { BattleState, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import {
  attackDamageComponents,
  energyFamilyOf,
  weaponDamageComponents,
} from '../server/game/battle/damage-types';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT, 'data');
const gameData = loadGameData(DATA_DIR);
const config = gameData.battleConfig;
const items = gameData.items.items;
const byId = new Map(items.map((item) => [item.id, item]));
const mobs = gameData.mobs.mobs;

beforeAll(() => {
  setI18n(loadI18n(DATA_DIR));
});

function player(over: Partial<Participant> = {}): Participant {
  return {
    id: 'player',
    kind: 'player',
    refId: '1',
    stats: { str: 3, agi: 3, int: 3, end: 3, per: 10, intel: 0 },
    hp: 500,
    hpMax: 500,
    zoneHp: initialZoneHp(500),
    ap: 999,
    apMax: 999,
    hex: { q: 1, r: 3 },
    position: 'stand',
    facing: 0,
    equipment: {
      weaponId: null,
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    effects: [],
    characterName: 'Test',
    ...over,
  };
}

function target(over: Partial<Participant> = {}): Participant {
  const maxHp = over.hp ?? 10000;
  return {
    id: 'mob_1',
    kind: 'mob',
    refId: 'rust_hulk',
    stats: { str: 3, agi: 1, int: 1, end: 3, per: 3, intel: 1 },
    hp: maxHp,
    hpMax: maxHp,
    zoneHp: initialZoneHp(maxHp),
    ap: 4,
    apMax: 12,
    hex: { q: 2, r: 3 },
    position: 'stand',
    facing: 3,
    equipment: {
      weaponId: null,
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    effects: [],
    mobLevel: 4,
    mobNameKey: 'mob.rust_hulk.name',
    ...over,
  };
}

function makeState(participants: Participant[]): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase: 'player_turn',
    map: { width: 12, height: 8, obstacles: [] },
    participants,
    turnOrder: participants.map((entry) => entry.id),
    currentActorId: 'player',
    log: [],
    context: { locationId: 'zarya', isAmbush: false, cover: false, timeOfDay: 'day' },
    healLimit: { current: 500, max: 500, regenPerRound: 100 },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function shoot(
  state: BattleState,
  action: Action,
  rngValue: number | (() => number) = 0.5,
  itemList = items,
) {
  return applyAction({
    state,
    action,
    config,
    items: itemList,
    mobs,
    inventory: [],
    rng: typeof rngValue === 'number' ? () => rngValue : rngValue,
    lang: 'ru',
  });
}

function shootDamage(
  shooterWeapon: string,
  targetOver: Partial<Participant> = {},
  overrides: { state?: BattleState; items?: typeof items; rng?: number | (() => number); playerOver?: Partial<Participant> } = {},
) {
  const playerParticipant = player({
    equipment: {
      weaponId: shooterWeapon,
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    weaponCharges: 50,
    ...(overrides.playerOver ?? {}),
  });
  const initial = overrides.state ?? makeState([playerParticipant, target(targetOver)]);
  const result = shoot(initial, { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, overrides.rng ?? 0.5, overrides.items ?? items);
  expect(result.ok, result.ok ? '' : String(result.error)).toBe(true);
  if (!result.ok) throw new Error(`shoot failed: ${result.error}`);
  const hurt = result.newState.participants.find((entry) => entry.id === 'mob_1')!;
  const before = (initial.participants ?? []).find((entry) => entry.id === 'mob_1')!;
  return { result, damage: before.hp - hurt.hp, hurt };
}

describe('v0.99 data setup', () => {
  it('ships pellets, rail ammo, energy family tags and DR/ER/RR armor', () => {
    const shotguns = items.filter((item) => item.type === 'weapon' && item.tags.includes('shotgun'));
    expect(shotguns).toHaveLength(14);
    for (const gun of shotguns) expect(gun.type === 'weapon' ? gun.pellets : undefined).toBe(8);

    const gauss = items.filter((item) => item.type === 'weapon' && item.tags.includes('gauss'));
    expect(gauss).toHaveLength(5);
    for (const gun of gauss) expect(gun.type === 'weapon' ? gun.ammoType : undefined).toBe('rail');
    const gaussDamage: Record<string, { min: number; max: number }> = {
      gauss_scout: { min: 28, max: 40 },
      gauss_rifle: { min: 34, max: 48 },
      gauss_marksman: { min: 40, max: 56 },
      gauss_magnum: { min: 46, max: 64 },
      gauss_annihilator: { min: 52, max: 74 },
    };
    for (const [id, damage] of Object.entries(gaussDamage)) {
      const gun = byId.get(id);
      expect(gun?.type === 'weapon' ? gun.damage : undefined, id).toEqual(damage);
    }
    expect(byId.get('ammo_rail')).toMatchObject({ type: 'ammo', ammoType: 'rail', charges: 5 });
    // v1.51: ammo is supplied by the enlistment office store, not by resource shops.
    expect(
      (gameData.missionStore?.offers ?? []).some((offer) => offer.itemId === 'ammo_rail'),
    ).toBe(true);
    for (const shop of gameData.shops.shops) {
      expect(shop.stock.some((entry) => entry.itemId === 'ammo_rail'), shop.id).toBe(false);
    }

    expect(energyFamilyOf(byId.get('energy_rifle')!)).toBe('laser');
    expect(energyFamilyOf(byId.get('plasma_carbine')!)).toBe('plasma');
    expect(weaponDamageComponents(byId.get('plasma_carbine')!)).toEqual([
      { type: 'physical', share: 0.5 },
      { type: 'energy', share: 0.5 },
    ]);
    expect(weaponDamageComponents(byId.get('energy_rifle')!)).toEqual([{ type: 'energy', share: 1 }]);
    expect(weaponDamageComponents(byId.get('gauss_scout')!)).toEqual([{ type: 'physical', share: 1 }]);

    const armor = items.filter((item) => item.type === 'armor');
    expect(armor).toHaveLength(401);
    for (const piece of armor) {
      expect((piece as { energyArmor?: unknown }).energyArmor, piece.id).toBeTruthy();
      expect((piece as { radiationProtection?: number }).radiationProtection, piece.id).toBeGreaterThan(0);
    }
  });

  it('normalises weapon AP/reload fields to battle.json category costs', () => {
    const shootKey: Record<string, string> = {
      light: 'shootLight', medium: 'shootMedium', heavy: 'shootHeavy',
      sniper: 'shootSniper', melee: 'shootMelee', flare: 'shootFlare', energy: 'shootEnergy',
    };
    const reloadKey: Record<string, string> = {
      light: 'reloadLight', medium: 'reloadMedium', heavy: 'reloadHeavy',
      sniper: 'reloadSniper', melee: 'reloadLight', flare: 'reloadFlare', energy: 'reloadEnergy',
    };
    for (const item of items.filter((entry) => entry.type === 'weapon')) {
      const costs = config.apCosts as unknown as Record<string, number>;
      const category = item.weaponCategory;
      expect(item.apCost, item.id).toBe(costs[shootKey[category]]);
      expect(item.reloadAp, item.id).toBe(costs[reloadKey[category]]);
    }
  });
});

describe('v0.99 damage types and armor', () => {
  it('checks energy weapons against ER and physical weapons against DR', () => {
    const targetA = target({
      equipment: {
        weaponId: null,
        armor: { head: null, torso: null, arms: null, legs: null },
        armorValue: { head: 0, torso: 100, arms: 0, legs: 0 },
        energyArmorValue: { head: 0, torso: 0, arms: 0, legs: 0 },
      },
    });
    const targetB = target({
      equipment: {
        weaponId: null,
        armor: { head: null, torso: null, arms: null, legs: null },
        armorValue: { head: 0, torso: 0, arms: 0, legs: 0 },
        energyArmorValue: { head: 0, torso: 100, arms: 0, legs: 0 },
      },
    });
    const energyA = shootDamage('energy_pistol', {}, { state: makeState([player({ equipment: { weaponId: 'energy_pistol', armor: { head: null, torso: null, arms: null, legs: null } }, weaponCharges: 10 }), targetA]) }).damage;
    const energyB = shootDamage('energy_pistol', {}, { state: makeState([player({ equipment: { weaponId: 'energy_pistol', armor: { head: null, torso: null, arms: null, legs: null } }, weaponCharges: 10 }), targetB]) }).damage;
    expect(energyA).toBeGreaterThan(energyB);

    const physA = shootDamage('sks', {}, { state: makeState([player({ equipment: { weaponId: 'sks', armor: { head: null, torso: null, arms: null, legs: null } }, weaponCharges: 10 }), targetA]) }).damage;
    const physB = shootDamage('sks', {}, { state: makeState([player({ equipment: { weaponId: 'sks', armor: { head: null, torso: null, arms: null, legs: null } }, weaponCharges: 10 }), targetB]) }).damage;
    expect(physB).toBeGreaterThan(physA);
  });

  it('splits plasma into physical and energy and hits both defenses', () => {
    const noArmor = shootDamage('plasma_carbine').damage;
    const highDR = shootDamage('plasma_carbine', {
      equipment: {
        weaponId: null,
        armor: { head: null, torso: null, arms: null, legs: null },
        armorValue: { head: 0, torso: 100, arms: 0, legs: 0 },
        energyArmorValue: { head: 0, torso: 0, arms: 0, legs: 0 },
      },
    }).damage;
    const highER = shootDamage('plasma_carbine', {
      equipment: {
        weaponId: null,
        armor: { head: null, torso: null, arms: null, legs: null },
        armorValue: { head: 0, torso: 0, arms: 0, legs: 0 },
        energyArmorValue: { head: 0, torso: 100, arms: 0, legs: 0 },
      },
    }).damage;
    expect(noArmor).toBeGreaterThan(highDR);
    expect(noArmor).toBeGreaterThan(highER);
    expect(highDR).toBeGreaterThan(0);
    expect(highER).toBeGreaterThan(0);
  });

  it('uses radiation resistance for spore-humanoid attacks', () => {
    expect(attackDamageComponents('radiation')).toEqual([{ type: 'radiation', share: 1 }]);
    const spore = mobs.find((mob) => mob.id === 'spore_shooter')!;
    expect(spore.attack.damageType).toBe('radiation');
    const run = (radiationResist: number) => {
      const p = player({
        hp: 500,
        hpMax: 500,
        zoneHp: initialZoneHp(500),
        radiationResist,
        hex: { q: 1, r: 3 },
      });
      const m = target({
        id: 'mob_1',
        refId: 'spore_shooter',
        hex: { q: 2, r: 3 },
        facing: 3,
        hp: 200,
      });
      const state = makeState([p, m]);
      state.phase = 'enemy_turn';
      const result = runEnemyTurn({ state, config, items, mobs, rng: () => 0.1, lang: 'ru' });
      const after = result.newState.participants.find((entry) => entry.id === 'player')!;
      return 500 - after.hp;
    };
    expect(run(0)).toBeGreaterThan(0);
    expect(run(80)).toBeLessThan(run(0));
    expect(run(100)).toBeLessThanOrEqual(run(80));
    // v1.58: 100% radiation resistance fully absorbs the hit (0 damage allowed).
    expect(run(100)).toBeGreaterThanOrEqual(0);
  });
});

describe('v0.99 shotguns', () => {
  it('fires pellets with close bonus, long-range penalty and cone spill', () => {
    const close = shootDamage('combat_shotgun', {}, { rng: 0.5 });
    expect(close.damage).toBeGreaterThan(0);
    const closeLog = close.result.logEntries.find((entry) => entry.meta?.shotgun);
    expect(closeLog?.meta).toMatchObject({ shotgun: true, pellets: 8 });
    expect(Number((closeLog?.meta ?? {}).pelletHits)).toBeGreaterThan(1);

    // Distance 3 is inside base range 3 but beyond the close-range window.
    const far = shootDamage('combat_shotgun', { hex: { q: 4, r: 3 } }, { rng: 0.5 });
    expect(far.damage).toBeLessThan(close.damage);

    const primary = target({ id: 'mob_1', hex: { q: 2, r: 3 } });
    const adjacent = target({ id: 'mob_2', hex: { q: 3, r: 3 } });
    const coneState = makeState([
      player({
        equipment: {
          weaponId: 'combat_shotgun',
          armor: { head: null, torso: null, arms: null, legs: null },
        },
        weaponCharges: 50,
      }),
      primary,
      adjacent,
    ]);
    const cone = shoot(coneState, { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, 0.5);
    expect(cone.ok).toBe(true);
    if (!cone.ok) return;
    const splash = cone.newState.participants.find((entry) => entry.id === 'mob_2')!;
    expect(splash.hp).toBeLessThan(adjacent.hp);
    expect(cone.logEntries.some((entry) => entry.meta?.shotgunSplash)).toBe(true);
  });

  it('applies the close-range bonus out to two hexes', () => {
    expect(config.shotgun.closeRangeHexes).toBe(2);
    const twoHex = shootDamage('combat_shotgun', { hex: { q: 3, r: 3 } }, { rng: 0.01 });
    const far = shootDamage('combat_shotgun', { hex: { q: 4, r: 3 } }, { rng: 0.01 });
    expect(twoHex.damage).toBeGreaterThan(far.damage);
  });

  it('gives shotgun pellets a strong limb-break chance', () => {
    const state = makeState([
      player({
        equipment: {
          weaponId: 'combat_shotgun',
          armor: { head: null, torso: null, arms: null, legs: null },
        },
        weaponCharges: 50,
      }),
      target({ hp: 1000, zoneHp: initialZoneHp(1000) }),
    ]);
    const result = shoot(state, { type: 'shoot', targetId: 'mob_1', zone: 'arms' }, 0.01);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const hurt = result.newState.participants.find((entry) => entry.id === 'mob_1')!;
    expect(hurt.effects.some((effect) => effect.id === 'arm_broken')).toBe(true);
  });
});

describe('v0.99 Gauss, energy and machine guns', () => {
  it('halves uncharged Gauss damage and uses rail ammo', () => {
    const gauss = byId.get('gauss_scout');
    expect(gauss?.type === 'weapon' ? gauss.ammoType : undefined).toBe('rail');
    const uncharged = shootDamage('gauss_scout', {}, { rng: 0.5 });
    const p = player({
      equipment: {
        weaponId: 'gauss_scout',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 5,
      effects: [{ id: 'aim', kind: 'buff', ttlRounds: 1, payload: { hitBonus: 15 } }],
    });
    const chargedResult = shoot(makeState([p, target()]), { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, 0.5);
    expect(chargedResult.ok).toBe(true);
    if (!chargedResult.ok) return;
    const chargedHurt = chargedResult.newState.participants.find((entry) => entry.id === 'mob_1')!;
    const charged = 10000 - chargedHurt.hp;
    expect(charged).toBeGreaterThan(uncharged.damage * 1.6);
  });

  it('makes laser and plasma heat families different and lets laser pierce ER', () => {
    const laser = config.energyFamilies.laser;
    const plasma = config.energyFamilies.plasma;
    expect(laser.overheatShots).not.toBe(plasma.overheatShots);
    expect(laser.overheatPenalty).not.toBe(plasma.overheatPenalty);
    expect(laser.armorPierce).toBeGreaterThan(0);

    const base = byId.get('energy_pistol') as unknown as Record<string, unknown>;
    const plain = { ...base, id: 'energy_pistol_plain', tags: ['energy', 'firearm'] } as unknown as (typeof items)[number];
    const itemsWithPlain = [...items, plain];
    const arm = {
      weaponId: null,
      armor: { head: null, torso: null, arms: null, legs: null },
      armorValue: { head: 0, torso: 0, arms: 0, legs: 0 },
      energyArmorValue: { head: 0, torso: 100, arms: 0, legs: 0 },
    };
    const laserHit = shootDamage('energy_pistol', { equipment: arm }, { rng: 0.5 });
    const plainHit = shootDamage('energy_pistol_plain', { equipment: arm }, { rng: 0.5, items: itemsWithPlain });
    expect(laserHit.damage).toBeGreaterThan(plainHit.damage);

    const plasmaHeat = shootDamage('plasma_pistol', {}, {
      playerOver: { effects: [] },
    });
    expect(plasmaHeat.damage).toBeGreaterThan(0);
  });

  it('suppresses with machine guns but not with rocket launchers', () => {
    const mgPlayer = player({
      equipment: {
        weaponId: 'pkm',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 100,
    });
    const mg = shoot(makeState([mgPlayer, target()]), { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, 0.5);
    expect(mg.ok).toBe(true);
    if (!mg.ok) return;
    const suppressed = mg.newState.participants.find((entry) => entry.id === 'mob_1')!;
    expect(suppressed.effects.some((effect) => effect.id === 'suppressed')).toBe(true);
    expect(config.machineGun.suppressionHitPenalty).toBeGreaterThan(0);

    const rocketPlayer = player({
      equipment: {
        weaponId: 'rpg18',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 1,
    });
    const rocket = shoot(makeState([rocketPlayer, target()]), { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, 0.5);
    expect(rocket.ok).toBe(true);
    if (!rocket.ok) return;
    const hit = rocket.newState.participants.find((entry) => entry.id === 'mob_1')!;
    expect(hit.effects.some((effect) => effect.id === 'suppressed')).toBe(false);
    expect(rocket.logEntries.some((entry) => {
      const blast = (entry.meta ?? {}).blast as { kind?: string } | undefined;
      return blast?.kind === 'rocket';
    })).toBe(true);
  });

  it('treats legacy heavy machine guns as MGs and the improvised hand cannon as a single-shot gun', () => {
    for (const id of ['pkm', 'machine_gun', 'minigun']) {
      const weapon = byId.get(id)!;
      expect(weapon.type === 'weapon' ? weapon.tags : []).toContain('machine_gun');
    }
    expect(byId.get('scrap_hand_cannon')!.tags).not.toContain('machine_gun');
    const cannon = player({
      equipment: {
        weaponId: 'scrap_hand_cannon',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 1,
    });
    const res = shoot(makeState([cannon, target()]), { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, 0.5);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.newState.participants.find((entry) => entry.id === 'mob_1')!.effects.some((effect) => effect.id === 'suppressed')).toBe(false);

    const legacy = player({
      equipment: {
        weaponId: 'machine_gun',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 50,
    });
    const burst = shoot(makeState([legacy, target()]), { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, 0.5);
    expect(burst.ok).toBe(true);
    if (!burst.ok) return;
    expect(burst.newState.participants.find((entry) => entry.id === 'mob_1')!.effects.some((effect) => effect.id === 'suppressed')).toBe(true);
  });

  it('logs uncharged Gauss shots and keeps aim consumption on charged shots', () => {
    const uncharged = shootDamage('gauss_scout', {}, { rng: 0.5 });
    expect(uncharged.result.logEntries.some((entry) => entry.meta?.gaussUncharged === true)).toBe(true);
    const p = player({
      equipment: {
        weaponId: 'gauss_scout',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 5,
      effects: [{ id: 'aim', kind: 'buff', ttlRounds: 1, payload: { hitBonus: 15 } }],
    });
    const res = shoot(makeState([p, target()]), { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, 0.5);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.logEntries.some((entry) => entry.meta?.gaussUncharged === true)).toBe(false);
    expect(res.newState.participants.find((entry) => entry.id === 'player')!.effects.some((effect) => effect.id === 'aim')).toBe(false);
  });

  it('does not let same-ammo reselect refresh energy heat and clears overheat on switch', () => {
    const laser = player({
      equipment: {
        weaponId: 'energy_pistol',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 4,
      energyShots: 4,
      ammoChoiceId: 'ammo_energy',
      ammoPoolsByItem: { ammo_energy: 10 },
      ammoChoices: [
        {
          itemId: 'ammo_energy',
          nameKey: 'item.ammo_energy.name',
          ammoType: 'energy',
          rounds: 10,
          damageBonus: 2,
          penBonus: 10,
        },
      ],
      effects: [
        {
          id: 'energy_overheat',
          kind: 'debuff',
          ttlRounds: 2,
          payload: { hitPenalty: 8 },
        },
      ],
    });
    const initial = makeState([laser, target({ hp: 10000 })]);
    const reselect = shoot(initial, { type: 'selectAmmo', itemId: 'ammo_energy' }, 0.5);
    expect(reselect.ok).toBe(true);
    if (!reselect.ok) return;
    const afterReselect = reselect.newState.participants.find(
      (entry) => entry.id === 'player',
    )!;
    expect(afterReselect.energyShots).toBe(4);
    expect(afterReselect.weaponCharges).toBe(4);
    expect(
      afterReselect.effects.some((effect) => effect.id === 'energy_overheat'),
    ).toBe(true);

    const rifleRow = {
      id: 99,
      itemId: 'ak47',
      qty: 1,
      equippedSlot: null,
      durability: 100,
      durabilityMax: 100,
      upgradeAccuracy: 0,
      upgradeMagazine: 0,
      upgradeRange: 0,
      upgradeDamage: 0,
      rounds: 0,
      quality: 'common',
    };
    const switched = applyAction({
      state: reselect.newState,
      action: { type: 'switchWeapon', itemId: 'ak47', inventoryId: 99 },
      config,
      items,
      mobs,
      inventory: [rifleRow as never],
      rng: () => 0.5,
      lang: 'ru',
    });
    expect(switched.ok).toBe(true);
    if (!switched.ok) return;
    const afterSwitch = switched.newState.participants.find(
      (entry) => entry.id === 'player',
    )!;
    expect(afterSwitch.energyShots).toBe(0);
    expect(
      afterSwitch.effects.some((effect) => effect.id === 'energy_overheat'),
    ).toBe(false);
    expect(afterSwitch.equipment.weaponId).toBe('ak47');
  });

  it('keeps energy overheat for the next turn and returns fallback magazine rounds on forced reload', () => {
    const laser = player({
      equipment: {
        weaponId: 'energy_pistol',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 6,
      energyShots: 0,
    });
    let state = makeState([laser, target({ hp: 10000 })]);
    for (let i = 0; i < 4; i += 1) {
      const shot = shoot(state, { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, 0.5);
      expect(shot.ok).toBe(true);
      if (!shot.ok) return;
      state = shot.newState;
      if (i < 3) {
        // restore player AP for the follow-up shots in this test fixture
        state.participants.find((entry) => entry.id === 'player')!.ap = 999;
      }
    }
    const beforeEnemy = state.participants.find((entry) => entry.id === 'player')!;
    expect(beforeEnemy.effects.some((effect) => effect.id === 'energy_overheat')).toBe(true);
    expect(beforeEnemy.effects.find((effect) => effect.id === 'energy_overheat')!.ttlRounds).toBe(2);
    const enemyTurn = runEnemyTurn({
      state,
      config,
      items,
      mobs,
      rng: () => 0.5,
      lang: 'ru',
    });
    const afterEnemy = enemyTurn.newState.participants.find((entry) => entry.id === 'player')!;
    expect(afterEnemy.effects.some((effect) => effect.id === 'energy_overheat')).toBe(true);

    const forcedPlayer = player({
      equipment: {
        weaponId: 'energy_pistol',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 5,
      energyShots: 5,
      ammoReserve: 0,
    });
    const forced = shoot(makeState([forcedPlayer, target({ hp: 10000 })]), { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, 0.5);
    expect(forced.ok).toBe(true);
    if (!forced.ok) return;
    const afterForced = forced.newState.participants.find((entry) => entry.id === 'player')!;
    expect(afterForced.weaponCharges).toBe(0);
    expect(afterForced.ammoReserve).toBe(4);
  });
});

describe('v0.99 shotgun and typed-damage regressions', () => {
  it('keeps forced crit when a shotgun misses and never spills on a full miss', () => {
    const primary = target({ id: 'mob_1', hex: { q: 2, r: 3 } });
    const adjacent = target({ id: 'mob_2', hex: { q: 3, r: 3 } });
    const p = player({
      equipment: {
        weaponId: 'combat_shotgun',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 5,
      effects: [{ id: 'critReady', kind: 'buff', ttlRounds: 1, payload: { critReady: 1 } }],
    });
    const res = shoot(makeState([p, primary, adjacent]), { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, 0.999);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const afterPlayer = res.newState.participants.find((entry) => entry.id === 'player')!;
    expect(afterPlayer.effects.some((effect) => effect.id === 'critReady')).toBe(true);
    expect(res.newState.participants.find((entry) => entry.id === 'mob_2')!.hp).toBe(adjacent.hp);
    expect(res.logEntries.some((entry) => entry.meta?.shotgunSplash)).toBe(false);
  });

  it('applies target damage reduction to cone spill and does not inflate low plasma damage per component', () => {
    const primary = target({ id: 'mob_1', hex: { q: 2, r: 3 } });
    const plain = target({ id: 'mob_2', hex: { q: 3, r: 3 } });
    const shielded = target({
      id: 'mob_3',
      hex: { q: 2, r: 4 },
      effects: [{ id: 'shield', kind: 'buff', ttlRounds: 1, payload: { damageReduction: 90 } }],
    });
    const p = player({
      equipment: {
        weaponId: 'combat_shotgun',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      weaponCharges: 5,
    });
    const res = shoot(makeState([p, primary, plain, shielded]), { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, 0.01);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const plainHurt = res.newState.participants.find((entry) => entry.id === 'mob_2')!;
    const shieldHurt = res.newState.participants.find((entry) => entry.id === 'mob_3')!;
    expect(plain.hp - plainHurt.hp).toBeGreaterThan(shielded.hp - shieldHurt.hp);

    const base = byId.get('plasma_pistol')!;
    const lowPlasma = {
      ...base,
      id: 'test_low_plasma',
      damage: { min: 1, max: 1 },
    } as (typeof items)[number];
    const lowHit = shootDamage('test_low_plasma', {}, { rng: 0.5, items: [...items, lowPlasma] });
    expect(lowHit.damage).toBe(1);
  });
});
