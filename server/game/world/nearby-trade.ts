// v0.95: nearby trader/miner trade offers. Traders sell ammo and medicine at
// a markup; v1.19 miners apply economic pressure: resource sales cost more
// than the base price and buyback is lower.
// Actors use a lightweight per-window stock in `meta`; world agents use their
// real `agent_items` rows (see agents.ts).

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Item } from '../../schemas/items';
import type { LocationActor } from '../entities/location-actor';
import { getCharacter } from '../entities/character';
import { getInventory, removeItem, type InventoryRow } from '../../db/inventory-repo';
import type { Character } from '../entities/character';
import { updateCharacter } from '../../db/character-repo';
import { actorNearbyRole } from './nearby-roles';
import { minimumShopBuyPrice } from '../economy/shop';

export const ACTOR_TRADE_WINDOW_MS = 15 * 60 * 1000;
export const ACTOR_TRADER_ITEMS = ['medkit', 'bandage', 'ammo_light', 'ammo_medium'];
export const ACTOR_MINER_ITEMS = ['scrap_metal', 'wood', 'polymer', 'sulfur'];
export const TRADER_MARKUP = 1.5;
export const MINER_SELL_PRICE_MULT = 1.15;
export const MINER_BUY_PRICE_MULT = 0.6;

export interface NearbyTradeOffer {
  itemId: string;
  price: number;
  qty: number;
}

export interface ResourceSellItem {
  inventoryId: number;
  itemId: string;
  nameKey: string;
  iconImage?: string;
  qty: number;
  price: number;
}

export function isAmmoItem(item: Pick<Item, 'type'>): boolean {
  return item.type === 'ammo';
}

export function isMedicineItem(item: Pick<Item, 'type' | 'tags'>): boolean {
  return item.type === 'consumable' && !item.tags.includes('food');
}

export function isResourceItem(item: Pick<Item, 'type' | 'tags'>): boolean {
  return item.tags.includes('resource');
}

function resourceSellPrice(
  db: Database.Database,
  gameData: GameData,
  item: Item,
): number {
  const base = Math.max(1, Math.round(item.price * MINER_BUY_PRICE_MULT));
  const shelf = minimumShopBuyPrice(db, gameData, item);
  return Math.max(1, Math.min(base, shelf));
}

function minerBuyPrice(item: Pick<Item, 'price'>): number {
  return Math.max(1, Math.round(item.price * MINER_SELL_PRICE_MULT));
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

function stockKey(actorId: number, now: number): string {
  return `actor_trade_stock:${actorId}:${Math.floor(now / ACTOR_TRADE_WINDOW_MS)}`;
}

function readActorStock(
  db: Database.Database,
  actor: Pick<LocationActor, 'id' | 'archetype' | 'profession'>,
  now: number,
): Record<string, number> {
  const role = actorNearbyRole(actor);
  const key = stockKey(actor.id, now);
  const raw = metaGet(db, key);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, number>;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // Corrupt legacy value: fall through to a fresh window.
    }
  }
  const initial = role === 'trader' ? 3 : 4;
  const ids = role === 'trader' ? ACTOR_TRADER_ITEMS : ACTOR_MINER_ITEMS;
  const stock: Record<string, number> = {};
  for (const itemId of ids) stock[itemId] = initial;
  metaSet(db, key, JSON.stringify(stock));
  return stock;
}

export function serializeTradeOffer(
  item: Item | undefined,
  itemId: string,
  offer: NearbyTradeOffer,
  money: number,
): {
  itemId: string;
  nameKey: string;
  iconImage?: string;
  type: string;
  price: number;
  qty: number;
  canBuy: boolean;
} {
  return {
    itemId,
    nameKey: item?.nameKey ?? `item.${itemId}.name`,
    ...(item?.iconImage ? { iconImage: item.iconImage } : {}),
    type: item?.type ?? 'misc',
    price: offer.price,
    qty: offer.qty,
    canBuy: money >= offer.price && offer.qty > 0,
  };
}

export function actorTradeOffers(
  db: Database.Database,
  actor: Pick<LocationActor, 'id' | 'archetype' | 'profession'>,
  items: Item[],
  now: number = Date.now(),
): NearbyTradeOffer[] {
  const role = actorNearbyRole(actor);
  if (role !== 'trader' && role !== 'miner') return [];
  const stock = readActorStock(db, actor, now);
  const ids = role === 'trader' ? ACTOR_TRADER_ITEMS : ACTOR_MINER_ITEMS;
  const offers: NearbyTradeOffer[] = [];
  for (const itemId of ids) {
    const item = items.find((entry) => entry.id === itemId);
    if (!item) continue;
    const price =
      role === 'trader'
        ? Math.max(1, Math.round(item.price * TRADER_MARKUP))
        : minerBuyPrice(item);
    offers.push({ itemId, price, qty: stock[itemId] ?? 0 });
  }
  return offers;
}

export function consumeActorTradeOffer(
  db: Database.Database,
  actor: Pick<LocationActor, 'id' | 'archetype' | 'profession'>,
  itemId: string,
  now: number = Date.now(),
): boolean {
  const stock = readActorStock(db, actor, now);
  const qty = stock[itemId] ?? 0;
  if (qty <= 0) return false;
  stock[itemId] = qty - 1;
  metaSet(db, stockKey(actor.id, now), JSON.stringify(stock));
  return true;
}

/** Player-owned resource stacks a miner is willing to buy right now. */
export function playerResourceSellItems(
  db: Database.Database,
  gameData: GameData,
): ResourceSellItem[] {
  const items = gameData.items.items;
  const byId = new Map(items.map((item) => [item.id, item]));
  const result: ResourceSellItem[] = [];
  for (const row of getInventory(db)) {
    if (row.equippedSlot !== null || row.qty <= 0) continue;
    const item = byId.get(row.itemId);
    if (!item || !isResourceItem(item)) continue;
    result.push({
      inventoryId: row.id,
      itemId: item.id,
      nameKey: item.nameKey,
      ...(item.iconImage ? { iconImage: item.iconImage } : {}),
      qty: row.qty,
      price: resourceSellPrice(db, gameData, item),
    });
  }
  return result;
}

export type SellResourceResult =
  | {
      ok: true;
      itemId: string;
      qty: number;
      price: number;
      character: Character;
      inventory: InventoryRow[];
    }
  | { ok: false; error: 'not_found' | 'not_resource' | 'invalid_qty' | 'no_character' };

/** Sells a resource stack to a miner at the good miner price. */
export function sellResourceToMiner(
  db: Database.Database,
  gameData: GameData,
  inventoryId: number,
  qty: number,
): SellResourceResult {
  const character = getCharacter(db);
  if (!character) return { ok: false, error: 'no_character' };
  const row = getInventory(db).find((entry) => entry.id === inventoryId);
  if (!row) return { ok: false, error: 'not_found' };
  const item = (gameData.items?.items ?? []).find((entry) => entry.id === row.itemId);
  if (!item || !isResourceItem(item)) return { ok: false, error: 'not_resource' };
  if (!Number.isInteger(qty) || qty <= 0 || qty > row.qty) {
    return { ok: false, error: 'invalid_qty' };
  }
  const price = resourceSellPrice(db, gameData, item);
  const total = price * qty;
  db.transaction(() => {
    removeItem(db, row.id, qty);
    updateCharacter(db, { id: character.id, money: character.money + total });
  })();
  return {
    ok: true,
    itemId: item.id,
    qty,
    price: total,
    character: getCharacter(db)!,
    inventory: getInventory(db),
  };
}
