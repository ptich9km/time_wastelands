// v0.38: weapon vs armor audit. The 8-tier rework left two unit mismatches:
// the flat armor skill used absolute points (level-10 cap = +50 on a tier-1
// vest) and the armor formula received the equipment TIER instead of the
// character gate the TZ curve was calibrated for. The high-level variant sets
// (`tz_l*`, generated from the tier-8 templates) are used as large-armor
// fixtures here, not as a claim that they are normal obtainable gear.

import { beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { applyAction } from '../server/game/battle/engine';
import { armorAbsorb, initialZoneHp } from '../server/game/battle/formulas';
import type { BattleState, Participant } from '../server/game/battle/state';
import { skillArmorBonus } from '../server/game/entities/skills';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import type { ArmorConfig } from '../server/schemas/battle_config';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;
const armorConfig: ArmorConfig = config.armor;

beforeAll(() => {
  setI18n(loadI18n(DATA_DIR));
});

function player(over: Partial<Participant> = {}): Participant {
  return {
    id: 'player',
    kind: 'player',
    refId: '1',
    side: 'player',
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
      weaponId: 'tz_l9_laser_rifle_xj45',
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    weaponCharges: 30,
    effects: [],
    characterName: 'Test',
    ...over,
  };
}

function state(a: Participant, b: Participant): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase: 'player_turn',
    map: { width: 10, height: 10, obstacles: [] },
    participants: [a, b],
    turnOrder: [a.id, b.id],
    currentActorId: a.id,
    log: [],
    context: { locationId: 'zarya', isAmbush: false, cover: false, timeOfDay: 'day' },
    healLimit: { current: 50, max: 97, regenPerRound: 13 },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('v0.38 armor skill scaling', () => {
  it('scales the flat armor bonus with the character level, not raw points', () => {
    const armor = config.skills.armor;
    // A full cap at level 1 is 10 points, at level 10 it is 100.
    expect(skillArmorBonus(10, 1, armor)).toBe(2);
    expect(skillArmorBonus(100, 10, armor)).toBe(15);
    // Values stored above the level cap clamp to the cap.
    expect(skillArmorBonus(999, 1, armor)).toBe(2);
    expect(skillArmorBonus(999, 10, armor)).toBe(15);
  });

  it('keeps a level-1 weapon useful against a full level-1 heavy set', () => {
    // Heavy scrapper torso 19 + heavy 4-piece set +2. Even the old +50 skill
    // cannot be passed from the service any more; at level 1 the skill is +2.
    const absorb = armorAbsorb({
      armorValue: 19 + 2,
      weaponLevel: 1,
      angle: 'front',
      config: armorConfig,
      armorSkillBonus: skillArmorBonus(10, 1, config.skills.armor),
    });
    expect(absorb).toBeLessThan(20);
  });
});

describe('v0.38 armor uses the character gate, not the tier', () => {
  it('does not cap high-level tier-6 armor at 65% against its own tier', () => {
    const atTier = armorAbsorb({
      armorValue: 225,
      weaponLevel: 6,
      angle: 'front',
      config: armorConfig,
    });
    const atGate = armorAbsorb({
      armorValue: 225,
      weaponLevel: 16,
      angle: 'front',
      config: armorConfig,
    });
    expect(atTier).toBe(65);
    expect(atGate).toBeLessThan(50);
    expect(atGate).toBeGreaterThan(40);
  });

  it('deals more than the old tier-based damage against high-level armor', () => {
    const attacker = player();
    const defender = player({
      id: 'player_2',
      refId: '2',
      side: 'enemy',
      hex: { q: 3, r: 3 },
      equipment: {
        weaponId: 'nagant_1895',
        armor: { head: null, torso: 'tz_l9_warden_torso', arms: null, legs: null },
      },
    });
    let index = 0;
    const sequence = [0.5, 0.99]; // mid damage roll, no penetration
    const result = applyAction({
      state: state(attacker, defender),
      action: { type: 'shoot', targetId: 'player_2', zone: 'torso' },
      config,
      items,
      mobs,
      rng: () => (index < sequence.length ? sequence[index++] : 0.99),
      lang: 'ru',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const hit = result.newState.participants.find((entry) => entry.id === 'player_2')!;
    const dealt = hit.hpMax - hit.hp;
    // 33 base damage with the gate-16 absorb (~47%) is ~17; the old tier-6
    // absorb (65%) produced ~11-12.
    expect(dealt).toBeGreaterThan(14);
  });
});

describe('v0.38 variant armor normalization', () => {
  it('keeps every generated armour variant within 0-8% of its base tier set', () => {
    const sets = gameData.armorSets!.sets;
    const byId = new Map(items.map((item) => [item.id, item]));
    const torso = (set: { items: string[] }) =>
      Math.max(...set.items.map((id) => {
        const item = byId.get(id);
        if (!item || item.type !== 'armor') throw new Error(id);
        return item.armor.torso;
      }));
    const variants = sets.filter((set) => set.id.startsWith('tz_l'));
    expect(variants.length).toBe(39);
    for (const variant of variants) {
      const base = sets.find(
        (set) =>
          set.level === variant.level &&
          set.weightClass === variant.weightClass &&
          !set.id.startsWith('tz_l'),
      );
      expect(base, variant.id).toBeTruthy();
      const baseTorso = torso(base!);
      const variantTorso = torso(variant);
      expect(variantTorso, variant.id).toBeGreaterThanOrEqual(baseTorso);
      expect(variantTorso, variant.id).toBeLessThanOrEqual(Math.round(baseTorso * 1.08));
    }
  });
});

describe('v0.38 variant sources and prices', () => {
  it('gives every generated variant a recipe, a scroll and a tier price', () => {
    const byId = new Map(items.map((item) => [item.id, item]));
    const recipeByOutput = new Map(
      gameData.recipes.recipes.map((recipe) => [recipe.output.itemId, recipe]),
    );
    const sets = gameData.armorSets!.sets;
    const variants = items.filter((item) => item.id.startsWith('tz_l'));
    expect(variants).toHaveLength(234);
    for (const item of variants) {
      expect(recipeByOutput.has(item.id), `${item.id} recipe`).toBe(true);
      const scroll = byId.get(`recipe_${item.id}`);
      expect(scroll?.type, `${item.id} scroll`).toBe('recipe');
      expect(scroll?.requirements.level, `${item.id} scroll gate`).toBe(
        item.requirements.level,
      );
      expect(gameData.i18n.ru[`recipe.craft_${item.id}.name`], item.id).toBeTruthy();
      expect(gameData.i18n.en[`item.recipe_${item.id}.name`], item.id).toBeTruthy();
      expect(item.price, `${item.id} price`).toBeGreaterThan(0);
    }
    for (const variant of sets.filter((set) => set.id.startsWith('tz_l'))) {
      const base = sets.find(
        (set) =>
          set.level === variant.level &&
          set.weightClass === variant.weightClass &&
          !set.id.startsWith('tz_l'),
      );
      expect(base, variant.id).toBeTruthy();
      variant.items.forEach((id, index) => {
        const variantItem = byId.get(id)!;
        const baseItem = byId.get(base!.items[index])!;
        expect(variantItem.price, id).toBeGreaterThanOrEqual(baseItem.price);
        expect(variantItem.price, id).toBeLessThanOrEqual(Math.round(baseItem.price * 1.09));
      });
    }
  });
});

describe('v0.38 generated pistol gates', () => {
  it('keeps the two late-game generated pistols out of level 5-6', () => {
    const byId = new Map(items.map((item) => [item.id, item]));
    expect(byId.get('tz_l15_praetorian_lw_7')?.requirements.level).toBe(19);
    expect(byId.get('tz_l20_wasp')?.requirements.level).toBe(22);
  });
});
