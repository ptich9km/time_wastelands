// v1.24: shared two-sided player trade window. Both players edit their side
// live over REST; the server pushes trade:update after every change and swaps
// items/money atomically once both sides confirm. Offers live in memory for
// 5 minutes; transfers preserve condition, upgrades, quality and ammo rounds.

import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { runWithCharacter } from '../../db/context';
import {
  addItemWithMeta,
  getInventory,
  removeItem,
  type InventoryRow,
} from '../../db/inventory-repo';
import { getCharacter, updateCharacter } from '../../db/character-repo';
import { canFitEntries } from '../items/capacity';
import { isItemBound } from '../items/bound';
import type { Item } from '../../schemas/items';

export const TRADE_SESSION_TTL_MS = 5 * 60_000;

export interface TradeItemRequest {
  inventoryId: number;
  qty: number;
}

export interface TradeLine {
  row: InventoryRow;
  qty: number;
}

export type TradeError =
  | 'not_found'
  | 'forbidden'
  | 'invalid_items'
  | 'empty_offer'
  | 'invalid_money'
  | 'not_enough_money'
  | 'inventory_full'
  | 'needs_backpack'
  | 'last_backpack'
  | 'bound'
  | 'in_battle'
  | 'already_trading';

export interface TradeSide {
  characterId: number;
  name: string;
  items: TradeItemRequest[];
  money: number;
  ready: boolean;
}

export interface PlayerTradeSession {
  id: string;
  /** sides[0] is the player who opened the window, sides[1] is the target. */
  sides: [TradeSide, TradeSide];
  createdAt: number;
  expiresAt: number;
}

const sessions = new Map<string, PlayerTradeSession>();

class TradeAbort extends Error {
  readonly error: TradeError;

  constructor(error: TradeError) {
    super(error);
    this.error = error;
  }
}

export function createTradeSession(
  initiator: { characterId: number; name: string },
  target: { characterId: number; name: string },
): PlayerTradeSession {
  const now = Date.now();
  const session: PlayerTradeSession = {
    id: randomUUID(),
    sides: [
      { characterId: initiator.characterId, name: initiator.name, items: [], money: 0, ready: false },
      { characterId: target.characterId, name: target.name, items: [], money: 0, ready: false },
    ],
    createdAt: now,
    expiresAt: now + TRADE_SESSION_TTL_MS,
  };
  sessions.set(session.id, session);
  return session;
}

export function getTradeSession(id: string): PlayerTradeSession | undefined {
  const session = sessions.get(id);
  if (!session) return undefined;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(id);
    return undefined;
  }
  return session;
}

export function deleteTradeSession(id: string): PlayerTradeSession | undefined {
  const session = sessions.get(id);
  if (session) sessions.delete(id);
  return session;
}

export function clearTradeSessions(): void {
  sessions.clear();
}

export function findTradeSessionByCharacter(
  characterId: number,
): PlayerTradeSession | undefined {
  for (const session of sessions.values()) {
    if (session.expiresAt <= Date.now()) continue;
    if (session.sides.some((side) => side.characterId === characterId)) return session;
  }
  return undefined;
}

export function findTradeSide(
  session: PlayerTradeSession,
  characterId: number,
): TradeSide | undefined {
  return session.sides.find((side) => side.characterId === characterId);
}

/**
 * Validates a selection of inventory rows from one character. Rejects
 * equipped gear, missing/oversized rows and trading away the last backpack.
 */
export function validateTradeLines(
  db: Database.Database,
  characterId: number,
  requests: TradeItemRequest[],
  items: Item[],
): { ok: true; lines: TradeLine[] } | { ok: false; error: TradeError } {
  const rows = runWithCharacter(characterId, () => getInventory(db));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const defs = new Map(items.map((item) => [item.id, item]));
  const backpackCount = rows.filter((row) => defs.get(row.itemId)?.type === 'backpack').length;
  const seen = new Set<number>();
  const lines: TradeLine[] = [];
  for (const request of requests) {
    if (
      !Number.isInteger(request.inventoryId) ||
      !Number.isInteger(request.qty) ||
      request.qty <= 0 ||
      seen.has(request.inventoryId)
    ) {
      return { ok: false, error: 'invalid_items' };
    }
    seen.add(request.inventoryId);
    const row = byId.get(request.inventoryId);
    if (!row || row.equippedSlot !== null || request.qty > row.qty) {
      return { ok: false, error: 'invalid_items' };
    }
    const def = defs.get(row.itemId);
    if (!def) return { ok: false, error: 'invalid_items' };
    if (isItemBound(row, def)) return { ok: false, error: 'bound' };
    if (def.type === 'backpack' && backpackCount <= 1) {
      return { ok: false, error: 'last_backpack' };
    }
    lines.push({ row, qty: request.qty });
  }
  return { ok: true, lines };
}

function metaOf(line: TradeLine) {
  const { row, qty } = line;
  return {
    durability: row.durability,
    durabilityMax: row.durabilityMax,
    upgradeAccuracy: row.upgradeAccuracy,
    upgradeMagazine: row.upgradeMagazine,
    upgradeRange: row.upgradeRange,
    upgradeDamage: row.upgradeDamage,
    rounds: qty === row.qty ? row.rounds : 0,
    quality: row.quality,
  };
}

/** Validates both sides of a session without mutating anything. */
export function validateTradeSession(
  db: Database.Database,
  items: Item[],
  session: PlayerTradeSession,
): { ok: true } | { ok: false; error: TradeError } {
  const [left, right] = session.sides;
  const leftCheck = validateTradeLines(db, left.characterId, left.items, items);
  if (!leftCheck.ok) return { ok: false, error: leftCheck.error };
  const rightCheck = validateTradeLines(db, right.characterId, right.items, items);
  if (!rightCheck.ok) return { ok: false, error: rightCheck.error };
  if (left.items.length === 0 && left.money <= 0 && right.items.length === 0 && right.money <= 0) {
    return { ok: false, error: 'empty_offer' };
  }
  const leftChar = getCharacter(db, left.characterId);
  const rightChar = getCharacter(db, right.characterId);
  if (!leftChar || !rightChar) return { ok: false, error: 'not_found' };
  if (leftChar.money < left.money || rightChar.money < right.money) {
    return { ok: false, error: 'not_enough_money' };
  }
  return { ok: true };
}

/**
 * Executes the session swap: each side gives its selected items + money and
 * receives the other side's. One transaction; any failure rolls back.
 */
export function executeTradeSession(
  db: Database.Database,
  items: Item[],
  session: PlayerTradeSession,
): { ok: true } | { ok: false; error: TradeError } {
  const [left, right] = session.sides;
  if (
    !Number.isInteger(left.money) ||
    left.money < 0 ||
    !Number.isInteger(right.money) ||
    right.money < 0
  ) {
    return { ok: false, error: 'invalid_money' };
  }
  if (left.items.length === 0 && left.money <= 0 && right.items.length === 0 && right.money <= 0) {
    return { ok: false, error: 'empty_offer' };
  }
  const leftCheck = validateTradeLines(db, left.characterId, left.items, items);
  if (!leftCheck.ok) return { ok: false, error: leftCheck.error };
  const rightCheck = validateTradeLines(db, right.characterId, right.items, items);
  if (!rightCheck.ok) return { ok: false, error: rightCheck.error };

  const leftBefore = getCharacter(db, left.characterId);
  const rightBefore = getCharacter(db, right.characterId);
  if (!leftBefore || !rightBefore) return { ok: false, error: 'not_found' };
  if (leftBefore.money < left.money || rightBefore.money < right.money) {
    return { ok: false, error: 'not_enough_money' };
  }

  const apply = db.transaction(() => {
    const leftChar = getCharacter(db, left.characterId)!;
    const rightChar = getCharacter(db, right.characterId)!;
    if (leftChar.money < left.money || rightChar.money < right.money) {
      throw new TradeAbort('not_enough_money');
    }
    for (const line of leftCheck.lines) {
      runWithCharacter(left.characterId, () => {
        removeItem(db, line.row.id, line.qty);
      });
    }
    for (const line of rightCheck.lines) {
      runWithCharacter(right.characterId, () => {
        removeItem(db, line.row.id, line.qty);
      });
    }
    const toRight = leftCheck.lines.map((line) => ({
      itemId: line.row.itemId,
      qty: line.qty,
      quality: line.row.quality,
    }));
    const toLeft = rightCheck.lines.map((line) => ({
      itemId: line.row.itemId,
      qty: line.qty,
      quality: line.row.quality,
    }));
    const rightFit = runWithCharacter(right.characterId, () =>
      canFitEntries(db, toRight, items),
    );
    if (!rightFit.ok) throw new TradeAbort(rightFit.error);
    const leftFit = runWithCharacter(left.characterId, () =>
      canFitEntries(db, toLeft, items),
    );
    if (!leftFit.ok) throw new TradeAbort(leftFit.error);

    const defs = new Map(items.map((item) => [item.id, item]));
    for (const line of leftCheck.lines) {
      const def = defs.get(line.row.itemId);
      if (!def) throw new TradeAbort('invalid_items');
      runWithCharacter(right.characterId, () => {
        addItemWithMeta(db, def, line.qty, metaOf(line));
      });
    }
    for (const line of rightCheck.lines) {
      const def = defs.get(line.row.itemId);
      if (!def) throw new TradeAbort('invalid_items');
      runWithCharacter(left.characterId, () => {
        addItemWithMeta(db, def, line.qty, metaOf(line));
      });
    }
    updateCharacter(db, {
      id: leftChar.id,
      money: leftChar.money - left.money + right.money,
    });
    updateCharacter(db, {
      id: rightChar.id,
      money: rightChar.money - right.money + left.money,
    });
  });

  try {
    apply();
  } catch (err) {
    if (err instanceof TradeAbort) return { ok: false, error: err.error };
    throw err;
  }
  return { ok: true };
}
