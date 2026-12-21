// Stage 8: buy/sell logic. HTTP-free; the API layer maps errors to statuses.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Item } from '../../schemas/items';
import type { Shop } from '../../schemas/shops';
import { getCharacter, updateCharacter, type CharacterRow } from '../../db/character-repo';
import {
  addItem,
  addItemInstance,
  getInventory,
  getItemById,
  removeItem,
  type InventoryInstanceMeta,
  type InventoryRow,
} from '../../db/inventory-repo';
import {
  bestOrder,
  insertLot,
  listLots,
  takeFromLot,
  takeFromOrder,
} from '../../db/shop-lot-repo';
import { runWithCharacter } from '../../db/context';
import {
  getShop,
  getShopState,
  getPrice,
  getSellPrice,
  increaseInflation,
  needsRestock,
  restockIfNeeded,
  setShopStock,
  upsertShopState,
  type ShopStateRow,
} from '../../db/shop-repo';
import { getCharacterPerkBonuses } from '../entities/perk';
import { getCharacterProfessionBonuses } from '../entities/profession';
import { getCharacterStatsView } from '../entities/character-stats';
import { isItemBound } from '../items/bound';
import { factionIdOfTags } from '../entities/faction';
import { getMilitaryState } from '../entities/military';
import { getReputation } from '../../db/faction-repo';
import { getWorldEvent } from '../world/events';
import { effectiveControllerId } from '../world/control';
import { getFactionStrategy } from '../../db/strategy-repo';
import { ammoRoundCount } from '../items/ammo';
import { canFitEntries, isLastBackpack } from '../items/capacity';
import { getActiveActivityByTemplate } from '../../db/activity-repo';
import { vendorTypeMultiplier } from './vendor';
import {
  getOfferForPurchase,
  isVisibleBaseItem,
} from './shop-offers';
import { markOffer } from '../../db/shop-offer-repo';
import {
  applyCityProsperityStock,
  homeCitySellBonus,
  recordCitySale,
  recordCityShopDepletion,
  type CityContributionResult,
} from '../world/city-prosperity';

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

/**
 * A faction shop does not shelve its whole armory at once. Tier 1-2 is always
 * present; tier 3-5 gets a rotating ~35% subset (two units for 3-4); tier 6
 * gets two rotating models; tier 7-8 is event-only stock.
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
  const apply = db.transaction(() => {
    for (const state of states) {
      const item = gameData.items.items.find((entry) => entry.id === state.itemId);
      if (!item) continue;
      if (
        item.type !== 'weapon' &&
        item.type !== 'armor' &&
        item.type !== 'backpack'
      ) {
        continue;
      }
      // v1.51: only basic resources/ingredients stay on the NPC shelf. Any
      // legacy gear row is zeroed on the NPC side; player lots survive.
      if (!isVisibleBaseItem(gameData, shop, item)) {
        setShopStock(db, shop.id, item.id, state.playerStock, state.playerStock);
      }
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

/**
 * v0.49: a faction that runs out of supplies cannot keep every shelf full.
 * Applied only on a restock, so the effect is stable for the whole 15-minute
 * window and player/AI lots are untouched.
 */
function applyStrategicStock(
  db: Database.Database,
  gameData: GameData,
  shop: Shop,
): void {
  const location = gameData.world.locations.find((entry) => entry.id === shop.locationId);
  const controllerId = location ? effectiveControllerId(db, location) : null;
  const controller = controllerId ? getFactionStrategy(db, controllerId) : null;
  if (!controller || controller.supplies >= 30) return;
  const mult = controller.supplies < 10 ? 0.5 : 0.8;
  const rows = getShopState(db, shop.id);
  const apply = db.transaction(() => {
    for (const row of rows) {
      const npc = Math.max(0, row.stock - row.playerStock);
      const stock = Math.floor(npc * mult) + row.playerStock;
      setShopStock(db, shop.id, row.itemId, stock, row.playerStock);
    }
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
  applyCityProsperityStock(db, { world: gameData.world, items: { version: '', items: gameData.items.items } }, shop, now, restocked);
  if (restocked) applyStrategicStock(db, gameData, shop);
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
  // Faction control is a reputation discount/markup: max positive standing
  // (+40) = 15% cheaper, min (-100) = 15% more expensive. v0.47: the strategic
  // controller overrides the static world.json owner, so a captured city
  // changes prices locally.
  const controllerId = location ? effectiveControllerId(db, location) : null;
  const controller = controllerId ? getFactionStrategy(db, controllerId) : null;
  // v0.49: strategic shortages raise local prices. Surplus does not discount
  // (the base price is already the peaceful-market price), so early saves are
  // unchanged while a drained faction visibly raises costs.
  const strategicMult =
    controller && controller.supplies < 30
      ? controller.supplies < 10
        ? 1.2
        : 1.1
      : 1;
  const factionMult = controllerId
    ? Math.min(
        1.15,
        Math.max(0.85, 1 - getReputation(db, controllerId) * (0.15 / 40)),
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
      (worldEvent?.event.shopPriceMult ?? 1) *
      factionMult *
      strategicMult *
      importMult *
      rankMult,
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
 * Cheapest shelf price for an item across every shop, using the current
 * character's modifiers and each location's event. Used as a no-arbitrage cap
 * for direct trades and AI standing orders.
 */
export function minimumShopBuyPrice(
  db: Database.Database,
  gameData: GameData,
  item: Item,
): number {
  let minimum = Number.POSITIVE_INFINITY;
  for (const shop of gameData.shops.shops) {
    const context = getShopBuyContext(db, gameData, shop);
    const price = getShopBuyPrice(shop, item, undefined, context);
    if (price < minimum) minimum = price;
  }
  return Number.isFinite(minimum) ? minimum : item.price;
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

function requirementsMet(
  character: CharacterRow,
  item: Item,
  effectiveStats?: Partial<Record<'str' | 'agi' | 'int' | 'end' | 'per' | 'intel', number>>,
): boolean {
  const req = item.requirements as Record<string, number | string | undefined>;
  for (const key of ['level', 'str', 'agi', 'int', 'end', 'per', 'intel']) {
    const need = req[key];
    if (typeof need !== 'number') continue;
    const raw = (character as unknown as Record<string, number>)[key];
    const have =
      key === 'level'
        ? raw
        : (effectiveStats?.[key as 'str' | 'agi' | 'int' | 'end' | 'per' | 'intel'] ?? raw);
    if (have < need) return false;
  }
  if (typeof req.profession === 'string' && character.profession !== req.profession) {
    return false;
  }
  return true;
}

export function canBuy(
  character: CharacterRow,
  item: Item,
  shopState: ShopStateRow,
  price: number,
  effectiveStats?: Partial<Record<'str' | 'agi' | 'int' | 'end' | 'per' | 'intel', number>>,
): { ok: true } | { ok: false; reason: 'not_enough_money' | 'out_of_stock' | 'requirements_not_met' } {
  if (shopState.stock <= 0) return { ok: false, reason: 'out_of_stock' };
  if (character.money < price) return { ok: false, reason: 'not_enough_money' };
  if (!requirementsMet(character, item, effectiveStats)) {
    return { ok: false, reason: 'requirements_not_met' };
  }
  return { ok: true };
}

function uniqueItem(item: Item): boolean {
  return item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack';
}

/** Instance fields that must survive a market transfer instead of being reset. */
function instanceMetaForRow(
  row: InventoryRow,
  item: Item,
  rounds: number,
): InventoryInstanceMeta | null {
  const meta: InventoryInstanceMeta = {
    durability: row.durability,
    durabilityMax: row.durabilityMax,
    upgradeAccuracy: row.upgradeAccuracy,
    upgradeMagazine: row.upgradeMagazine,
    upgradeRange: row.upgradeRange,
    upgradeDamage: row.upgradeDamage,
    rounds,
    quality: row.quality,
  };
  const relevant = uniqueItem(item) || item.type === 'ammo';
  if (!relevant) return null;
  const hasMeta =
    meta.durability !== null ||
    meta.durabilityMax !== null ||
    (meta.upgradeAccuracy ?? 0) > 0 ||
    (meta.upgradeMagazine ?? 0) > 0 ||
    (meta.upgradeRange ?? 0) > 0 ||
    (meta.upgradeDamage ?? 0) > 0 ||
    (meta.rounds ?? 0) > 0 ||
    meta.quality !== 'common';
  return hasMeta ? meta : null;
}

function parseLotMeta(metaJson: string | null | undefined): InventoryInstanceMeta | null {
  if (!metaJson) return null;
  try {
    const parsed = JSON.parse(metaJson) as InventoryInstanceMeta;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function transferInstanceToBuyer(
  db: Database.Database,
  item: Item,
  meta: InventoryInstanceMeta | null,
  characterId: number,
  quests: GameData['quests']['quests'],
): void {
  runWithCharacter(characterId, () => {
    if (meta) {
      addItemInstance(db, item.id, 1, meta, quests);
    } else {
      addItem(db, item.id, 1, null, quests, uniqueItem(item));
    }
  });
}

export type BuyResult =
  | {
      ok: true;
      character: CharacterRow;
      inventory: InventoryRow[];
      shopState: ShopStateRow[];
      total: number;
    }
  | { ok: false; error: BuyError };

export function buyItem(
  db: Database.Database,
  gameData: GameData,
  shopId: string,
  itemId: string,
  qty = 1,
): BuyResult {
  const shop = getShop(gameData, shopId);
  const item = getItemById(gameData, itemId);
  if (!shop || !item) return { ok: false, error: 'not_found' };
  const character = getCharacter(db);
  if (!character) return { ok: false, error: 'no_character' };

  const offer = getOfferForPurchase(db, shopId, itemId);
  const states = prepareShopStock(db, gameData, shop);
  const state = states.find((s) => s.itemId === itemId);
  // v0.34: the counter is NPC stock plus player/AI lots. v0.86: a lot may be
  // the only supply of an item the shop never stocked, so it must be buyable
  // even without a shop.stock entry or a persisted shop_state row.
  const lots = listLots(db, shopId, itemId);
  const lotQty = lots.reduce((sum, lot) => sum + lot.qty, 0);
  const stocked = Boolean(shop.stock.find((s) => s.itemId === itemId));
  // v0.89: city prosperity adds extra resource rows to shop_state without
  // touching data/shops.json; those rows are valid NPC stock too.
  const stateStock = state?.stock ?? 0;
  if (!stocked && !offer && lotQty <= 0 && stateStock <= 0) {
    return { ok: false, error: 'out_of_stock' };
  }
  if (
    !isVisibleBaseItem(gameData, shop, item) &&
    !offer &&
    lotQty <= 0
  ) {
    return { ok: false, error: 'out_of_stock' };
  }
  if (offer && qty > 1) return { ok: false, error: 'out_of_stock' };
  const effectiveState =
    state ??
    (offer
      ? {
          itemId,
          stock: 1,
          playerStock: 0,
          sellerId: null,
          sellerName: null,
          inflation: 0,
          trend: 0,
          restockedAt: offer.createdAt,
        }
      : lotQty > 0
        ? {
            itemId,
            stock: 0,
            playerStock: 0,
            sellerId: null,
            sellerName: null,
            inflation: 0,
            trend: 0,
            restockedAt: '',
          }
        : undefined);
  if (!effectiveState) return { ok: false, error: 'not_found' };
  const factionId = factionIdOfTags(item.tags);
  const requiredRep = item.type === 'weapon' ? item.factionRep : 0;
  if (factionId && requiredRep > 0 && getReputation(db, factionId) < requiredRep) {
    return { ok: false, error: 'reputation_not_met' };
  }
  const priceContext = getShopBuyContext(db, gameData, shop);
  const npcPrice = getShopBuyPrice(shop, item, state, priceContext);
  const npcStock = offer ? 0 : (state?.stock ?? 0);

  // v0.34: buy the cheapest units first, lots and NPC stock together.
  const sources = [
    ...lots.map((lot) => ({
      kind: 'lot' as const,
      id: lot.id,
      price: lot.price,
      qty: lot.qty,
      metaJson: lot.metaJson ?? null,
    })),
    ...(npcStock > 0
      ? [{ kind: 'npc' as const, id: 0, price: npcPrice, qty: npcStock, metaJson: null }]
      : []),
    ...(offer
      ? [{ kind: 'offer' as const, id: offer.id, price: npcPrice, qty: 1, metaJson: null }]
      : []),
  ].sort((a, b) => a.price - b.price);

  let need = qty;
  let total = 0;
  let npcTake = 0;
  let offerTake = 0;
  const lotPlan: { id: number; qty: number; metaJson: string | null }[] = [];
  for (const source of sources) {
    if (need <= 0) break;
    const take = Math.min(need, source.qty);
    total += take * source.price;
    if (source.kind === 'lot') {
      lotPlan.push({ id: source.id, qty: take, metaJson: source.metaJson });
    } else if (source.kind === 'npc') {
      npcTake += take;
    } else {
      offerTake += take;
    }
    need -= take;
  }
  if (need > 0) return { ok: false, error: 'out_of_stock' };
  // Reuse the shared buy guard so stat/level requirements keep applying;
  // effective stats include equipped gear, armor sets and food buffs.
  const effectiveStats = getCharacterStatsView(db, character, gameData).stats;
  const check = canBuy(character, item, { ...effectiveState, stock: qty }, total, effectiveStats);
  if (!check.ok) return { ok: false, error: check.reason };

  const fit = canFitEntries(db, [{ itemId, qty }], gameData.items.items);
  if (!fit.ok) return { ok: false, error: fit.error };
  const apply = db.transaction(() => {
    updateCharacter(db, { id: character.id, money: character.money - total });
    const metaUnits: InventoryInstanceMeta[] = [];
    let plainQty = npcTake + offerTake;
    for (const plan of lotPlan) {
      const meta = parseLotMeta(plan.metaJson);
      if (meta) {
        for (let i = 0; i < plan.qty; i += 1) metaUnits.push(meta);
      } else {
        plainQty += plan.qty;
      }
    }
    if (plainQty > 0) {
      addItem(db, itemId, plainQty, null, gameData.quests.quests, uniqueItem(item));
    }
    for (const meta of metaUnits) {
      addItemInstance(db, itemId, 1, meta, gameData.quests.quests);
    }
    for (const plan of lotPlan) takeFromLot(db, plan.id, plan.qty);
    if (offer && offerTake > 0) markOffer(db, offer.id, 'sold');
    if (state && npcTake > 0) {
      setShopStock(db, shopId, itemId, Math.max(0, state.stock - npcTake), 0);
      increaseInflation(db, shopId, itemId, 0.5 * npcTake);
    }
  });
  apply();
  // v0.89: buying out the city's supplies starves the market.
  recordCityShopDepletion(
    db,
    { world: gameData.world, items: { version: '', items: gameData.items.items } },
    shop,
  );

  return {
    ok: true,
    character: getCharacter(db)!,
    inventory: getInventory(db),
    shopState: getShopState(db, shopId),
    total,
  };
}

export type SellResult =
  | {
      ok: true;
      character: CharacterRow;
      inventory: InventoryRow[];
      price: number;
      city?: CityContributionResult | null;
    }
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

  const row = getInventory(db).find((entry) => entry.id === inventoryId);
  if (!row) return { ok: false, error: 'not_found' };
  if (row.equippedSlot !== null) return { ok: false, error: 'not_sellable' };
  const item = getItemById(gameData, row.itemId);
  if (!item) return { ok: false, error: 'not_found' };
  if (isItemBound(row, item)) return { ok: false, error: 'bound' };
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

  // v0.51: selling must see the same shelf state as the catalog. Calling only
  // restockIfNeeded skipped ensureVisibleTrend, so a trend that landed on a
  // hidden high-tier row kept the displayed 70% and paid the base 50%.
  const states = prepareShopStock(db, gameData, shop);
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
  // v0.89: selling resources in the chosen home city pays 10% more, still
  // capped by the no-arbitrage buy price.
  const cityBonus = homeCitySellBonus(db, shop.locationId, item);
  const boostedPack = cityBonus === 1 ? packPrice : Math.round(packPrice * cityBonus);
  const safePackPrice = Math.min(boostedPack, buyPrice);
  const price =
    partialPack && roundsHeld !== null && item.type === 'ammo' && item.charges
      ? Math.max(1, Math.floor((safePackPrice * roundsHeld) / item.charges))
      : safePackPrice;

  // v0.34: a standing buy order beats the shelf when it pays at least as much.
  // v0.37-fix: a character buyer must actually have room for the goods. The
  // old code checked the SELLER's capacity and, when that failed, still paid
  // the contract price without consuming the order — the buyer could then
  // cancel the untouched order and refund money that had already been paid
  // out. A contract the buyer cannot receive now falls back to the shelf.
  const order = bestOrder(db, shopId, item.id, character.id);
  const buyerHasRoom =
    !order ||
    order.buyerCharacterId === null ||
    runWithCharacter(order.buyerCharacterId, () =>
      canFitEntries(db, [{ itemId: item.id, qty: 1 }], gameData.items.items).ok,
    );
  const contract = order && !partialPack && order.price >= price && buyerHasRoom ? order : null;
  const payout = contract ? contract.price : price;
  const soldRounds =
    item.type === 'ammo' && row.qty === 1 ? row.rounds : 0;
  const soldMeta = instanceMetaForRow(row, item, soldRounds);
  const lotPrice =
    partialPack && roundsHeld !== null && item.type === 'ammo' && item.charges
      ? Math.max(1, Math.floor((buyPrice * roundsHeld) / item.charges))
      : buyPrice;

  const apply = db.transaction(() => {
    // A whole pack is one unit; a partial pack is the only row left, so sell
    // the row itself to avoid leaving orphaned loose rounds behind.
    removeItem(db, inventoryId, partialPack ? row.qty : 1);
    updateCharacter(db, { id: character.id, money: character.money + payout });
    if (contract) {
      // The buyer receives the goods. An AI buyer is abstract; a character
      // buyer gets the seller's exact instance (condition, upgrades, quality,
      // partial ammo rounds) in their own context.
      if (contract.buyerCharacterId !== null) {
        transferInstanceToBuyer(
          db,
          item,
          soldMeta,
          contract.buyerCharacterId,
          gameData.quests.quests,
        );
        takeFromOrder(db, contract.id, 1);
      } else {
        takeFromOrder(db, contract.id, 1);
      }
    } else {
      // No order: the goods go on the shelf as a priced lot.
      insertLot(db, {
        shopId,
        itemId: item.id,
        sellerId: character.id,
        sellerName: character.name,
        qty: 1,
        price: lotPrice,
        metaJson: soldMeta ? JSON.stringify(soldMeta) : null,
      });
    }
    db.prepare(
      `UPDATE shop_state SET inflation = MAX(0, inflation - 0.5)
       WHERE shop_id = ? AND item_id = ?`,
    ).run(shopId, item.id);
  });
  apply();
  // v0.89: every sale feeds the city's prosperity and the seller's graph.
  const city = recordCitySale(
    db,
    { world: gameData.world, items: { version: '', items: gameData.items.items } },
    shop.locationId,
    item,
    payout,
  );

  // The seller sees what was actually paid (a contract can beat the shelf).
  return { ok: true, character: getCharacter(db)!, inventory: getInventory(db), price: payout, city };
}
