// Stage 8: buy/sell logic. HTTP-free; the API layer maps errors to statuses.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Item } from '../../schemas/items';
import type { Shop } from '../../schemas/shops';
import { getCharacter, updateCharacter, type CharacterRow } from '../../db/character-repo';
import { activeCharacterId } from '../../db/context';
import { addItem, getInventory, getItemById, removeItem, type InventoryRow } from '../../db/inventory-repo';
import {
  getShop,
  getShopState,
  getPrice,
  getSellPrice,
  increaseInflation,
  needsRestock,
  restockIfNeeded,
  upsertShopState,
  type ShopStateRow,
} from '../../db/shop-repo';
import { getCharacterPerkBonuses } from '../entities/perk';
import { getCharacterProfessionBonuses } from '../entities/profession';
import { factionIdOfTags } from '../entities/faction';
import { getMilitaryState } from '../entities/military';
import { getReputation } from '../../db/faction-repo';
import { getWorldEvent } from '../world/events';
import { ammoRoundCount } from '../items/ammo';
import { canFitEntries, isLastBackpack } from '../items/capacity';
import { getActiveActivityByTemplate } from '../../db/activity-repo';
import { vendorTypeMultiplier } from './vendor';
import {
  getOfferForPurchase,
  isEventOnlyItem,
  isVisibleBaseItem,
} from './shop-offers';
import { markOffer } from '../../db/shop-offer-repo';

function applyMult(price: number, mult: number): number {
  return Math.max(1, Math.round(price * mult));
}

export interface ShopBuyContext {
  perkBuyMult: number;
  professionBuyMult: number;
  eventFactionMult: number;
  militaryRank: number;
  militaryNameKey: string | null;
  rankMult: number;
}

export interface ShopSellContext {
  perkSellMult: number;
  professionSellMult: number;
  /** Rate for an item the shop does not stock (no saturation adjustment). */
  baseMultiplier: number;
  /** Weapon/armor share of the base multiplier (16% of `baseMultiplier`). */
  weaponMultiplier: number;
  armorMultiplier: number;
}

export interface ShopImportInfo {
  activityId: number;
  titleKey: string;
  descriptionKey: string;
  locationNameKey: string;
  discountPercent: number;
  stockBonus: number;
  expiresAt: string;
}

interface ActiveImport {
  activityId: number;
  titleKey: string;
  descriptionKey: string;
  locationNameKey: string;
  discountPercent: number;
  stockBonus: number;
  expiresAt: string;
  restockedAt: string;
}

/**
 * The import event is materialized as a regular server activity. The shop
 * reads its template for the discount and stock bonus, so the world panel and
 * the shop cannot disagree about whether a delivery is active.
 */
function findActiveImport(
  db: Database.Database,
  gameData: GameData,
  shop: Shop,
  now = Date.now(),
): ActiveImport | null {
  const activity = getActiveActivityByTemplate(
    db,
    'server_import',
    shop.locationId,
    new Date(now).toISOString(),
  );
  if (!activity) return null;
  const template = gameData.activities?.templates.find(
    (entry) => entry.id === activity.templateId,
  );
  if (!template?.shopImport) return null;
  const states = getShopState(db, shop.id);
  const location = gameData.world.locations.find(
    (entry) => entry.id === activity.locationId,
  );
  return {
    activityId: activity.id,
    titleKey: activity.titleKey,
    descriptionKey: activity.descriptionKey,
    locationNameKey: location?.nameKey ?? shop.nameKey,
    discountPercent: template.shopImport.discountPercent,
    stockBonus: template.shopImport.stockBonus,
    expiresAt: activity.expiresAt,
    restockedAt: states[0]?.restockedAt ?? '',
  };
}

export function getShopImportInfo(
  db: Database.Database,
  gameData: GameData,
  shop: Shop,
  now = Date.now(),
): ShopImportInfo | null {
  const active = findActiveImport(db, gameData, shop, now);
  if (!active) return null;
  return {
    activityId: active.activityId,
    titleKey: active.titleKey,
    descriptionKey: active.descriptionKey,
    locationNameKey: active.locationNameKey,
    discountPercent: active.discountPercent,
    stockBonus: active.stockBonus,
    expiresAt: active.expiresAt,
  };
}

/** Restocks first, then applies the delivery bonus once per restock window. */
function hashAssortment(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * A faction shop does not shelve its whole armory at once. Level 1-2 is always
 * present; level 3-5 gets a rotating ~35% subset (two units for 3-4); level 6
 * gets two rotating models; level 7-14 rotates at one unit; level 15+ is
 * event-only stock.
 *
 * This runs only when the restock window actually rolls. Running it on every
 * request would refill items a player just bought.
 */
function applyAssortment(
  db: Database.Database,
  gameData: GameData,
  shop: Shop,
): void {
  const states = getShopState(db, shop.id);
  if (states.length === 0) return;
  const stamp = states[0].restockedAt;
  const levelSix: ShopStateRow[] = [];
  const apply = db.transaction(() => {
    for (const state of states) {
      const item = gameData.items.items.find((entry) => entry.id === state.itemId);
      if (!item || (item.type !== 'weapon' && item.type !== 'armor')) continue;
      if (item.level <= 2) continue;
      if (item.level >= 15) {
        upsertShopState(db, shop.id, item.id, {
          stock: 0,
          inflation: state.inflation,
          trend: state.trend,
          restockedAt: state.restockedAt,
        });
        continue;
      }
      if (item.level === 6) {
        levelSix.push(state);
        continue;
      }
      const selected = hashAssortment(`${shop.id}:${stamp}:${item.id}`) % 100 < 35;
      upsertShopState(db, shop.id, item.id, {
        stock: selected ? (item.level <= 4 ? 2 : 1) : 0,
        inflation: state.inflation,
        trend: state.trend,
        restockedAt: state.restockedAt,
      });
    }
    const chosen = [...levelSix]
      .sort(
        (a, b) =>
          hashAssortment(`${shop.id}:${stamp}:${a.itemId}`) -
          hashAssortment(`${shop.id}:${stamp}:${b.itemId}`),
      )
      .slice(0, 2);
    for (const state of levelSix) {
      upsertShopState(db, shop.id, state.itemId, {
        stock: chosen.some((entry) => entry.itemId === state.itemId) ? 1 : 0,
        inflation: state.inflation,
        trend: state.trend,
        restockedAt: state.restockedAt,
      });
    }
  });
  apply();
}

/**
 * The restock trend is rolled over the whole stock table, including event-only
 * gear that the API hides. Move a hidden trend onto the first visible item so
 * the shop still shows exactly one discounted row in its level band.
 */
function ensureVisibleTrend(
  db: Database.Database,
  gameData: GameData,
  shop: Shop,
): void {
  const states = getShopState(db, shop.id);
  const visible = states.filter((state) => {
    const item = gameData.items.items.find((entry) => entry.id === state.itemId);
    return item ? isVisibleBaseItem(gameData, shop, item) && state.stock > 0 : false;
  });
  if (visible.length === 0 || visible.some((state) => state.trend === 1)) return;
  const chosen = visible[0];
  const apply = db.transaction(() => {
    db.prepare('UPDATE shop_state SET trend = 0 WHERE shop_id = ?').run(shop.id);
    db.prepare(
      'UPDATE shop_state SET trend = 1 WHERE shop_id = ? AND item_id = ?',
    ).run(shop.id, chosen.itemId);
  });
  apply();
}

export function prepareShopStock(
  db: Database.Database,
  gameData: GameData,
  shop: Shop,
  now = Date.now(),
): ShopStateRow[] {
  const restocked = needsRestock(db, shop, now);
  restockIfNeeded(db, shop, now);
  if (restocked) applyAssortment(db, gameData, shop);
  ensureImportStock(db, gameData, shop, now);
  ensureVisibleTrend(db, gameData, shop);
  return getShopState(db, shop.id);
}

export function ensureImportStock(
  db: Database.Database,
  gameData: GameData,
  shop: Shop,
  now = Date.now(),
): ShopStateRow[] {
  const states = getShopState(db, shop.id);
  const active = findActiveImport(db, gameData, shop, now);
  if (!active) return states;
  const key = `shop_import:${active.activityId}:${active.restockedAt}`;
  const applied = db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get(key) as { value: string } | undefined;
  if (applied) return states;

  const apply = db.transaction(() => {
    for (const entry of shop.stock) {
      const state = states.find((row) => row.itemId === entry.itemId);
      // Unselected (stock 0) and event-only rows are not on the counter; an
      // import must not quietly refill them.
      if (!state || state.stock <= 0) continue;
      upsertShopState(db, shop.id, entry.itemId, {
        stock: state.stock + active.stockBonus,
        inflation: state.inflation,
        trend: state.trend,
        restockedAt: state.restockedAt,
      });
    }
    db.prepare(
      'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)',
    ).run(key, String(active.activityId));
  });
  apply();
  return getShopState(db, shop.id);
}

/**
 * Resolves every modifier that affects a buy price once per shop request.
 * The catalog serializer and the purchase path must both use this context,
 * otherwise the displayed price and the charged price diverge.
 */
export function getShopBuyContext(
  db: Database.Database,
  gameData: GameData,
  shop: Shop,
): ShopBuyContext {
  const perkBonuses = getCharacterPerkBonuses(db, gameData.perks.perks);
  const professionBonuses = getCharacterProfessionBonuses(
    db,
    gameData.professions.professions,
  );
  const location = gameData.world.locations.find((entry) => entry.id === shop.locationId);
  const worldEvent = getWorldEvent(gameData.worldEvents, location);
  const activeImport = findActiveImport(db, gameData, shop);
  const importMult = activeImport
    ? 1 - activeImport.discountPercent / 100
    : 1;
  // Faction control is a reputation discount/markup: +100 rep = 15% cheaper,
  // -100 rep = 15% more expensive.
  const factionMult = location?.controllingFaction
    ? Math.min(
        1.15,
        Math.max(0.85, 1 - getReputation(db, location.controllingFaction) * 0.0015),
      )
    : 1;
  // v0.6 enlistment office: rank is an economic reward as well as a perk gate.
  // 2% per rank, capped at 10% (captain). It is folded into the shared
  // event/faction multiplier so the catalog and the charge stay identical.
  const militaryState = getMilitaryState(
    db,
    gameData.militaryRanks?.ranks ?? [],
  );
  const militaryRank = militaryState.rank?.rank ?? 0;
  const rankMult = 1 - Math.min(0.1, militaryRank * 0.02);
  return {
    perkBuyMult: perkBonuses.buyPriceMult,
    professionBuyMult: professionBonuses.buyPriceMult,
    eventFactionMult:
      (worldEvent?.event.shopPriceMult ?? 1) * factionMult * importMult * rankMult,
    militaryRank,
    militaryNameKey: militaryState.rank?.nameKey ?? null,
    rankMult,
  };
}

/** The single source of the buy price shown and charged by the shop. */
export function getShopBuyPrice(
  shop: Shop,
  item: Item,
  state: ShopStateRow | undefined,
  context: ShopBuyContext,
): number {
  return applyMult(
    applyMult(
      applyMult(
        getPrice(item.price, shop.multiplier, state?.inflation ?? 0),
        context.perkBuyMult,
      ),
      context.professionBuyMult,
    ),
    context.eventFactionMult,
  );
}

/**
 * Shared sell-side context. The client uses `baseMultiplier` for loot the shop
 * does not stock; stocked items are quoted exactly by `getShopSellPrice`.
 */
export function getShopSellContext(
  db: Database.Database,
  gameData: GameData,
): ShopSellContext {
  const perkBonuses = getCharacterPerkBonuses(db, gameData.perks.perks);
  const professionBonuses = getCharacterProfessionBonuses(
    db,
    gameData.professions.professions,
  );
  const baseMultiplier =
    0.5 * perkBonuses.sellPriceMult * professionBonuses.sellPriceMult;
  return {
    perkSellMult: perkBonuses.sellPriceMult,
    professionSellMult: professionBonuses.sellPriceMult,
    baseMultiplier,
    weaponMultiplier: baseMultiplier * 0.16,
    armorMultiplier: baseMultiplier * 0.16,
  };
}

export function getShopSellPrice(
  shop: Shop,
  item: Item,
  state: ShopStateRow | undefined,
  context: ShopSellContext,
): number {
  const entry = shop.stock.find((row) => row.itemId === item.id);
  const base = getSellPrice(
    item.price,
    state?.trend === 1,
    state?.stock ?? 0,
    entry?.baseQty ?? 0,
  );
  // Weapons/armor are not a currency: vendor base is 16% of their price, so
  // the effective normal sell rate is 8%, not 50%.
  const vendorBase = Math.floor(base * vendorTypeMultiplier(item));
  return applyMult(
    applyMult(vendorBase, context.perkSellMult),
    context.professionSellMult,
  );
}

export type BuyError =
  | 'not_found'
  | 'no_character'
  | 'out_of_stock'
  | 'not_enough_money'
  | 'requirements_not_met'
  | 'reputation_not_met'
  | 'inventory_full'
  | 'needs_backpack';

export type SellError =
  | 'not_found'
  | 'no_character'
  | 'not_sellable'
  | 'bound'
  | 'last_backpack';

function requirementsMet(character: CharacterRow, item: Item): boolean {
  const req = item.requirements as Record<string, number | undefined>;
  for (const key of ['level', 'str', 'agi', 'int', 'end', 'per', 'intel']) {
    const need = req[key];
    if (need === undefined) continue;
    const have = (character as unknown as Record<string, number>)[key];
    if (have < need) return false;
  }
  return true;
}

export function canBuy(
  character: CharacterRow,
  item: Item,
  shopState: ShopStateRow,
  price: number,
): { ok: true } | { ok: false; reason: 'not_enough_money' | 'out_of_stock' | 'requirements_not_met' } {
  if (shopState.stock <= 0) return { ok: false, reason: 'out_of_stock' };
  if (character.money < price) return { ok: false, reason: 'not_enough_money' };
  if (!requirementsMet(character, item)) return { ok: false, reason: 'requirements_not_met' };
  return { ok: true };
}

export type BuyResult =
  | { ok: true; character: CharacterRow; inventory: InventoryRow[]; shopState: ShopStateRow[] }
  | { ok: false; error: BuyError };

export function buyItem(
  db: Database.Database,
  gameData: GameData,
  shopId: string,
  itemId: string,
  qty = 1,
): BuyResult {
  const shop = getShop(gameData, shopId);
  const entry = shop?.stock.find((s) => s.itemId === itemId);
  const item = getItemById(gameData, itemId);
  if (!shop || !item || !entry) return { ok: false, error: 'not_found' };
  const character = getCharacter(db);
  if (!character) return { ok: false, error: 'no_character' };

  const offer = getOfferForPurchase(db, shopId, itemId);
  if (
    (isEventOnlyItem(item) || !isVisibleBaseItem(gameData, shop, item)) &&
    !offer
  ) {
    return { ok: false, error: 'out_of_stock' };
  }
  if (offer && qty > 1) return { ok: false, error: 'out_of_stock' };

  const states = prepareShopStock(db, gameData, shop);
  const state = states.find((s) => s.itemId === itemId);
  const effectiveState =
    state ??
    (offer
      ? {
          itemId,
          stock: 1,
          inflation: 0,
          trend: 0,
          restockedAt: offer.createdAt,
        }
      : undefined);
  if (!effectiveState) return { ok: false, error: 'not_found' };
  const factionId = factionIdOfTags(item.tags);
  const requiredRep = item.type === 'weapon' ? item.factionRep : 0;
  if (factionId && requiredRep > 0 && getReputation(db, factionId) < requiredRep) {
    return { ok: false, error: 'reputation_not_met' };
  }
  const priceContext = getShopBuyContext(db, gameData, shop);
  const price = getShopBuyPrice(shop, item, state, priceContext);
  const stock = offer ? 1 : effectiveState.stock;

  const check = canBuy(character, item, { ...effectiveState, stock }, price * qty);
  if (!check.ok) return { ok: false, error: check.reason };
  if (stock < qty) return { ok: false, error: 'out_of_stock' };
  const fit = canFitEntries(db, [{ itemId, qty }], gameData.items.items);
  if (!fit.ok) return { ok: false, error: fit.error };

  const total = price * qty;
  const apply = db.transaction(() => {
    updateCharacter(db, { id: character.id, money: character.money - total });
    addItem(
      db,
      itemId,
      qty,
      null,
      gameData.quests.quests,
      item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack',
    );
    if (offer) {
      markOffer(db, offer.id, 'sold');
    } else if (state) {
      upsertShopState(db, shopId, itemId, {
        stock: state.stock - qty,
        inflation: state.inflation,
        trend: state.trend,
        restockedAt: state.restockedAt,
      });
      increaseInflation(db, shopId, itemId, 0.5 * qty);
    }
  });
  apply();

  return {
    ok: true,
    character: getCharacter(db)!,
    inventory: getInventory(db),
    shopState: getShopState(db, shopId),
  };
}

export type SellResult =
  | { ok: true; character: CharacterRow; inventory: InventoryRow[]; price: number }
  | { ok: false; error: SellError };

export function sellItem(
  db: Database.Database,
  gameData: GameData,
  shopId: string,
  inventoryId: number,
): SellResult {
  const shop = getShop(gameData, shopId);
  if (!shop) return { ok: false, error: 'not_found' };
  const character = getCharacter(db);
  if (!character) return { ok: false, error: 'no_character' };

  const row = db
    .prepare('SELECT id, item_id, qty, equipped_slot, rounds FROM inventory WHERE id = ? AND character_id = ?')
    .get(inventoryId, activeCharacterId(db)) as { id: number; item_id: string; qty: number; equipped_slot: string | null; rounds: number } | undefined;
  if (!row) return { ok: false, error: 'not_found' };
  if (row.equipped_slot !== null) return { ok: false, error: 'not_sellable' };
  const item = getItemById(gameData, row.item_id);
  if (!item) return { ok: false, error: 'not_found' };
  if (item.tags.includes('bound')) return { ok: false, error: 'bound' };
  // A spare backpack is ordinary loot, but the only one cannot be sold:
  // without it the hide/thread/rope chain soft-locks.
  if (isLastBackpack(db, gameData.items.items, inventoryId)) {
    return { ok: false, error: 'last_backpack' };
  }
  // A partially spent pack is sellable at a proportional price instead of
  // being silently stuck in the backpack forever.
  const roundsHeld =
    item.type === 'ammo' && item.charges
      ? ammoRoundCount({ qty: row.qty, rounds: row.rounds }, item.charges)
      : null;
  if (roundsHeld !== null && roundsHeld <= 0) {
    return { ok: false, error: 'not_sellable' };
  }
  const partialPack =
    roundsHeld !== null &&
    item.type === 'ammo' &&
    item.charges !== undefined &&
    roundsHeld < item.charges;

  const states = restockIfNeeded(db, shop);
  const state = states.find((entry) => entry.itemId === item.id);
  const packPrice = getShopSellPrice(
    shop,
    item,
    state,
    getShopSellContext(db, gameData),
  );
  // Hard no-arbitrage guard: a stacked discount (perks, profession, event,
  // faction control, shop multiplier) must never make buy < sell.
  const buyPrice = getShopBuyPrice(
    shop,
    item,
    state,
    getShopBuyContext(db, gameData, shop),
  );
  const safePackPrice = Math.min(packPrice, buyPrice);
  const price =
    partialPack && roundsHeld !== null && item.type === 'ammo' && item.charges
      ? Math.max(1, Math.floor((safePackPrice * roundsHeld) / item.charges))
      : safePackPrice;

  const apply = db.transaction(() => {
    // A whole pack is one unit; a partial pack is the only row left, so sell
    // the row itself to avoid leaving orphaned loose rounds behind.
    removeItem(db, inventoryId, partialPack ? row.qty : 1);
    updateCharacter(db, { id: character.id, money: character.money + price });
    // v0.6 economy: the shop keeps what it buys. Stock rises and purchase-led
    // inflation cools, so dumping the same loot repeatedly is less profitable.
    const shopEntry = shop.stock.find((entry) => entry.itemId === item.id);
    if (shopEntry && state) {
      upsertShopState(db, shopId, item.id, {
        stock: state.stock + 1,
        inflation: Math.max(0, state.inflation - 0.5),
        trend: state.trend,
        restockedAt: state.restockedAt,
      });
    }
  });
  apply();

  return { ok: true, character: getCharacter(db)!, inventory: getInventory(db), price };
}
