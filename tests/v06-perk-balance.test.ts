// v0.6: perk integration audit. This test does not try to prove that every
// number is "fun"; it pins the design boundaries we chose so a later content
// batch cannot silently reintroduce removed Reborn systems (inventory weight,
// travel time, radiation, injuries) or make one branch strictly dominant.
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { getPerkBonuses } from '../server/game/entities/perk';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const PERKS = gameData.perks.perks;

// Reborn perks that need systems this game does not have. They are deliberately
// absent: no inventory capacity, travel time, injuries, mine
// collapses or city PvP toggles. Out-of-combat regeneration now exists through
// the Restoration chain, so the old `quick_restoration` port still stays out.
const DEFERRED = [
  'lifting',
  'truck',
  'city_wagon',
  'mine_scout',
  'scout',
  'delivery_man',
  'tunnel_runner',
  'quick_restoration',
  'pirate_hunter',
  'cautious_soul',
  'lucky_hunter',
  'bone_setter',
  'cure_injury',
  'grave_digger',
];

// Every effect type that currently has a consumer in the server. Adding a new
// effect type requires wiring it first and adding it here.
const WIRED_EFFECTS = new Set([
  'max_hp_flat',
  'ap_flat',
  'hit_bonus_flat',
  'damage_mult',
  'crit_chance_flat',
  'dodge_bonus_flat',
  'armor_bonus_flat',
  'initiative_bonus_flat',
  'sell_price_mult',
  'buy_price_mult',
  'xp_bonus_mult',
  'skill_growth_mult',
  'weapon_damage_bonus',
  'weapon_hit_bonus',
  'weapon_range_bonus',
  'golden_chance_bonus',
  'monster_damage_mult',
  'mine_resource_mult',
  'poison_resist_flat',
  'poison_immune',
  'psi_heal_mult',
  'psi_damage_mult',
  'explosive_damage_mult', // v1.99.5 Demolitionist (grenades/molotovs/rockets)
  'firearm_damage_mult',
  'melee_max_damage',
  'encounter_size_mult',
  'resource_qty_mult',
  'regen_mult',
  'radiation_resist',
  // v1.98: build diversification pass.
  'carry_capacity_mult',
  'medicine_heal_mult',
  'food_heal_mult',
  'weapon_ap_discount',
]);

describe('v0.6 perk integration and balance', () => {
  it('does not contain perks that need missing systems', () => {
    const ids = new Set(PERKS.map((perk) => perk.id));
    for (const id of DEFERRED) expect(ids.has(id), id).toBe(false);
  });

  it('wires every effect type used by the data', () => {
    const used = new Set(PERKS.flatMap((perk) => perk.effects.map((effect) => effect.type)));
    for (const type of used) expect(WIRED_EFFECTS.has(type), type).toBe(true);
  });

  it('grants rank perks only through the mission ladder', () => {
    const military = gameData.militaryRanks!.ranks;
    const byId = new Map(PERKS.map((perk) => [perk.id, perk]));
    for (const rank of military) {
      const perk = byId.get(rank.perkId);
      expect(perk, rank.perkId).toBeTruthy();
      expect(perk!.autoGranted).toBe(true);
      expect(perk!.branch).toBe('military');
      expect(perk!.requirements.rank).toBe(rank.rank);
    }
    for (const perk of PERKS.filter((entry) => entry.autoGranted)) {
      expect(perk.branch).toBe('military');
      expect(perk.requirements.rank).toBeGreaterThan(0);
    }
  });

  it('keeps rank and aimed-shot accuracy within the intended budget', () => {
    const rankBonuses = getPerkBonuses(
      PERKS.filter((perk) => perk.branch === 'military').map((perk) => perk.id),
      PERKS,
    );
    // Five ranks are a long campaign; they must be strong but not replace the
    // whole combat branch. 1.05 × 1.08 × 1.12 = 1.270.
    expect(rankBonuses.damageMult).toBeCloseTo(1.05 * 1.08 * 1.12, 10);
    expect(rankBonuses.hitBonusFlat).toBe(8);

    const aimed = getPerkBonuses(
      ['sharp_eye', 'aimed_shot_1', 'aimed_shot_2', 'aimed_shot_3'],
      PERKS,
    );
    // +5 flat legacy perk + three +5 light-accuracy ranks. The hard hit cap is
    // 95%, so an unbounded TZ 10/30/50 translation would be meaningless.
    expect(aimed.weaponHit.light).toBe(15);
    expect(aimed.hitBonusFlat).toBe(5);
  });

  it('keeps the psi path a committed trade-off', () => {
    const full = getPerkBonuses(
      [
        'psi_attunement',
        'psi_focus',
        'psi_barrier',
        'psi_overload',
        'psi_ascension',
      ],
      PERKS,
    );
    // 0.95 × 0.9 × 0.9 × 0.75 × 0.55 ≈ 0.317. Firearms lose roughly 68%.
    expect(full.firearmDamageMult).toBeGreaterThan(0.3);
    expect(full.firearmDamageMult).toBeLessThan(0.34);
    expect(full.psiDamageMult).toBeCloseTo(1.3, 10);
    expect(full.psiHealMult).toBeCloseTo(1.2, 10);
    // focus −1, barrier −1, overload −2, ascension −3.
    expect(full.apFlat).toBe(-7);
  });

  it('does not let one rank chain exceed its listed total', () => {
    expect(getPerkBonuses(['billy_kid_1', 'billy_kid_2', 'billy_kid_3'], PERKS).weaponDamageMax.light)
      .toBe(6);
    expect(getPerkBonuses(['rifleman'], PERKS).weaponDamageMax.medium).toBe(5);
    expect(getPerkBonuses(['steel_skin_1', 'steel_skin_2', 'steel_skin_3'], PERKS).armorBonusFlat)
      .toBe(7);
  });
});
