// v0.55: operation-token store. It is available only in a city that hosts an
// enlistment office and sells supplies, not gear.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { MissionStoreOffer } from '../../schemas/mission-store';
import { getCharacter } from './character';
import { addItem } from '../../db/inventory-repo';
import { canFitEntries } from '../items/capacity';
import { isUniqueItem } from '../items/unique';
import { getMissionTokens, spendMissionTokens } from './mission-currency';

export type MissionStoreError =
  | 'not_found'
  | 'not_at_office'
  | 'not_enough_tokens'
  | 'inventory_full'
  | 'needs_backpack';

export function missionStoreOffers(gameData: GameData): MissionStoreOffer[] {
  return gameData.missionStore?.offers ?? [];
}

export function isMissionOffice(gameData: GameData, locationId: string): boolean {
  return (gameData.missions?.missions ?? []).some(
    (mission) => mission.officeLocationId === locationId,
  );
}

export function buyMissionStoreOffer(
  db: Database.Database,
  gameData: GameData,
  offerId: string,
): { ok: true; offer: MissionStoreOffer; tokens: number } | { ok: false; error: MissionStoreError } {
  const offer = missionStoreOffers(gameData).find((entry) => entry.id === offerId);
  if (!offer) return { ok: false, error: 'not_found' };
  const character = getCharacter(db);
  if (!character) return { ok: false, error: 'not_at_office' };
  if (!isMissionOffice(gameData, character.location_id)) {
    return { ok: false, error: 'not_at_office' };
  }
  if (getMissionTokens(db) < offer.price) {
    return { ok: false, error: 'not_enough_tokens' };
  }
  const fit = canFitEntries(db, [{ itemId: offer.itemId, qty: offer.qty }], gameData.items.items);
  if (!fit.ok) return { ok: false, error: fit.error };

  return db.transaction(() => {
    if (!spendMissionTokens(db, offer.price)) {
      return { ok: false, error: 'not_enough_tokens' } as const;
    }
    const def = gameData.items.items.find((item) => item.id === offer.itemId);
    addItem(db, offer.itemId, offer.qty, null, [], isUniqueItem(def));
    return { ok: true, offer, tokens: getMissionTokens(db) } as const;
  })();
}
