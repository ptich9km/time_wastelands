// v0.34: shop lots and standing buy orders.
//
// NPC stock stays in `shop_state`; everything a player or an agent puts on the
// counter becomes a lot with its own price. The catalog shows the best-price
// lot, and the buyer can expand the full list. Buy orders let a buyer reserve
// goods: a seller who brings the item fills the best order instead of adding a
// lot.

import type Database from 'better-sqlite3';

export interface ShopLot {
  id: number;
  shopId: string;
  itemId: string;
  sellerId: number | null;
  sellerName: string | null;
  qty: number;
  price: number;
  // Serialized InventoryInstanceMeta for lots that must preserve condition,
  // upgrades, quality or partial ammo rounds.
  metaJson?: string | null;
  createdAt: string;
}

export interface ShopBuyOrder {
  id: number;
  shopId: string;
  itemId: string;
  buyerCharacterId: number | null;
  buyerAgentId: number | null;
  qty: number;
  remaining: number;
  price: number;
  createdAt: string;
}

interface LotRow {
  id: number;
  shop_id: string;
  item_id: string;
  seller_id: number | null;
  seller_name: string | null;
  qty: number;
  price: number;
  meta_json: string | null;
  created_at: string;
}

interface OrderRow {
  id: number;
  shop_id: string;
  item_id: string;
  buyer_character_id: number | null;
  buyer_agent_id: number | null;
  qty: number;
  remaining: number;
  price: number;
  created_at: string;
}

function toLot(row: LotRow): ShopLot {
  return {
    id: row.id,
    shopId: row.shop_id,
    itemId: row.item_id,
    sellerId: row.seller_id,
    sellerName: row.seller_name,
    qty: row.qty,
    price: row.price,
    ...(row.meta_json ? { metaJson: row.meta_json } : {}),
    createdAt: row.created_at,
  };
}

function toOrder(row: OrderRow): ShopBuyOrder {
  return {
    id: row.id,
    shopId: row.shop_id,
    itemId: row.item_id,
    buyerCharacterId: row.buyer_character_id,
    buyerAgentId: row.buyer_agent_id,
    qty: row.qty,
    remaining: row.remaining,
    price: row.price,
    createdAt: row.created_at,
  };
}

export function listLots(
  db: Database.Database,
  shopId: string,
  itemId?: string,
): ShopLot[] {
  const rows = itemId
    ? (db
        .prepare(
          'SELECT * FROM shop_lots WHERE shop_id = ? AND item_id = ? ORDER BY price, id',
        )
        .all(shopId, itemId) as LotRow[])
    : (db
        .prepare('SELECT * FROM shop_lots WHERE shop_id = ? ORDER BY item_id, price, id')
        .all(shopId) as LotRow[]);
  return rows.map(toLot);
}

export function insertLot(
  db: Database.Database,
  lot: Omit<ShopLot, 'id' | 'createdAt'> & { createdAt?: string },
): number {
  const info = db
    .prepare(
      `INSERT INTO shop_lots (shop_id, item_id, seller_id, seller_name, qty, price, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      lot.shopId,
      lot.itemId,
      lot.sellerId,
      lot.sellerName,
      lot.qty,
      lot.price,
      lot.metaJson ?? null,
      lot.createdAt ?? new Date().toISOString(),
    );
  return Number(info.lastInsertRowid);
}

export function takeFromLot(db: Database.Database, lotId: number, qty: number): void {
  const row = db
    .prepare('SELECT qty FROM shop_lots WHERE id = ?')
    .get(lotId) as { qty: number } | undefined;
  if (!row || qty <= 0) return;
  if (row.qty <= qty) {
    db.prepare('DELETE FROM shop_lots WHERE id = ?').run(lotId);
    return;
  }
  db.prepare('UPDATE shop_lots SET qty = qty - ? WHERE id = ?').run(qty, lotId);
}

/**
 * Consumes the cheapest lots first. Returns the total price paid and the
 * number of units taken; when the lots cannot cover `qty`, `consumed` is
 * smaller than requested and the caller falls back to NPC stock.
 */
export function consumeLots(
  db: Database.Database,
  shopId: string,
  itemId: string,
  qty: number,
): { cost: number; consumed: number } {
  const apply = db.transaction((): { cost: number; consumed: number } => {
    let remaining = qty;
    let cost = 0;
    for (const lot of listLots(db, shopId, itemId)) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, lot.qty);
      cost += take * lot.price;
      remaining -= take;
      takeFromLot(db, lot.id, take);
    }
    return { cost, consumed: qty - remaining };
  });
  return apply();
}

export function lotSummary(
  db: Database.Database,
  shopId: string,
): Map<string, { qty: number; bestPrice: number; sellers: number }> {
  const rows = db
    .prepare(
      `SELECT item_id, SUM(qty) AS qty, MIN(price) AS best, COUNT(DISTINCT COALESCE(seller_id, -1)) AS sellers
       FROM shop_lots WHERE shop_id = ? GROUP BY item_id`,
    )
    .all(shopId) as { item_id: string; qty: number; best: number; sellers: number }[];
  return new Map(
    rows.map((row) => [
      row.item_id,
      { qty: row.qty, bestPrice: row.best, sellers: row.sellers },
    ]),
  );
}

export function listOrders(
  db: Database.Database,
  shopId: string,
  itemId?: string,
): ShopBuyOrder[] {
  const rows = itemId
    ? (db
        .prepare(
          `SELECT * FROM shop_buy_orders
           WHERE shop_id = ? AND item_id = ? AND remaining > 0
           ORDER BY price DESC, id`,
        )
        .all(shopId, itemId) as OrderRow[])
    : (db
        .prepare(
          'SELECT * FROM shop_buy_orders WHERE shop_id = ? AND remaining > 0 ORDER BY item_id, price DESC',
        )
        .all(shopId) as OrderRow[]);
  return rows.map(toOrder);
}

export function insertOrder(
  db: Database.Database,
  order: Omit<ShopBuyOrder, 'id' | 'createdAt'> & { createdAt?: string },
): number {
  const info = db
    .prepare(
      `INSERT INTO shop_buy_orders
         (shop_id, item_id, buyer_character_id, buyer_agent_id, qty, remaining, price, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      order.shopId,
      order.itemId,
      order.buyerCharacterId,
      order.buyerAgentId,
      order.qty,
      order.remaining,
      order.price,
      order.createdAt ?? new Date().toISOString(),
    );
  return Number(info.lastInsertRowid);
}

export function takeFromOrder(
  db: Database.Database,
  orderId: number,
  qty: number,
): void {
  db.prepare('UPDATE shop_buy_orders SET remaining = remaining - ? WHERE id = ?').run(
    qty,
    orderId,
  );
  db.prepare('DELETE FROM shop_buy_orders WHERE id = ? AND remaining <= 0').run(orderId);
}

export function getOrder(db: Database.Database, orderId: number): ShopBuyOrder | null {
  const row = db.prepare('SELECT * FROM shop_buy_orders WHERE id = ?').get(orderId) as
    | OrderRow
    | undefined;
  return row ? toOrder(row) : null;
}

export function removeOrder(db: Database.Database, orderId: number): ShopBuyOrder | null {
  const row = db.prepare('SELECT * FROM shop_buy_orders WHERE id = ?').get(orderId) as
    | OrderRow
    | undefined;
  if (!row) return null;
  db.prepare('DELETE FROM shop_buy_orders WHERE id = ?').run(orderId);
  return toOrder(row);
}

/** The best (highest) open order for an item, optionally excluding a buyer. */
export function bestOrder(
  db: Database.Database,
  shopId: string,
  itemId: string,
  excludeCharacterId?: number,
): ShopBuyOrder | null {
  const row = db
    .prepare(
      `SELECT * FROM shop_buy_orders
       WHERE shop_id = ? AND item_id = ? AND remaining > 0
         AND (buyer_character_id IS NULL OR buyer_character_id != ?)
       ORDER BY price DESC, id LIMIT 1`,
    )
    .get(shopId, itemId, excludeCharacterId ?? -1) as OrderRow | undefined;
  return row ? toOrder(row) : null;
}
