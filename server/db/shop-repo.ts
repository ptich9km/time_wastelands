// Stage 8: shop state repository — stock, inflation, daily trend, restock.

import type Database from 'better-sqlite3';
import type { Shop } from '../schemas/shops';
import type { GameData } from '../schemas/loader';

export interface ShopStateRow {
  itemId: string;
  stock: number;
  // v0.31: units of `stock` that players sold to the shop. NPC restocks never
  // touch this part, so player supply is permanent.
  playerStock: number;
  sellerId: number | null;
  sellerName: string | null;
  inflation: number;
  trend: number;
  restockedAt: string;
}

// One game day: shop stock/trend refresh after 15 real-time minutes.
export const RESTOCK_MS = 15 * 60 * 1000;

interface Row {
  item_id: string;
  stock: number;
  player_stock: number;
  seller_id: number | null;
  seller_name: string | null;
  inflation: number;
  trend: number;
  restocked_at: string;
}

// SQLite datetime('now') rows carry no timezone; treat them as UTC.
function parseDbTime(value: string): number {
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  return Date.parse(normalized);
}

function toRow(r: Row): ShopStateRow {
  return {
    itemId: r.item_id,
    stock: r.stock,
    playerStock: r.player_stock,
    sellerId: r.seller_id,
    sellerName: r.seller_name,
    inflation: r.inflation,
    trend: r.trend,
    restockedAt: r.restocked_at,
  };
}

export function getShopState(db: Database.Database, shopId: string): ShopStateRow[] {
  const rows = db
    .prepare(
      `SELECT item_id, stock, player_stock, seller_id, seller_name,
              inflation, trend, restocked_at
       FROM shop_state WHERE shop_id = ?`,
    )
    .all(shopId) as Row[];
  return rows.map(toRow);
}

/**
 * Writes the NPC side of a row. `player_stock` and the seller columns are left
 * untouched on conflict: a restock must never erase what players brought in.
 */
export function upsertShopState(
  db: Database.Database,
  shopId: string,
  itemId: string,
  state: { stock: number; inflation: number; trend: number; restockedAt: string },
): void {
  db.prepare(
    `INSERT INTO shop_state (shop_id, item_id, stock, inflation, trend, restocked_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(shop_id, item_id) DO UPDATE SET
       stock = excluded.stock,
       inflation = excluded.inflation,
       trend = excluded.trend,
       restocked_at = excluded.restocked_at`,
  ).run(shopId, itemId, state.stock, state.inflation, state.trend, state.restockedAt);
}

/**
 * A player sold units to the shop: the row appears even for items the shop does
 * not stock, `player_stock` grows and the last seller is remembered for the
 * "sold by" label in the catalog.
 */
export function addPlayerStock(
  db: Database.Database,
  shopId: string,
  itemId: string,
  qty: number,
  sellerId: number,
  sellerName: string,
  now: number = Date.now(),
): void {
  db.prepare(
    `INSERT INTO shop_state
       (shop_id, item_id, stock, player_stock, seller_id, seller_name, inflation, trend, restocked_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)
     ON CONFLICT(shop_id, item_id) DO UPDATE SET
       stock = shop_state.stock + excluded.stock,
       player_stock = shop_state.player_stock + excluded.player_stock,
       seller_id = excluded.seller_id,
       seller_name = excluded.seller_name`,
  ).run(shopId, itemId, qty, qty, sellerId, sellerName, new Date(now).toISOString());
}

/** Writes the total and the player part after a purchase or a stock change. */
export function setShopStock(
  db: Database.Database,
  shopId: string,
  itemId: string,
  stock: number,
  playerStock: number,
): void {
  db.prepare(
    'UPDATE shop_state SET stock = ?, player_stock = ? WHERE shop_id = ? AND item_id = ?',
  ).run(Math.max(0, stock), Math.max(0, Math.min(playerStock, stock)), shopId, itemId);
}

// The spec signature takes db, but shop definitions live in gameData —
// the repository cannot reach them without the parameter.
export function getShop(gameData: GameData, shopId: string): Shop | undefined {
  return gameData.shops.shops.find((s) => s.id === shopId);
}

// Restocks when every row is older than RESTOCK_MS (or the shop was never
// initialized): stock = baseQty, inflation = 0, one random item becomes the
// trend of the day, restocked_at = now (ISO, timezone-independent).
export function needsRestock(
  db: Database.Database,
  shop: Shop,
  now: number = Date.now(),
): boolean {
  const rows = getShopState(db, shop.id);
  return !(
    rows.length > 0 &&
    rows.every((r) => now - parseDbTime(r.restockedAt) < RESTOCK_MS)
  );
}

export function restockIfNeeded(
  db: Database.Database,
  shop: Shop,
  now: number = Date.now(),
  rng: () => number = Math.random,
): ShopStateRow[] {
  const rows = getShopState(db, shop.id);
  const fresh =
    rows.length > 0 && rows.every((r) => now - parseDbTime(r.restockedAt) < RESTOCK_MS);
  if (fresh) return rows;

  const trendIndex = shop.stock.length > 0 ? Math.floor(rng() * shop.stock.length) : -1;
  const restockedAt = new Date(now).toISOString();
  const byItem = new Map(rows.map((row) => [row.itemId, row]));
  const stockIds = new Set(shop.stock.map((entry) => entry.itemId));
  for (const [i, entry] of shop.stock.entries()) {
    // v0.31: the NPC tops up only its own part; player supply stays forever.
    const playerStock = byItem.get(entry.itemId)?.playerStock ?? 0;
    upsertShopState(db, shop.id, entry.itemId, {
      stock: entry.baseQty + playerStock,
      inflation: 0,
      trend: i === trendIndex ? 1 : 0,
      restockedAt,
    });
  }
  // v0.89: prosperity-gated resource rows are not in data/shops.json; refresh
  // their timestamp too, otherwise needsRestock() would never become false.
  for (const row of rows) {
    if (stockIds.has(row.itemId)) continue;
    db.prepare(
      'UPDATE shop_state SET restocked_at = ? WHERE shop_id = ? AND item_id = ?',
    ).run(restockedAt, shop.id, row.itemId);
  }
  return getShopState(db, shop.id);
}

export function getPrice(basePrice: number, shopMultiplier: number, inflation: number): number {
  return Math.round(basePrice * shopMultiplier * (1 + inflation / 100));
}

export function increaseInflation(
  db: Database.Database,
  shopId: string,
  itemId: string,
  amount = 0.5,
): void {
  db.prepare(
    `UPDATE shop_state
     SET inflation = MAX(0, MIN(50, inflation + ?))
     WHERE shop_id = ? AND item_id = ?`,
  ).run(amount, shopId, itemId);
}

// Sell price: 50% of base, 70% for the trend item. Floor, not round —
// the acceptance example sells rat_pelt (base 15) for 7.
//
// v0.6 economy: stock saturation adjusts the rate. Dumping goods into a shop
// that already has a surplus pays less; a shop that is nearly empty pays a
// little more. The factor is deliberately narrow (0.75–1.15) so it cannot
// create a buy-low/sell-high loop on its own — `sellItem` still caps at the
// local buy price.
export function getSellPrice(
  basePrice: number,
  isTrend: boolean,
  stock = 0,
  baseQty = 0,
): number {
  let mult = isTrend ? 0.7 : 0.5;
  if (baseQty > 0) {
    const ratio = Math.max(0, stock) / baseQty;
    const pressure = Math.max(0.75, Math.min(1.15, 1 + 0.08 * (1 - ratio)));
    mult *= pressure;
  }
  return Math.floor(basePrice * mult);
}
