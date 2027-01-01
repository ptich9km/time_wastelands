// Workshop dismantle/salvage: converts an item into a fixed set of materials.
// The yield is 50% of the item's resource value (never zero).

import type { Item } from '../../schemas/items';
import type { InventoryRow } from '../../db/inventory-repo';
import { vendorSellValue } from '../economy/vendor';
import { isItemBound } from './bound';

export const SALVAGE_MATERIAL_IDS = [
  'scrap_metal',
  'polymer',
  'leather',
  'thread',
  'sulfur',
  'steel_ingot',
  'heavy_alloy',
  'leather_medium',
  'leather_heavy',
  'resin',
  'coal',
] as const;

export type SalvageMaterialId = (typeof SALVAGE_MATERIAL_IDS)[number];

export interface SalvageYield {
  itemId: SalvageMaterialId;
  qty: number;
}

const MATERIAL_PRICE: Record<SalvageMaterialId, number> = {
  scrap_metal: 8,
  polymer: 12,
  leather: 12,
  thread: 7,
  sulfur: 15,
  steel_ingot: 32,
  heavy_alloy: 160,
  leather_medium: 48,
  leather_heavy: 240,
  resin: 12,
  coal: 12,
};

type Weights = Partial<Record<SalvageMaterialId, number>>;

function profileFor(item: Item): Weights {
  if (item.type === 'weapon') {
    if (item.weaponCategory === 'melee') {
      return { scrap_metal: 5, leather: 1, thread: 1, polymer: 1 };
    }
    if (item.tags.includes('energy')) {
      return { scrap_metal: 4, polymer: 4, sulfur: 1, thread: 1 };
    }
    // Firearms / launchers.
    return { scrap_metal: 5, polymer: 2, sulfur: 2, leather: 1 };
  }
  if (item.type === 'armor') {
    const textile = item.tags.includes('clothing') || item.slot === 'jacket';
    // v1.96.2: leather boots used to fall into the metal profile and mostly
    // returned scrap metal. Leather footwear now splits ~50% leather materials
    // (leather + thread) and ~50% armor materials (polymer + scrap).
    const leatherFootwear =
      item.slot === 'boots' ||
      (item.type === 'armor' && item.tags.includes('leather'));
    if (textile) {
      return { thread: 4, leather: 3, polymer: 1, scrap_metal: 1 };
    }
    if (leatherFootwear) {
      return { leather: 2, thread: 1, polymer: 1, scrap_metal: 1 };
    }
    return { scrap_metal: 4, polymer: 2, leather: 2, thread: 1 };
  }
  if (item.type === 'backpack') {
    return { thread: 4, leather: 3, polymer: 1, scrap_metal: 1 };
  }
  if (item.type === 'ammo') {
    return { scrap_metal: 3, sulfur: 3, polymer: 1 };
  }
  if (item.type === 'throwable') {
    return { sulfur: 4, scrap_metal: 2, polymer: 1 };
  }
  if (item.type === 'consumable') {
    if (item.tags.includes('psi')) return { polymer: 2, scrap_metal: 1, thread: 1 };
    return { thread: 2, leather: 1, polymer: 1, sulfur: 1 };
  }
  // Misc/resources/junk.
  if (item.id === 'plant_fiber') return { thread: 1 };
  if (item.id === 'rat_pelt') return { leather: 1 };
  if (item.id === 'chemicals') return { sulfur: 2, polymer: 1 };
  if (item.id === 'old_coin') return { scrap_metal: 1 };
  if (item.id === 'wood') return { resin: 1, coal: 1 };
  // v1.99.8: junk loot content — each piece salvages into its own material.
  if (item.id === 'rag_bundle') return { thread: 2 };
  if (item.id === 'bolt_pile') return { scrap_metal: 1 };
  if (item.id === 'broken_gear') return { scrap_metal: 2 };
  if (item.id === 'bone_fragment' || item.id === 'rat_skull') return { resin: 1 };
  if (item.id === 'filter_cartridge') return { coal: 1 };
  if (item.id === 'scrap_metal') return { scrap_metal: 1 };
  if (item.id === 'polymer') return { polymer: 1 };
  if (item.id === 'sulfur') return { sulfur: 1 };
  if (item.id === 'thread') return { thread: 1 };
  if (item.id === 'leather') return { leather: 1 };
  if (item.id === 'leather_medium') return { leather_medium: 1 };
  if (item.id === 'leather_heavy') return { leather_heavy: 1 };
  if (item.id === 'steel_ingot') return { steel_ingot: 1 };
  if (item.id === 'heavy_alloy') return { heavy_alloy: 1 };
  if (item.id === 'resin') return { resin: 1 };
  if (item.id === 'coal') return { coal: 1 };
  if (item.id === 'rope') return { thread: 1 };
  if (item.tags.includes('hi-tech') || item.tags.includes('energy')) {
    return { polymer: 3, scrap_metal: 2, sulfur: 1 };
  }
  if (item.tags.includes('textile')) return { thread: 3, leather: 2 };
  return { scrap_metal: 2, polymer: 1, thread: 1, leather: 1 };
}

function normalizeWeights(weights: Weights): Array<{ id: SalvageMaterialId; weight: number }> {
  const entries = SALVAGE_MATERIAL_IDS
    .map((id) => ({ id, weight: Math.max(0, weights[id] ?? 0) }))
    .filter((entry) => entry.weight > 0);
  if (entries.length === 0) return [{ id: 'scrap_metal', weight: 1 }];
  return entries;
}

function primaryMaterial(profile: Array<{ id: SalvageMaterialId; weight: number }>): SalvageMaterialId {
  let best = profile[0];
  for (const entry of profile) {
    if (entry.weight > best.weight) best = entry;
  }
  return best.id;
}

/**
 * A share of the item's vendor value, converted into fixed salvage materials.
 * Gear uses the 16% vendor base (8% at the normal rate), so crafting cheap
 * gear and dismantling it cannot beat selling the inputs. Always returns at
 * least one material.
 */
export function dismantleYield(item: Item): SalvageYield[] {
  const profile = normalizeWeights(profileFor(item));
  const primary = primaryMaterial(profile);
  const targetValue = Math.max(MATERIAL_PRICE[primary], vendorSellValue(item));

  const totalWeight = profile.reduce((sum, entry) => sum + entry.weight, 0);
  const out: Partial<Record<SalvageMaterialId, number>> = {};

  // Give the primary material first so the result is never empty.
  out[primary] = 1;
  let remaining = targetValue - MATERIAL_PRICE[primary];

  // Distribute remaining value by profile weight in a deterministic order.
  const ordered = [...profile].sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight;
    return SALVAGE_MATERIAL_IDS.indexOf(a.id) - SALVAGE_MATERIAL_IDS.indexOf(b.id);
  });

  // A few passes are enough; each pass buys one unit when affordable.
  for (let pass = 0; pass < 12 && remaining > 0; pass++) {
    let bought = false;
    for (const entry of ordered) {
      const price = MATERIAL_PRICE[entry.id];
      // Weighted affordability: cheaper/lighter-weight materials need less leftover.
      const share = entry.weight / totalWeight;
      if (remaining >= price && (remaining >= targetValue * share * 0.15 || pass > 0)) {
        out[entry.id] = (out[entry.id] ?? 0) + 1;
        remaining -= price;
        bought = true;
        if (remaining <= 0) break;
      }
    }
    if (!bought) {
      // Spend leftovers on the cheapest fitting material from the profile.
      const affordable = ordered
        .filter((entry) => MATERIAL_PRICE[entry.id] <= remaining)
        .sort((a, b) => MATERIAL_PRICE[a.id] - MATERIAL_PRICE[b.id]);
      if (affordable.length === 0) break;
      const pick = affordable[0];
      out[pick.id] = (out[pick.id] ?? 0) + 1;
      remaining -= MATERIAL_PRICE[pick.id];
    }
  }

  return SALVAGE_MATERIAL_IDS
    .map((id) => ({ itemId: id, qty: out[id] ?? 0 }))
    .filter((entry) => entry.qty > 0);
}

export function canDismantleItem(
  row: InventoryRow,
  item: Item,
  isLastBackpackRow: boolean,
): { ok: true } | { ok: false; error: 'equipped' | 'bound' | 'last_backpack' | 'not_dismantlable' } {
  if (row.equippedSlot !== null) return { ok: false, error: 'equipped' };
  if (isItemBound(row, item) || item.tags.includes('currency')) {
    return { ok: false, error: 'bound' };
  }
  if (isLastBackpackRow) return { ok: false, error: 'last_backpack' };
  // Recipe scrolls and base materials/resources are not dismantled.
  if (item.type === 'recipe') return { ok: false, error: 'not_dismantlable' };
  if (item.tags.includes('resource')) return { ok: false, error: 'not_dismantlable' };
  if ((SALVAGE_MATERIAL_IDS as readonly string[]).includes(item.id) || item.id === 'rope') {
    return { ok: false, error: 'not_dismantlable' };
  }
  // Partially spent ammo packs salvage the same as full ones; the row is
  // consumed as packs and yields are already bounded by vendor value.
  return { ok: true };
}
