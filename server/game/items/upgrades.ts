// v1.70: weapon upgrade rules live in one pure module so the API, the
// effective-weapon math and the UI always agree on which attachments a
// weapon family accepts.
//
// Every weapon has at most three upgrade slots, each upgradable to level 3:
//   melee    -> damage only (sharpening / spikes)
//   firearms -> extra magazine, scope (range), muzzle device (accuracy)
//   lasers   -> extra battery, scope, lens (choose damage OR range once)
//   plasma   -> extra battery, scope, accelerator (range) OR accumulator (damage)
//   launchers-> scope only
//
// `special` is the choice slot of energy weapons. Its chosen variant is
// stored in the existing damage/accuracy columns so old saves and the bank /
// trade serialization keep working without a new table shape:
//   laser/plasma lens/accumulator damage -> upgrade_damage
//   laser/plasma lens/accelerator range -> upgrade_accuracy

import type { WeaponItem } from '../../schemas/items';

export type UpgradeFamily = 'melee' | 'launcher' | 'laser' | 'plasma' | 'firearm';
export type UpgradeStat = 'accuracy' | 'magazine' | 'range' | 'damage' | 'special';
export type UpgradeVariant = 'damage' | 'range';
export type UpgradeColumn = 'accuracy' | 'magazine' | 'range' | 'damage';

export interface UpgradeSpec {
  stat: UpgradeStat;
  variant?: UpgradeVariant;
  column: UpgradeColumn;
  titleKey: string;
  partKey: string;
  part: string;
  unit: 'percent' | 'flat';
  order: number;
}

export function weaponUpgradeFamily(
  weapon: Pick<WeaponItem, 'weaponCategory' | 'tags'>,
): UpgradeFamily {
  if (weapon.weaponCategory === 'melee') return 'melee';
  const tags = weapon.tags ?? [];
  if (tags.includes('launcher') || tags.includes('rocket')) return 'launcher';
  if (tags.includes('laser')) return 'laser';
  if (tags.includes('plasma')) return 'plasma';
  // Any other energy weapon follows the laser/plasma battery + scope + boost
  // pattern so new families cannot accidentally receive muzzle/magazine slots.
  if (weapon.weaponCategory === 'energy') return 'laser';
  return 'firearm';
}

/** Slots offered by a weapon family, in display order. */
export function upgradeSpecsFor(weapon: Pick<WeaponItem, 'weaponCategory' | 'tags'>): UpgradeSpec[] {
  const family = weaponUpgradeFamily(weapon);
  if (family === 'melee') {
    return [
      {
        stat: 'damage',
        column: 'damage',
        titleKey: 'ui.inventory.upgrade.damage',
        partKey: 'ui.craft.upgrade.slot.damage',
        part: 'melee',
        unit: 'percent',
        order: 0,
      },
    ];
  }
  if (family === 'launcher') {
    return [
      {
        stat: 'range',
        column: 'range',
        titleKey: 'ui.inventory.upgrade.range',
        partKey: 'ui.craft.upgrade.slot.range',
        part: 'scope',
        unit: 'flat',
        order: 0,
      },
    ];
  }
  const battery: UpgradeSpec = {
    stat: 'magazine',
    column: 'magazine',
    titleKey: 'ui.inventory.upgrade.battery',
    partKey: 'ui.craft.upgrade.slot.battery',
    part: 'battery',
    unit: 'flat',
    order: 0,
  };
  const scope: UpgradeSpec = {
    stat: 'range',
    column: 'range',
    titleKey: 'ui.inventory.upgrade.range',
    partKey: 'ui.craft.upgrade.slot.range',
    part: 'scope',
    unit: 'flat',
    order: 1,
  };
  if (family === 'laser') {
    return [
      battery,
      scope,
      {
        stat: 'special',
        variant: 'damage',
        column: 'damage',
        titleKey: 'ui.inventory.upgrade.lens',
        partKey: 'ui.craft.upgrade.slot.lens_damage',
        part: 'lens',
        unit: 'percent',
        order: 2,
      },
      {
        stat: 'special',
        variant: 'range',
        column: 'accuracy',
        titleKey: 'ui.inventory.upgrade.lens',
        partKey: 'ui.craft.upgrade.slot.lens_range',
        part: 'lens',
        unit: 'flat',
        order: 2,
      },
    ];
  }
  if (family === 'plasma') {
    return [
      battery,
      scope,
      {
        stat: 'special',
        variant: 'range',
        column: 'accuracy',
        titleKey: 'ui.inventory.upgrade.accelerator',
        partKey: 'ui.craft.upgrade.slot.accelerator',
        part: 'accelerator',
        unit: 'flat',
        order: 2,
      },
      {
        stat: 'special',
        variant: 'damage',
        column: 'damage',
        titleKey: 'ui.inventory.upgrade.accumulator',
        partKey: 'ui.craft.upgrade.slot.accumulator',
        part: 'accumulator',
        unit: 'percent',
        order: 2,
      },
    ];
  }
  return [
    {
      stat: 'accuracy',
      column: 'accuracy',
      titleKey: 'ui.inventory.upgrade.accuracy',
      partKey: 'ui.craft.upgrade.slot.accuracy',
      part: 'muzzle',
      unit: 'percent',
      order: 0,
    },
    scope,
    {
      stat: 'magazine',
      column: 'magazine',
      titleKey: 'ui.inventory.upgrade.magazine',
      partKey: 'ui.craft.upgrade.slot.magazine',
      part: 'magazine',
      unit: 'flat',
      order: 2,
    },
  ];
}

/** Level stored in the condition for a spec. */
export function upgradeLevelOf(
  condition: {
    accuracy: number;
    magazine: number;
    range: number;
    damage: number;
  },
  spec: Pick<UpgradeSpec, 'column'>,
): number {
  return condition[spec.column] ?? 0;
}

/** The damage/range special variants currently selected for energy weapons. */
export function specialVariantState(condition: {
  accuracy: number;
  damage: number;
}): { damage: number; range: number } {
  return {
    damage: Math.max(0, condition.damage ?? 0),
    range: Math.max(0, condition.accuracy ?? 0),
  };
}
