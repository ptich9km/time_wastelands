// v0.6 economy: event-only high-tier shop offers and the caravans that carry
// unsold offers away. Timestamps are ISO strings; SQLite rows written by older
// code are not involved because these tables are new.

import type Database from 'better-sqlite3';

export interface ShopOfferRow {
  id: number;
  shopId: string;
  itemId: string;
  status: 'active' | 'sold' | 'caravan';
  createdAt: string;
  expiresAt: string;
}

export interface CaravanRow {
  id: number;
  offerId: number;
  shopId: string;
  itemId: string;
  locationId: string;
  mobIds: string[];
  status: 'active' | 'robbed' | 'escaped';
  createdAt: string;
  expiresAt: string;
  robbedBy: number | null;
}

interface OfferDbRow {
  id: number;
  shop_id: string;
  item_id: string;
  status: 'active' | 'sold' | 'caravan';
  created_at: string;
  expires_at: string;
}

interface CaravanDbRow {
  id: number;
  offer_id: number;
  shop_id: string;
  item_id: string;
  location_id: string;
  mob_ids_json: string;
  status: 'active' | 'robbed' | 'escaped';
  created_at: string;
  expires_at: string;
  robbed_by: number | null;
}

function toOffer(row: OfferDbRow): ShopOfferRow {
  return {
    id: row.id,
    shopId: row.shop_id,
    itemId: row.item_id,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

function toCaravan(row: CaravanDbRow): CaravanRow {
  let mobIds: string[] = [];
  try {
    const parsed = JSON.parse(row.mob_ids_json);
    if (Array.isArray(parsed)) mobIds = parsed.filter((id): id is string => typeof id === 'string');
  } catch {
    mobIds = [];
  }
  return {
    id: row.id,
    offerId: row.offer_id,
    shopId: row.shop_id,
    itemId: row.item_id,
    locationId: row.location_id,
    mobIds,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    robbedBy: row.robbed_by,
  };
}

const OFFER_COLUMNS = 'id, shop_id, item_id, status, created_at, expires_at';
const CARAVAN_COLUMNS =
  'id, offer_id, shop_id, item_id, location_id, mob_ids_json, status, created_at, expires_at, robbed_by';

export function getActiveOffers(
  db: Database.Database,
  now = new Date(),
  shopId?: string,
): ShopOfferRow[] {
  const stamp = now.toISOString();
  const rows = shopId
    ? (db
        .prepare(
          `SELECT ${OFFER_COLUMNS} FROM shop_offers
           WHERE status = 'active' AND expires_at > ? AND shop_id = ?
           ORDER BY id`,
        )
        .all(stamp, shopId) as OfferDbRow[])
    : (db
        .prepare(
          `SELECT ${OFFER_COLUMNS} FROM shop_offers
           WHERE status = 'active' AND expires_at > ?
           ORDER BY id`,
        )
        .all(stamp) as OfferDbRow[]);
  return rows.map(toOffer);
}

export function getActiveOfferForItem(
  db: Database.Database,
  shopId: string,
  itemId: string,
  now = new Date(),
): ShopOfferRow | null {
  const row = db
    .prepare(
      `SELECT ${OFFER_COLUMNS} FROM shop_offers
       WHERE status = 'active' AND expires_at > ? AND shop_id = ? AND item_id = ?
       ORDER BY id DESC LIMIT 1`,
    )
    .get(now.toISOString(), shopId, itemId) as OfferDbRow | undefined;
  return row ? toOffer(row) : null;
}

export function getExpiredOffers(
  db: Database.Database,
  now = new Date(),
): ShopOfferRow[] {
  const rows = db
    .prepare(
      `SELECT ${OFFER_COLUMNS} FROM shop_offers
       WHERE status = 'active' AND expires_at <= ?
       ORDER BY id`,
    )
    .all(now.toISOString()) as OfferDbRow[];
  return rows.map(toOffer);
}

export function insertOffer(
  db: Database.Database,
  shopId: string,
  itemId: string,
  createdAt: Date,
  expiresAt: Date,
): ShopOfferRow {
  const info = db
    .prepare(
      `INSERT INTO shop_offers (shop_id, item_id, status, created_at, expires_at)
       VALUES (?, ?, 'active', ?, ?)`,
    )
    .run(shopId, itemId, createdAt.toISOString(), expiresAt.toISOString());
  const row = db
    .prepare(`SELECT ${OFFER_COLUMNS} FROM shop_offers WHERE id = ?`)
    .get(info.lastInsertRowid) as OfferDbRow;
  return toOffer(row);
}

export function markOffer(
  db: Database.Database,
  offerId: number,
  status: 'sold' | 'caravan',
): void {
  db.prepare('UPDATE shop_offers SET status = ? WHERE id = ? AND status = ?').run(
    status,
    offerId,
    'active',
  );
}

export function insertCaravan(
  db: Database.Database,
  params: {
    offerId: number;
    shopId: string;
    itemId: string;
    locationId: string;
    mobIds: string[];
    createdAt: Date;
    expiresAt: Date;
  },
): CaravanRow {
  const info = db
    .prepare(
      `INSERT INTO caravans
         (offer_id, shop_id, item_id, location_id, mob_ids_json, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
    )
    .run(
      params.offerId,
      params.shopId,
      params.itemId,
      params.locationId,
      JSON.stringify(params.mobIds),
      params.createdAt.toISOString(),
      params.expiresAt.toISOString(),
    );
  const row = db
    .prepare(`SELECT ${CARAVAN_COLUMNS} FROM caravans WHERE id = ?`)
    .get(info.lastInsertRowid) as CaravanDbRow;
  return toCaravan(row);
}

export function getCaravan(db: Database.Database, id: number): CaravanRow | null {
  const row = db
    .prepare(`SELECT ${CARAVAN_COLUMNS} FROM caravans WHERE id = ?`)
    .get(id) as CaravanDbRow | undefined;
  return row ? toCaravan(row) : null;
}

export function listActiveCaravans(
  db: Database.Database,
  locationId: string,
  now = new Date(),
): CaravanRow[] {
  const rows = db
    .prepare(
      `SELECT ${CARAVAN_COLUMNS} FROM caravans
       WHERE status = 'active' AND expires_at > ? AND location_id = ?
       ORDER BY id`,
    )
    .all(now.toISOString(), locationId) as CaravanDbRow[];
  return rows.map(toCaravan);
}

export function listAllActiveCaravans(
  db: Database.Database,
  now = new Date(),
): CaravanRow[] {
  const rows = db
    .prepare(
      `SELECT ${CARAVAN_COLUMNS} FROM caravans
       WHERE status = 'active' AND expires_at > ?
       ORDER BY id`,
    )
    .all(now.toISOString()) as CaravanDbRow[];
  return rows.map(toCaravan);
}

export function getExpiredCaravans(
  db: Database.Database,
  now = new Date(),
): CaravanRow[] {
  const rows = db
    .prepare(
      `SELECT ${CARAVAN_COLUMNS} FROM caravans
       WHERE status = 'active' AND expires_at <= ?
       ORDER BY id`,
    )
    .all(now.toISOString()) as CaravanDbRow[];
  return rows.map(toCaravan);
}

export function markCaravan(
  db: Database.Database,
  id: number,
  status: 'robbed' | 'escaped',
  robbedBy: number | null = null,
): void {
  db.prepare(
    `UPDATE caravans SET status = ?, robbed_by = ?
     WHERE id = ? AND status = 'active'`,
  ).run(status, robbedBy, id);
}
