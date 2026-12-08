// v0.6 economy: vendor value is deliberately separate from shop price.
// Weapons and armor are expensive to buy but are not a second currency: the
// shop pays only 16% of their listed price as the base vendor value, and the
// ordinary 50% sell rate is applied on top (effective 8%). Common loot,
// consumables, ammo and resources keep the old 50% base rate.
//
// Keep this table data-free: recipe balance tests use it to reject a recipe
// whose vendor output is worth more than its inputs.

import type { Item } from '../../schemas/items';

export const WEAPON_ARMOR_VENDOR_MULTIPLIER = 0.16;

export function vendorTypeMultiplier(item: Pick<Item, 'type'>): number {
  return item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack'
    ? WEAPON_ARMOR_VENDOR_MULTIPLIER
    : 1;
}

/** Vendor base before the shop's 50/70% rate and character multipliers. */
export function vendorBaseValue(item: Pick<Item, 'type' | 'price'>): number {
  return Math.floor(item.price * vendorTypeMultiplier(item));
}

/** Effective vendor price at the normal 50% rate (used by the audit test). */
export function vendorSellValue(item: Pick<Item, 'type' | 'price'>): number {
  return Math.floor(vendorBaseValue(item) * 0.5);
}
