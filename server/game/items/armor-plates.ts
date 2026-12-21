// v1.70: armor plates for torso armor ("жилет").
//
// A vest has three plate slots. Each slot chooses a coverage zone and a
// material plate:
//   asbestos -> physical damage
//   titanium -> laser/plasma energy damage
//   lead     -> infection (poison resistance) and radiation
//
// The three plate assignments are stored in the existing weapon-upgrade
// integer columns of armor rows (accuracy/magazine/range), one code per slot,
// so they survive bank/trade/lot serialization without a new table shape:
//   code = 1 + materialIndex * 4 + zoneIndex, 0 = empty slot.

import type { ZoneArmor } from '../../schemas/common';

export const PLATE_MATERIALS = ['asbestos', 'titanium', 'lead'] as const;
export type PlateMaterial = (typeof PLATE_MATERIALS)[number];

export const PLATE_ZONES = ['head', 'arms', 'torso', 'legs'] as const;
export type PlateZone = (typeof PLATE_ZONES)[number];

export const ARMOR_PLATE_SLOTS = 3;
export const PLATE_PHYSICAL_ARMOR = 8;
export const PLATE_ENERGY_ARMOR = 8;
export const PLATE_RADIATION_PROTECTION = 10;
export const PLATE_POISON_RESIST = 1;

export interface ArmorPlate {
  slot: number;
  material: PlateMaterial;
  zone: PlateZone;
  code: number;
}

export interface ArmorPlateBonus {
  physical: ZoneArmor;
  energy: ZoneArmor;
  radiation: ZoneArmor;
  poisonResist: number;
}

function emptyZones(): ZoneArmor {
  return { head: 0, torso: 0, arms: 0, legs: 0 };
}

export function isArmorPlateMaterial(value: unknown): value is PlateMaterial {
  return typeof value === 'string' && (PLATE_MATERIALS as readonly string[]).includes(value);
}

export function isArmorPlateZone(value: unknown): value is PlateZone {
  return typeof value === 'string' && (PLATE_ZONES as readonly string[]).includes(value);
}

export function encodeArmorPlate(material: PlateMaterial, zone: PlateZone): number {
  const materialIndex = PLATE_MATERIALS.indexOf(material);
  const zoneIndex = PLATE_ZONES.indexOf(zone);
  return 1 + materialIndex * PLATE_ZONES.length + zoneIndex;
}

export function decodeArmorPlateCode(
  code: number | null | undefined,
): { material: PlateMaterial; zone: PlateZone; code: number } | null {
  if (!code || code < 1) return null;
  const zero = code - 1;
  const materialIndex = Math.floor(zero / PLATE_ZONES.length);
  const zoneIndex = zero % PLATE_ZONES.length;
  if (materialIndex < 0 || materialIndex >= PLATE_MATERIALS.length) return null;
  if (zoneIndex < 0 || zoneIndex >= PLATE_ZONES.length) return null;
  return {
    material: PLATE_MATERIALS[materialIndex],
    zone: PLATE_ZONES[zoneIndex],
    code,
  };
}

/** Raw plate codes from the three legacy upgrade columns of an armor row. */
export function armorPlateCodesFromCondition(condition: {
  accuracy?: number | null;
  magazine?: number | null;
  range?: number | null;
} | null | undefined): number[] {
  if (!condition) return [0, 0, 0];
  return [
    Math.max(0, Math.floor(condition.accuracy ?? 0)),
    Math.max(0, Math.floor(condition.magazine ?? 0)),
    Math.max(0, Math.floor(condition.range ?? 0)),
  ];
}

export function armorPlatesFromCondition(condition: {
  accuracy?: number | null;
  magazine?: number | null;
  range?: number | null;
} | null | undefined): Array<ArmorPlate | null> {
  return armorPlateCodesFromCondition(condition).map((code, slot) => {
    const decoded = decodeArmorPlateCode(code);
    return decoded ? { slot, ...decoded } : null;
  });
}

export function armorPlateBonusFor(plate: ArmorPlate | null | undefined): {
  physical: number;
  energy: number;
  radiation: number;
  poisonResist: number;
} {
  if (!plate) {
    return { physical: 0, energy: 0, radiation: 0, poisonResist: 0 };
  }
  if (plate.material === 'asbestos') {
    return { physical: PLATE_PHYSICAL_ARMOR, energy: 0, radiation: 0, poisonResist: 0 };
  }
  if (plate.material === 'titanium') {
    return { physical: 0, energy: PLATE_ENERGY_ARMOR, radiation: 0, poisonResist: 0 };
  }
  return {
    physical: 0,
    energy: 0,
    radiation: PLATE_RADIATION_PROTECTION,
    poisonResist: PLATE_POISON_RESIST,
  };
}

export function armorPlateBonuses(
  plates: Array<ArmorPlate | null | undefined>,
): ArmorPlateBonus {
  const bonus: ArmorPlateBonus = {
    physical: emptyZones(),
    energy: emptyZones(),
    radiation: emptyZones(),
    poisonResist: 0,
  };
  for (const plate of plates) {
    if (!plate) continue;
    const value = armorPlateBonusFor(plate);
    if (value.physical > 0) bonus.physical[plate.zone] += value.physical;
    if (value.energy > 0) bonus.energy[plate.zone] += value.energy;
    if (value.radiation > 0) bonus.radiation[plate.zone] += value.radiation;
    bonus.poisonResist += value.poisonResist;
  }
  return bonus;
}

export function armorPlateRadiationProtection(
  condition: {
    accuracy?: number | null;
    magazine?: number | null;
    range?: number | null;
  } | null | undefined,
): number {
  const bonus = armorPlateBonuses(armorPlatesFromCondition(condition));
  return (
    bonus.radiation.head +
    bonus.radiation.torso +
    bonus.radiation.arms +
    bonus.radiation.legs
  );
}
