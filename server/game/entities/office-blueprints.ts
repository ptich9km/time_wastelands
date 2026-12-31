// v0.65: rotating one-use blueprints at the enlistment office.
//
// The static mission store sells supplies for operation tokens. This layer is
// the gear side: 4-5 one-use recipe scrolls per office, restocked every 2-4
// real hours. A blueprint costs BOTH army tags (characters.money) and
// operation tokens; the purchase is one combined transaction.
//
// The stock is global per office, not per character. On restock the previous
// batch is deleted outright: an unbought blueprint is gone, there is no
// accumulating shelf.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import { getCharacter, updateCharacter } from '../../db/character-repo';
import { activeCharacterId } from '../../db/context';
import { addItem } from '../../db/inventory-repo';
import { canFitEntries } from '../items/capacity';
import { getMissionTokens, spendMissionTokens } from './mission-currency';
import { isMissionOffice } from './mission-store';
import { labBlueprintItemIds } from './lab-blueprints';
import { libraryBlueprintItemIds } from './library-blueprints';

export const OFFICE_BLUEPRINT_MIN_MINUTES = 120;
export const OFFICE_BLUEPRINT_MAX_MINUTES = 240;
export const OFFICE_BLUEPRINT_MIN_COUNT = 4;
export const OFFICE_BLUEPRINT_MAX_COUNT = 5;

export type OfficeBlueprint = {
  id: number;
  officeLocationId: string;
  itemId: string;
  priceMoney: number;
  priceTokens: number;
  createdAt: string;
  expiresAt: string;
};

type Row = {
  id: number;
  office_location_id: string;
  item_id: string;
  price_money: number;
  price_tokens: number;
  created_at: string;
  expires_at: string;
};

export type OfficeBlueprintError =
  | 'not_found'
  | 'not_at_office'
  | 'not_enough_money'
  | 'not_enough_tokens'
  | 'inventory_full'
  | 'needs_backpack';

export function officeBlueprintPrices(tier: number): { money: number; tokens: number } {
  const level = Math.max(1, Math.min(8, tier));
  return { money: 120 + level * 120, tokens: 2 + level * 2 };
}

// v1.99.5: backpack blueprints are guaranteed in every office restock batch.
// A backpack is a permanent, never-degrading utility, so the user-priced rule
// differs from the generic formula: operation tokens = recipe requirement
// level × 3, army tags (money) = recipe requirement level × 150.
const BACKPACK_RECIPE_IDS = new Set([
  'craft_tactical_backpack',
  'craft_assault_backpack',
]);

export function officeBlueprintPriceFor(
  gameData: GameData,
  itemId: string,
): { money: number; tokens: number } {
  const scroll = gameData.items.items.find((item) => item.id === itemId);
  const recipeId =
    scroll && scroll.type === 'recipe' && typeof scroll.recipeId === 'string'
      ? scroll.recipeId
      : undefined;
  if (recipeId && BACKPACK_RECIPE_IDS.has(recipeId)) {
    const recipe = gameData.recipes.recipes.find((entry) => entry.id === recipeId);
    const level = recipe?.requirements.level ?? 1;
    return { money: level * 150, tokens: level * 3 };
  }
  return officeBlueprintPrices(officeBlueprintTier(gameData, itemId));
}

/** Recipe-scroll item ids of the guaranteed backpack batch. */
function backpackBlueprintItemIds(gameData: GameData): Set<string> {
  return new Set(
    gameData.items.items
      .filter((item) => {
        if (item.type !== 'recipe') return false;
        const recipeId = typeof item.recipeId === 'string' ? item.recipeId : '';
        return BACKPACK_RECIPE_IDS.has(recipeId);
      })
      .map((item) => item.id),
  );
}

/** Item tier of the output weapon/armor, not the scroll row (which has no level). */
export function officeBlueprintTier(gameData: GameData, itemId: string): number {
  const scroll = gameData.items.items.find((item) => item.id === itemId);
  const recipeId =
    scroll && scroll.type === 'recipe' && typeof scroll.recipeId === 'string'
      ? scroll.recipeId
      : undefined;
  const recipe = recipeId
    ? gameData.recipes.recipes.find((entry) => entry.id === recipeId)
    : undefined;
  const output = recipe
    ? gameData.items.items.find((entry) => entry.id === recipe.output.itemId)
    : undefined;
  const tier =
    output && 'level' in output && typeof output.level === 'number'
      ? output.level
      : 1;
  return Math.max(1, Math.min(8, tier));
}

/** One-use scrolls the faction bases and the Integral lab do not sell. */
export function officeBlueprintPool(gameData: GameData): string[] {
  const labIds = labBlueprintItemIds(gameData);
  const libraryIds = libraryBlueprintItemIds(gameData);
  return gameData.items.items
    .filter((item) => {
      if (item.type !== 'recipe') return false;
      // v1.99.5: the duffel bag is a free starter/quest reward, its scroll has
      // no business in the office stock.
      if (item.recipeId === 'craft_duffel_bag') return false;
      if (labIds.has(item.id) || item.tags.includes('lab')) return false;
      if (libraryIds.has(item.id) || item.tags.includes('library')) return false;
      return !item.tags.some((tag) => tag.startsWith('faction:'));
    })
    .map((item) => item.id);
}

function rowToOffer(row: Row): OfficeBlueprint {
  return {
    id: row.id,
    officeLocationId: row.office_location_id,
    itemId: row.item_id,
    priceMoney: row.price_money,
    priceTokens: row.price_tokens,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

function sample(pool: string[], count: number, rng: () => number): string[] {
  const copy = [...pool];
  const picked: string[] = [];
  while (picked.length < count && copy.length > 0) {
    const index = Math.min(copy.length - 1, Math.floor(rng() * copy.length));
    picked.push(copy.splice(index, 1)[0]);
  }
  return picked;
}

/**
 * Returns the current batch for one office, restocking it lazily when the old
 * batch expired. Deletes the previous batch first by design.
 */
export function ensureOfficeBlueprints(
  db: Database.Database,
  gameData: GameData,
  officeLocationId: string,
  options: { now?: number; rng?: () => number } = {},
): OfficeBlueprint[] {
  const now = options.now ?? Date.now();
  const rng = options.rng ?? Math.random;
  const rows = db
    .prepare(
      `SELECT id, office_location_id, item_id, price_money, price_tokens,
              created_at, expires_at
       FROM office_blueprints WHERE office_location_id = ? ORDER BY id`,
    )
    .all(officeLocationId) as Row[];
  const labIds = labBlueprintItemIds(gameData);
  const staleLab = rows.filter((row) => labIds.has(row.item_id));
  if (staleLab.length > 0) {
    const remove = db.prepare('DELETE FROM office_blueprints WHERE id = ?');
    const clean = db.transaction(() => {
      for (const row of staleLab) remove.run(row.id);
    });
    clean();
  }
  const live = rows
    .filter((row) => !labIds.has(row.item_id))
    .filter((row) => Date.parse(row.expires_at) > now);
  if (live.length > 0) return live.map(rowToOffer);

  const pool = officeBlueprintPool(gameData);
  if (pool.length === 0) return [];
  const minCount = Math.min(OFFICE_BLUEPRINT_MIN_COUNT, pool.length);
  const maxCount = Math.min(OFFICE_BLUEPRINT_MAX_COUNT, pool.length);
  const count = minCount + Math.floor(rng() * (maxCount - minCount + 1));
  const minutes =
    OFFICE_BLUEPRINT_MIN_MINUTES +
    Math.floor(rng() * (OFFICE_BLUEPRINT_MAX_MINUTES - OFFICE_BLUEPRINT_MIN_MINUTES + 1));
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + minutes * 60_000).toISOString();
  const insert = db.prepare(
    `INSERT INTO office_blueprints
       (office_location_id, item_id, price_money, price_tokens, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const created = db.transaction(() => {
    db.prepare('DELETE FROM office_blueprints WHERE office_location_id = ?').run(
      officeLocationId,
    );
    // v1.99.5: every batch carries all backpack blueprints (user-priced) plus
    // the usual random sample, which excludes them.
    const backpackIds = backpackBlueprintItemIds(gameData);
    const randomPool = pool.filter((itemId) => !backpackIds.has(itemId));
    const guaranteed = [...backpackIds].filter((itemId) => !labIds.has(itemId));
    const items = [...guaranteed, ...sample(randomPool, count, rng)];
    return items.map((itemId) => {
      const prices = officeBlueprintPriceFor(gameData, itemId);
      const info = insert.run(
        officeLocationId,
        itemId,
        prices.money,
        prices.tokens,
        createdAt,
        expiresAt,
      );
      return {
        id: Number(info.lastInsertRowid),
        officeLocationId,
        itemId,
        priceMoney: prices.money,
        priceTokens: prices.tokens,
        createdAt,
        expiresAt,
      } satisfies OfficeBlueprint;
    });
  })();
  return created;
}

export function listOfficeBlueprints(
  db: Database.Database,
  gameData: GameData,
  officeLocationId: string,
  options: { now?: number; rng?: () => number } = {},
): OfficeBlueprint[] {
  return ensureOfficeBlueprints(db, gameData, officeLocationId, options);
}

export function buyOfficeBlueprint(
  db: Database.Database,
  gameData: GameData,
  offerId: number,
): { ok: true; offer: OfficeBlueprint; money: number; tokens: number } | { ok: false; error: OfficeBlueprintError } {
  const character = getCharacter(db);
  if (!character) return { ok: false, error: 'not_at_office' };
  if (!isMissionOffice(gameData, character.location_id)) {
    return { ok: false, error: 'not_at_office' };
  }
  const row = db
    .prepare(
      `SELECT id, office_location_id, item_id, price_money, price_tokens,
              created_at, expires_at
       FROM office_blueprints WHERE id = ? AND office_location_id = ?`,
    )
    .get(offerId, character.location_id) as Row | undefined;
  if (!row) return { ok: false, error: 'not_found' };
  if (Date.parse(row.expires_at) <= Date.now()) {
    db.prepare('DELETE FROM office_blueprints WHERE id = ?').run(row.id);
    return { ok: false, error: 'not_found' };
  }
  const offer = rowToOffer(row);
  // v0.86: the blueprint price is paid in both currencies at once. Re-check
  // both inside the transaction so a failed token spend cannot keep money.
  if (character.money < offer.priceMoney) return { ok: false, error: 'not_enough_money' };
  if (getMissionTokens(db) < offer.priceTokens) {
    return { ok: false, error: 'not_enough_tokens' };
  }
  const fit = canFitEntries(db, [{ itemId: offer.itemId, qty: 1 }], gameData.items.items);
  if (!fit.ok) return { ok: false, error: fit.error };

  return db.transaction(() => {
    const current = getCharacter(db);
    if (!current || current.money < offer.priceMoney) {
      return { ok: false, error: 'not_enough_money' } as const;
    }
    if (!spendMissionTokens(db, offer.priceTokens)) {
      return { ok: false, error: 'not_enough_tokens' } as const;
    }
    updateCharacter(db, { id: activeCharacterId(db), money: current.money - offer.priceMoney });
    addItem(db, offer.itemId, 1);
    db.prepare('DELETE FROM office_blueprints WHERE id = ?').run(offer.id);
    const fresh = getCharacter(db);
    return {
      ok: true,
      offer,
      money: fresh?.money ?? 0,
      tokens: getMissionTokens(db),
    } as const;
  })();
}
