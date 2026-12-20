// v0.98: Integral lab one-use blueprints for energy, plasma and Gauss guns.
//
// The purchase is one combined transaction: army tags + reputation in the
// blueprint's interest circle. Scrolls are the only source of these weapons,
// so cleanup helpers expose their ids to the shop, office and loot pools.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { LabBlueprintOffer } from '../../schemas/lab-blueprints';
import { getCharacter } from '../../db/character-repo';
import { getReputation } from '../../db/faction-repo';
import { addItem } from '../../db/inventory-repo';
import { canFitEntries } from '../items/capacity';
import {
  getFrontTokens,
  spendFrontTokens,
} from './faction-front';

export type LabBlueprintError =
  | 'not_found'
  | 'not_in_city'
  | 'reputation'
  | 'not_enough_tokens'
  | 'inventory_full'
  | 'needs_backpack';

export function labBlueprintOffers(gameData: GameData): LabBlueprintOffer[] {
  return gameData.labBlueprints?.offers ?? [];
}

/** Scroll item ids owned by the lab (used to keep them out of other pools). */
export function labBlueprintItemIds(gameData: GameData): Set<string> {
  const ids = new Set(labBlueprintOffers(gameData).map((offer) => offer.itemId));
  for (const item of gameData.items.items) {
    if (item.type === 'recipe' && (item.tags ?? []).includes('lab')) ids.add(item.id);
  }
  return ids;
}

/** Recipe ids owned by the lab (used to keep them out of the training catalog). */
export function labBlueprintRecipeIds(gameData: GameData): Set<string> {
  const ids = new Set(labBlueprintOffers(gameData).map((offer) => offer.recipeId));
  for (const item of gameData.items.items) {
    if (item.type === 'recipe' && (item.tags ?? []).includes('lab')) {
      ids.add(item.recipeId);
    }
  }
  return ids;
}

/** True for the weapon families sold by the Integral lab. */
export function isLabWeapon(item: {
  type?: string;
  weaponCategory?: string;
  tags?: string[];
}): boolean {
  if (item.type !== 'weapon') return false;
  return item.weaponCategory === 'energy' || (item.tags ?? []).includes('gauss');
}

export function labBlueprintBuy(
  db: Database.Database,
  gameData: GameData,
  itemId: string,
): { ok: true; offer: LabBlueprintOffer; tokens: Record<string, number>; money: number; character: ReturnType<typeof getCharacter> }
  | { ok: false; error: LabBlueprintError } {
  const offer = labBlueprintOffers(gameData).find((row) => row.itemId === itemId);
  if (!offer) return { ok: false, error: 'not_found' };
  const character = getCharacter(db);
  if (!character) return { ok: false, error: 'not_found' };
  const location = gameData.world.locations.find(
    (entry) => entry.id === character.location_id,
  );
  if (location?.type !== 'city') return { ok: false, error: 'not_in_city' };
  if (getReputation(db, offer.guildId) < offer.reputation) {
    return { ok: false, error: 'reputation' };
  }
  if ((getFrontTokens(db)[offer.guildId] ?? 0) < offer.tokenPrice) {
    return { ok: false, error: 'not_enough_tokens' };
  }
  const fit = canFitEntries(db, [{ itemId: offer.itemId, qty: 1 }], gameData.items.items);
  if (!fit.ok) return { ok: false, error: fit.error };

  return db.transaction(() => {
    const current = getCharacter(db);
    if (!current) return { ok: false, error: 'not_found' } as const;
    if (getReputation(db, offer.guildId) < offer.reputation) {
      return { ok: false, error: 'reputation' } as const;
    }
    if (!spendFrontTokens(db, offer.guildId, offer.tokenPrice)) {
      return { ok: false, error: 'not_enough_tokens' } as const;
    }
    addItem(db, offer.itemId, 1, null, [], false);
    const fresh = getCharacter(db);
    return {
      ok: true,
      offer,
      tokens: getFrontTokens(db),
      money: fresh?.money ?? 0,
      character: fresh,
    } as const;
  })();
}
