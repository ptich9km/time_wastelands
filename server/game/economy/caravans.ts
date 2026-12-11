// v0.6 economy: caravans carry expired high-tier offers out of a shop. A
// caravan is a normal battle at its road location; winning it grants the item
// once and marks the caravan robbed. If it expires first it is gone.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Item } from '../../schemas/items';
import { addItem } from '../../db/inventory-repo';
import { canFitEntries } from '../items/capacity';
import {
  getFactionStrategy,
  saveFactionStrategy,
} from '../../db/strategy-repo';
import {
  getCaravan,
  listActiveCaravans,
  listAllActiveCaravans,
  markCaravan,
  type CaravanRow,
} from '../../db/shop-offer-repo';
import { expireShopOffers } from './shop-offers';

export interface CaravanView extends CaravanRow {
  nameKey: string;
}

export function expireCaravans(
  db: Database.Database,
  gameData: GameData,
  now = new Date(),
): void {
  expireShopOffers(db, gameData, now);
}

export function listCaravansAt(
  db: Database.Database,
  gameData: GameData,
  locationId: string,
  now = new Date(),
): CaravanView[] {
  expireCaravans(db, gameData, now);
  return listActiveCaravans(db, locationId, now).map((caravan) => ({
    ...caravan,
    nameKey:
      gameData.items.items.find((item) => item.id === caravan.itemId)?.nameKey ??
      caravan.itemId,
  }));
}

export function listAllCaravans(
  db: Database.Database,
  gameData: GameData,
  now = new Date(),
): CaravanView[] {
  expireCaravans(db, gameData, now);
  return listAllActiveCaravans(db, now).map((caravan) => ({
    ...caravan,
    nameKey:
      gameData.items.items.find((item) => item.id === caravan.itemId)?.nameKey ??
      caravan.itemId,
  }));
}

export function getCaravanForAttack(
  db: Database.Database,
  id: number,
): CaravanRow | null {
  const caravan = getCaravan(db, id);
  return caravan?.status === 'active' ? caravan : null;
}

/**
 * Called from battle sync after a victory. Returns the item id exactly once;
 * an already robbed/escaped caravan pays nothing.
 */
export function claimCaravan(
  db: Database.Database,
  items: Item[],
  caravanId: number,
  characterId: number,
  factionId: string | null = null,
): string | null {
  const caravan = getCaravan(db, caravanId);
  if (!caravan || caravan.status !== 'active') return null;
  const item = items.find((entry) => entry.id === caravan.itemId);
  if (!item) {
    markCaravan(db, caravanId, 'robbed', characterId);
    return null;
  }
  // v0.49: the captured caravan feeds the player's faction stockpile even if
  // the physical item does not fit. The convoy is still consumed.
  if (factionId) {
    const state = getFactionStrategy(db, factionId);
    if (state) {
      saveFactionStrategy(db, {
        ...state,
        supplies: state.supplies + 5,
        scrap: state.scrap + 3,
        polymer: state.polymer + 3,
        updatedAt: new Date().toISOString(),
      });
    }
  }
  const fit = canFitEntries(db, [{ itemId: item.id, qty: 1 }], items);
  if (!fit.ok) {
    // The caravan is still consumed: the player chose to fight while already
    // over the limit. The loss is visible in the result, not silent inventory
    // corruption.
    markCaravan(db, caravanId, 'robbed', characterId);
    return null;
  }
  addItem(
    db,
    item.id,
    1,
    null,
    [],
    item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack',
  );
  markCaravan(db, caravanId, 'robbed', characterId);
  return item.id;
}
