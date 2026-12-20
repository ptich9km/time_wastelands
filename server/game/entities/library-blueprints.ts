// v1.51: city library one-use blueprint catalog.
//
// The library sells one-use scrolls for character-level 1-6 weapons and armor
// that are neither faction gear nor Integral Institute technology. The price
// is paid in army tags (characters.money).

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { LibraryBlueprintOffer } from '../../schemas/library-blueprints';
import { getCharacter, updateCharacter } from '../../db/character-repo';
import { activeCharacterId } from '../../db/context';
import { addItem } from '../../db/inventory-repo';
import { canFitEntries } from '../items/capacity';

export type LibraryBlueprintError =
  | 'not_found'
  | 'not_in_city'
  | 'not_enough_money'
  | 'inventory_full'
  | 'needs_backpack';

export function libraryBlueprintOffers(gameData: GameData): LibraryBlueprintOffer[] {
  return gameData.libraryBlueprints?.offers ?? [];
}

export function libraryBlueprintItemIds(gameData: GameData): Set<string> {
  return new Set(libraryBlueprintOffers(gameData).map((offer) => offer.itemId));
}

export function libraryBlueprintRecipeIds(gameData: GameData): Set<string> {
  return new Set(libraryBlueprintOffers(gameData).map((offer) => offer.recipeId));
}

export function libraryBlueprintBuy(
  db: Database.Database,
  gameData: GameData,
  itemId: string,
): { ok: true; offer: LibraryBlueprintOffer; money: number; character: ReturnType<typeof getCharacter> }
  | { ok: false; error: LibraryBlueprintError } {
  const offer = libraryBlueprintOffers(gameData).find((row) => row.itemId === itemId);
  if (!offer) return { ok: false, error: 'not_found' };
  const character = getCharacter(db);
  if (!character) return { ok: false, error: 'not_found' };
  const location = gameData.world.locations.find(
    (entry) => entry.id === character.location_id,
  );
  if (location?.type !== 'city') return { ok: false, error: 'not_in_city' };
  if (character.money < offer.price) return { ok: false, error: 'not_enough_money' };
  const fit = canFitEntries(db, [{ itemId: offer.itemId, qty: 1 }], gameData.items.items);
  if (!fit.ok) return { ok: false, error: fit.error };

  return db.transaction(() => {
    const current = getCharacter(db);
    if (!current || current.money < offer.price) {
      return { ok: false, error: 'not_enough_money' } as const;
    }
    updateCharacter(db, {
      id: activeCharacterId(db),
      money: current.money - offer.price,
    });
    addItem(db, offer.itemId, 1, null, [], false);
    const fresh = getCharacter(db);
    return {
      ok: true,
      offer,
      money: fresh?.money ?? 0,
      character: fresh,
    } as const;
  })();
}
