// v0.21: one conversion from a stored item instance to the numbers the UI
// should show. The raw `data/items.json` definition is still returned as
// `baseItem` so screens can mark upgraded/degraded values.
//
// This does not touch the shared item definition: the inventory row keeps its
// condition and upgrades, and every reader gets a fresh effective copy.

import type { ItemConditionConfig } from '../../schemas/battle_config';
import type { Item } from '../../schemas/items';
import { armorConditionValue, effectiveWeapon, type ItemCondition } from './condition';
import { QUALITY_ARMOR_MULT, type ItemQuality } from './quality';
import { armorPlateBonuses, armorPlatesFromCondition } from './armor-plates';

const ARMOR_ZONES = ['head', 'torso', 'arms', 'legs'] as const;

export function effectiveItemForDisplay(
  item: Item,
  condition: ItemCondition | undefined,
  quality: ItemQuality,
  config: ItemConditionConfig,
): Item {
  if (item.type === 'weapon') {
    return effectiveWeapon(item, condition, config);
  }
  if (item.type === 'armor') {
    const armor = { ...item.armor };
    const energyArmor = item.energyArmor ? { ...item.energyArmor } : undefined;
    const plates = armorPlateBonuses(armorPlatesFromCondition(condition));
    for (const zone of ARMOR_ZONES) {
      armor[zone] =
        armorConditionValue(item, zone, condition, config, quality) +
        plates.physical[zone];
      if (energyArmor) {
        energyArmor[zone] =
          armorConditionValue(
            item,
            zone,
            condition,
            config,
            quality,
            'energy',
          ) + plates.energy[zone];
      }
    }
    const plateRadiation =
      plates.radiation.head +
      plates.radiation.torso +
      plates.radiation.arms +
      plates.radiation.legs;
    const baseRadiation = item.radiationProtection !== undefined
      ? Math.round(item.radiationProtection * (QUALITY_ARMOR_MULT[quality] ?? 1))
      : undefined;
    const radiationProtection = baseRadiation !== undefined || plateRadiation > 0
      ? Math.min(100, (baseRadiation ?? 0) + plateRadiation)
      : undefined;
    return {
      ...item,
      armor,
      ...(energyArmor ? { energyArmor } : {}),
      ...(radiationProtection !== undefined ? { radiationProtection } : {}),
    };
  }
  if (item.type === 'backpack') {
    // v0.23: quality only raises the weight a backpack can carry. Cells stay
    // fixed so a purple pack never becomes a second inventory tier.
    const mult = QUALITY_ARMOR_MULT[quality] ?? 1;
    return {
      ...item,
      backpack: {
        ...item.backpack,
        capacityKg: Math.round(item.backpack.capacityKg * mult * 10) / 10,
      },
    };
  }
  return item;
}
