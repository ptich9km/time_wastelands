// v0.6/v1.51 economy: shops stock basic resources and player/bot lots. The old
// high-tier NPC offer rotation is retired; legacy offer rows still expire into
// interceptable caravans if a save already had them.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Item } from '../../schemas/items';
import type { Shop } from '../../schemas/shops';
import { getFaction } from '../entities/faction';
import { effectiveControllerId } from '../world/control';
import { getFactionStrategy } from '../../db/strategy-repo';
import {
  getActiveOffers,
  getExpiredCaravans,
  getExpiredOffers,
  insertCaravan,
  listActiveCaravans,
  markCaravan,
  markOffer,
  type CaravanRow,
  type ShopOfferRow,
} from '../../db/shop-offer-repo';

const CARAVAN_TTL_MS = 2 * 60 * 60 * 1000;

export function isEventOnlyItem(item: Item): boolean {
  if (item.type !== 'weapon' && item.type !== 'armor') return false;
  // v0.28: equipment levels are tiers 1-8. Tiers 7-8 are the offer/caravan
  // layer (previously "item level >= 15"); tiers 1-6 are shop stock.
  return item.level >= 7;
}

/**
 * Tier 1-2 is the universal baseline. Tier 3-6 is visible only while it fits
 * the city's level band, so a tier-6 rifle is not sold in a level-5 town.
 * Tier 7-8 never enters the base stock (see isEventOnlyItem).
 */
/**
 * v0.31: the NPC counter seeds only consumables, ammo, materials and TIER-1
 * gear. Everything above tier 1 reaches the shelf only when a player sells it
 * (`shop_state.player_stock`), which the serializer checks separately.
 */
// v1.49: legacy models that appear in the shipped shop stock but are tagged
// tier 7-8 (minigun has been listed in every shop since the start). They are
// sold on the normal counter instead of the event-only rotation.
export const ALWAYS_SHELF_ITEMS = new Set<string>();

export function isAlwaysShelfItem(item: Pick<Item, 'id'>): boolean {
  return ALWAYS_SHELF_ITEMS.has(item.id);
}

/**
 * v1.51 trade basis: the NPC counter sells basic resources and ingredients
 * only. Crafted weapons, armor, medicine, ammo and food enter the market as
 * lots from players and simulated producers/miners, not from the NPC shelf.
 */
export function isVisibleBaseItem(
  _gameData: GameData,
  _shop: Shop,
  item: Item,
): boolean {
  const tags = item.tags ?? [];
  return (
    tags.includes('resource') ||
    tags.includes('ingredient') ||
    ['chemicals', 'electronics', 'energy_cell', 'rare_crystal'].includes(item.id)
  );
}

/** v1.51: shops no longer generate NPC high-tier gear offers. */
export function isShopShelfGear(_item: Pick<Item, 'type'>): boolean {
  return false;
}

function itemById(gameData: GameData, id: string): Item | undefined {
  return gameData.items.items.find((item) => item.id === id);
}

function caravanLocation(
  gameData: GameData,
  shop: Shop,
  preferredFactionId: string | null = null,
  preferBase = false,
): string {
  const world = gameData.world;
  const origin = world.locations.find((location) => location.id === shop.locationId);
  const connected = (origin?.connections ?? [])
    .map((entry) => world.locations.find((location) => location.id === entry.to))
    .filter((location): location is NonNullable<typeof location> => Boolean(location));
  if (preferredFactionId) {
    const base = getFaction(preferredFactionId)?.baseLocationId;
    if (preferBase && base) {
      const homeward = connected.find((location) => location.id === base);
      if (homeward) return homeward.id;
    }
    const own = connected.find(
      (location) => location.controllingFaction === preferredFactionId,
    );
    if (own) return own.id;
  }
  const preferred = connected.find((location) =>
    ['road', 'waste', 'ruins', 'camp'].includes(location.type),
  );
  return preferred?.id ?? connected[0]?.id ?? shop.locationId;
}

function caravanGuards(item: Item): string[] {
  // v0.28: equipment levels are tiers 1-8, so the escort scales by tier.
  const tier = item.type === 'weapon' || item.type === 'armor' ? item.level : 1;
  if (tier >= 8) {
    return ['bandit_apex', 'robot_annihilator', 'spore_leviathan'];
  }
  if (tier >= 7) {
    return ['bandit_warlord', 'robot_war_machine', 'spore_colossus', 'bandit_overlord'];
  }
  if (tier >= 5) {
    return ['bandit_veteran', 'spore_reaper', 'robot_titan', 'bandit_leader'];
  }
  if (tier >= 3) {
    return ['bandit_brute', 'bandit_shooter', 'marauder', 'bandit_leader'];
  }
  return ['bandit_scout', 'bandit_brute', 'bandit_shooter'];
}

/** Expired offers leave on a caravan; expired caravans despawn. */
export function expireShopOffers(
  db: Database.Database,
  gameData: GameData,
  now = new Date(),
): void {
  const apply = db.transaction(() => {
    for (const caravan of getExpiredCaravans(db, now)) {
      markCaravan(db, caravan.id, 'escaped');
    }
    for (const offer of getExpiredOffers(db, now)) {
      const item = itemById(gameData, offer.itemId);
      if (!item) {
        markOffer(db, offer.id, 'caravan');
        continue;
      }
      const shop = gameData.shops.shops.find((entry) => entry.id === offer.shopId);
      if (!shop) {
        markOffer(db, offer.id, 'caravan');
        continue;
      }
      const shopLocation = gameData.world.locations.find(
        (entry) => entry.id === shop.locationId,
      );
      const controllerId = shopLocation ? effectiveControllerId(db, shopLocation) : null;
      const controller = controllerId ? getFactionStrategy(db, controllerId) : null;
      insertCaravan(db, {
        offerId: offer.id,
        shopId: shop.id,
        itemId: item.id,
        locationId: caravanLocation(
          gameData,
          shop,
          controllerId,
          Boolean(controller && controller.supplies < 30),
        ),
        mobIds: caravanGuards(item),
        createdAt: now,
        expiresAt: new Date(now.getTime() + CARAVAN_TTL_MS),
      });
      markOffer(db, offer.id, 'caravan');
    }
  });
  apply();
}

/**
 * v1.51: the NPC gear-offer rotation is retired. Shops stock basic resources
 * and sell player/bot lots; there is no artificial high-tier offer shelf.
 */
export function ensureShopOffers(
  _db: Database.Database,
  _gameData: GameData,
  _shop: Shop,
  _now = new Date(),
  _rng: () => number = Math.random,
): ShopOfferRow[] {
  return [];
}

export function getShopOffers(
  db: Database.Database,
  gameData: GameData,
  shop: Shop,
  now = new Date(),
): ShopOfferRow[] {
  expireShopOffers(db, gameData, now);
  return getActiveOffers(db, now, shop.id);
}

export function getOfferForPurchase(
  _db: Database.Database,
  _shopId: string,
  _itemId: string,
  _now = new Date(),
): ShopOfferRow | null {
  // v1.51: retired along with the NPC gear-offer rotation.
  return null;
}

export function listCaravans(
  db: Database.Database,
  locationId: string,
  now = new Date(),
): CaravanRow[] {
  return listActiveCaravans(db, locationId, now);
}
