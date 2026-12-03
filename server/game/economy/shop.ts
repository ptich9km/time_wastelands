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
  restockIfNeeded,
  upsertShopState,
  type ShopStateRow,
} from '../../db/shop-repo';
import { getCharacterPerkBonuses } from '../entities/perk';
import { getCharacterProfessionBonuses } from '../entities/profession';
import { factionIdOfTags } from '../entities/faction';
import { getReputation } from '../../db/faction-repo';
import { getWorldEvent } from '../world/events';
import { ammoRoundCount } from '../items/ammo';

function applyMult(price: number, mult: number): number {
  return Math.max(1, Math.round(price * mult));
}

export interface ShopBuyContext {
  perkBuyMult: number;
  professionBuyMult: number;
  eventFactionMult: number;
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
  // Faction control is a reputation discount/markup: +100 rep = 15% cheaper,
  // -100 rep = 15% more expensive.
  const factionMult = location?.controllingFaction
    ? Math.min(
        1.15,
        Math.max(0.85, 1 - getReputation(db, location.controllingFaction) * 0.0015),
      )
    : 1;
  return {
    perkBuyMult: perkBonuses.buyPriceMult,
    professionBuyMult: professionBonuses.buyPriceMult,
    eventFactionMult: (worldEvent?.event.shopPriceMult ?? 1) * factionMult,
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

export type BuyError =
  | 'not_found'
  | 'no_character'
  | 'out_of_stock'
  | 'not_enough_money'
  | 'requirements_not_met'
  | 'reputation_not_met';

export type SellError = 'not_found' | 'no_character' | 'not_sellable';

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
  if (!shop || !entry || !item) return { ok: false, error: 'not_found' };
  const character = getCharacter(db);
  if (!character) return { ok: false, error: 'no_character' };

  const states = restockIfNeeded(db, shop);
  const state = states.find((s) => s.itemId === itemId)!;
  const factionId = factionIdOfTags(item.tags);
  const requiredRep = item.type === 'weapon' ? item.factionRep : 0;
  if (factionId && requiredRep > 0 && getReputation(db, factionId) < requiredRep) {
    return { ok: false, error: 'reputation_not_met' };
  }
  const priceContext = getShopBuyContext(db, gameData, shop);
  const price = getShopBuyPrice(shop, item, state, priceContext);

  const check = canBuy(character, item, { ...state, stock: state.stock }, price * qty);
  if (!check.ok) return { ok: false, error: check.reason };
  if (state.stock < qty) return { ok: false, error: 'out_of_stock' };

  const total = price * qty;
  const apply = db.transaction(() => {
    updateCharacter(db, { id: character.id, money: character.money - total });
    addItem(
      db,
      itemId,
      qty,
      null,
      gameData.quests.quests,
      item.type === 'weapon' || item.type === 'armor',
    );
    upsertShopState(db, shopId, itemId, {
      stock: state.stock - qty,
      inflation: state.inflation,
      trend: state.trend,
      restockedAt: state.restockedAt,
    });
    increaseInflation(db, shopId, itemId, 0.5 * qty);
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
  const isTrend = states.find((s) => s.itemId === item.id)?.trend === 1;
  const perkBonuses = getCharacterPerkBonuses(db, gameData.perks.perks);
  const professionBonuses = getCharacterProfessionBonuses(
    db,
    gameData.professions.professions,
  );
  const packPrice = applyMult(
    applyMult(getSellPrice(item.price, isTrend), perkBonuses.sellPriceMult),
    professionBonuses.sellPriceMult,
  );
  // Hard no-arbitrage guard: a stacked discount (perks, profession, event,
  // faction control, shop multiplier) must never make buy < sell.
  const buyPrice = getShopBuyPrice(
    shop,
    item,
    states.find((entry) => entry.itemId === item.id),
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
  });
  apply();

  return { ok: true, character: getCharacter(db)!, inventory: getInventory(db), price };
}
