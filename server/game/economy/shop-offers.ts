// v0.6 economy: level 15+ weapons and armor are not permanent shop stock.
// They appear as one-unit offers on a 4-hour cadence, expire after 2-4 hours,
// and leave on a caravan that can be intercepted. Level 1-2 gear is always
// available through the normal restock; level 3-14 stays selective by shop.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Item } from '../../schemas/items';
import type { Shop } from '../../schemas/shops';
import { factionIdOfTags } from '../entities/faction';
import {
  getActiveOfferForItem,
  getActiveOffers,
  getExpiredCaravans,
  getExpiredOffers,
  insertCaravan,
  insertOffer,
  listActiveCaravans,
  markCaravan,
  markOffer,
  type CaravanRow,
  type ShopOfferRow,
} from '../../db/shop-offer-repo';

export const OFFER_INTERVAL_MS = 4 * 60 * 60 * 1000;
const OFFER_TTL_MIN_MS = 2 * 60 * 60 * 1000;
const OFFER_TTL_MAX_MS = 4 * 60 * 60 * 1000;
const MAX_ACTIVE_OFFERS = 4;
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
export function isVisibleBaseItem(
  gameData: GameData,
  shop: Shop,
  item: Item,
): boolean {
  if (isEventOnlyItem(item)) return false;
  if (item.type !== 'weapon' && item.type !== 'armor') return true;
  const location = gameData.world.locations.find(
    (entry) => entry.id === shop.locationId,
  );
  const factionTag = item.tags.find((tag) => tag.startsWith('faction:'));
  if (factionTag) {
    // v0.6 Spec-15: a free city has no faction department, and a faction base
    // shows exactly its starter gun. The rest of the armory stays in stock as
    // the hidden offer/caravan pool.
    if (location?.freeCity) return false;
    if (!shop.starterWeaponId) return false;
    return item.id === shop.starterWeaponId;
  }
  if (item.level <= 2) return true;
  // v0.28: tiers are 1-8 while location.levelRange still speaks character
  // levels; a tier is visible while the city's band reaches into it.
  const maxTier = location ? Math.min(6, Math.ceil(location.levelRange[1] / 3)) : 6;
  return item.level <= maxTier;
}

function metaGet(db: Database.Database, key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

function metaSet(db: Database.Database, key: string, value: string): void {
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, value);
}

function itemById(gameData: GameData, id: string): Item | undefined {
  return gameData.items.items.find((item) => item.id === id);
}

function caravanLocation(gameData: GameData, shop: Shop): string {
  const world = gameData.world;
  const origin = world.locations.find((location) => location.id === shop.locationId);
  const connected = (origin?.connections ?? [])
    .map((entry) => world.locations.find((location) => location.id === entry.to))
    .filter((location): location is NonNullable<typeof location> => Boolean(location));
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
      insertCaravan(db, {
        offerId: offer.id,
        shopId: shop.id,
        itemId: item.id,
        locationId: caravanLocation(gameData, shop),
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
 * Lazy scenario-master tick. A shop gets at most one high-tier offer per
 * interval, and the server never has more than four active offers.
 */
export function ensureShopOffers(
  db: Database.Database,
  gameData: GameData,
  shop: Shop,
  now = new Date(),
  rng: () => number = Math.random,
): ShopOfferRow[] {
  expireShopOffers(db, gameData, now);
  let active = getActiveOffers(db, now);
  const shopLocation = gameData.world.locations.find(
    (entry) => entry.id === shop.locationId,
  );
  // A free city has no faction counter, so it must not surface a faction
  // weapon through the offer slot either.
  if (shopLocation?.freeCity) {
    return active.filter((offer) => offer.shopId === shop.id);
  }
  if (active.length >= MAX_ACTIVE_OFFERS) {
    return active.filter((offer) => offer.shopId === shop.id);
  }

  const key = `shop_offer_last:${shop.id}`;
  const last = Number(metaGet(db, key) ?? 0);
  if (Number.isFinite(last) && last > 0 && now.getTime() - last < OFFER_INTERVAL_MS) {
    return active.filter((offer) => offer.shopId === shop.id);
  }

  const activeIds = new Set(active.map((offer) => `${offer.shopId}:${offer.itemId}`));
  const location = gameData.world.locations.find((entry) => entry.id === shop.locationId);
  const candidates = shop.stock
    .map((entry) => itemById(gameData, entry.itemId))
    .filter((item): item is Item => Boolean(item) && isEventOnlyItem(item!))
    .filter((item) => !activeIds.has(`${shop.id}:${item.id}`));
  if (candidates.length === 0) {
    metaSet(db, key, String(now.getTime()));
    return active.filter((offer) => offer.shopId === shop.id);
  }

  const faction = location?.controllingFaction;
  const factionMatches = faction
    ? candidates.filter((item) => factionIdOfTags(item.tags) === faction)
    : [];
  const pool = factionMatches.length > 0 ? factionMatches : candidates;
  const chosen = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
  const ttl =
    OFFER_TTL_MIN_MS +
    Math.floor(rng() * (OFFER_TTL_MAX_MS - OFFER_TTL_MIN_MS + 1));
  insertOffer(db, shop.id, chosen.id, now, new Date(now.getTime() + ttl));
  metaSet(db, key, String(now.getTime()));
  active = getActiveOffers(db, now);
  return active.filter((offer) => offer.shopId === shop.id);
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
  db: Database.Database,
  shopId: string,
  itemId: string,
  now = new Date(),
): ShopOfferRow | null {
  return getActiveOfferForItem(db, shopId, itemId, now);
}

export function listCaravans(
  db: Database.Database,
  locationId: string,
  now = new Date(),
): CaravanRow[] {
  return listActiveCaravans(db, locationId, now);
}
