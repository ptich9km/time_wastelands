// Stage 8: shop REST API — catalog with live prices, buy and sell.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getShop, type ShopStateRow } from '../db/shop-repo';
import {
  buyItem,
  getShopBuyContext,
  getShopBuyPrice,
  type ShopBuyContext,
  getShopImportInfo,
  getShopSellContext,
  getShopSellPrice,
  prepareShopStock,
  sellItem,
} from '../game/economy/shop';
import { factionIdOfTags, getFactionStates } from '../game/entities/faction';
import {
  ensureShopOffers,
  isVisibleBaseItem,
} from '../game/economy/shop-offers';
import type { ShopOfferRow } from '../db/shop-offer-repo';
import {
  getOrder,
  insertOrder,
  listLots,
  listOrders,
  lotSummary,
  removeOrder,
} from '../db/shop-lot-repo';
import { updateCharacter } from '../db/character-repo';
import type { Shop } from '../schemas/shops';
import { shopCitySummary } from '../game/world/city-prosperity';

function serializeItem(
  app: FastifyInstance,
  shop: Shop,
  itemId: string,
  state: ShopStateRow | undefined,
  offer: ShopOfferRow | undefined,
  reputation: Map<string, number>,
  buyContext: ShopBuyContext,
  lots?: {
    qty: number;
    bestPrice: number;
    sellers: number;
    sellerName: string | null;
    tiers: { price: number; qty: number }[];
  },
) {
  const item = app.gameData.items.items.find((i) => i.id === itemId);
  if (!item) return null;
  const factionId = factionIdOfTags(item.tags);
  const requiredRep = item.type === 'weapon' ? item.factionRep : 0;
  const unlocked =
    !factionId ||
    requiredRep === 0 ||
    (reputation.get(factionId) ?? 0) >= requiredRep;
  // v1.63: the displayed price must be the cheapest source the buyer can
  // actually pay for. NPC stock only counts when the NPC shelf really has the
  // item; previously a lot-only item could advertise a theoretical discounted
  // NPC price while buyItem() charged the lot price.
  const npcPrice = getShopBuyPrice(shop, item, state, buyContext);
  const visibleNpcStock = offer
    ? 1
    : (state?.stock ?? 0) > 0 && isVisibleBaseItem(app.gameData, shop, item)
      ? (state?.stock ?? 0)
      : 0;
  const lotQty = lots?.qty ?? 0;
  const lotAvailable = lotQty > 0;
  const npcAvailable = visibleNpcStock > 0;
  const availablePrices = [
    ...(npcAvailable ? [npcPrice] : []),
    ...(lotAvailable && lots ? [lots.bestPrice] : []),
  ];
  const cheapestPrice = availablePrices.length > 0 ? Math.min(...availablePrices) : npcPrice;
  const cheapestIsLot = Boolean(
    lotAvailable && lots && (!npcAvailable || lots.bestPrice <= npcPrice),
  );
  /** @type {Array<{ price: number; qty: number }>} */
  const priceTiers = (lots?.tiers ?? []).map((tier) => ({ ...tier }));
  if (npcAvailable) {
    const npcQty = offer ? 1 : visibleNpcStock;
    const sameTier = priceTiers.find((tier) => tier.price === npcPrice);
    if (sameTier) sameTier.qty += npcQty;
    else priceTiers.push({ price: npcPrice, qty: npcQty });
  }
  priceTiers.sort((a, b) => a.price - b.price);
  return {
    itemId: item.id,
    nameKey: item.nameKey,
    // v1.99.5: tooltips in the shop show the flavor text too.
    ...(item.descriptionKey ? { descriptionKey: item.descriptionKey } : {}),
    type: item.type,
    icon: item.icon,
    ...(item.iconImage ? { iconImage: item.iconImage } : {}),
    rarity: item.rarity,
    basePrice: item.price,
    tags: item.tags,
    factionId: factionId ?? null,
    requiredRep,
    unlocked,
    price: cheapestPrice,
    priceTiers,
    stock: offer ? 1 : visibleNpcStock + lotQty,
    source: cheapestIsLot ? 'player' : 'shop',
    lotQty,
    lotSellers: lots?.sellers ?? 0,
    ...(cheapestIsLot && lots?.sellerName ? { sellerName: lots.sellerName } : {}),
    inflation: Math.round((state?.inflation ?? 0) * 10) / 10,
    trend: state?.trend === 1,
    ...(offer ? { eventOffer: true, expiresAt: offer.expiresAt } : {}),
    requirements: item.requirements,
    // v0.5-fix: buyers must see what a gun eats before spending tags.
    ...(item.type === 'weapon'
      ? {
          ammoType: item.ammoType ?? null,
          charges: item.charges ?? null,
          damage: item.damage,
          burst: item.burst,
          pellets: item.pellets ?? 1,
          apCost: item.apCost,
          range: item.range,
          weaponCategory: item.weaponCategory,
        }
      : {}),
    ...(item.type === 'throwable'
      ? {
          damage: item.damage,
          apCost: item.apCost,
          range: item.range,
          weaponCategory: item.weaponCategory,
        }
      : {}),
    ...(item.type === 'armor'
      ? {
          armor: item.armor,
          energyArmor: item.energyArmor,
          radiationProtection: item.radiationProtection,
          armorLevel: item.level,
          slot: item.slot,
        }
      : {}),
    ...(item.type === 'backpack'
      ? { backpack: item.backpack, level: item.level, slot: item.slot }
      : {}),
    // Ammo is priced per pack; show how many rounds one purchase gives.
    ...(item.type === 'ammo' ? { packSize: item.charges ?? null } : {}),
  };
}

// Serializes the shop for the client: base catalog merged with live state.
function serializeShop(
  app: FastifyInstance,
  shop: Shop,
  states: ShopStateRow[],
  offers: ShopOfferRow[],
) {
  const byItem = new Map(states.map((s) => [s.itemId, s]));
  const factionStates = getFactionStates(app.db);
  const reputation = new Map(factionStates.map((faction) => [faction.id, faction.reputation]));
  // v0.2-B1a: show the same buy price the purchase will actually charge.
  // v0.6-fix: the shared context includes perks, profession, world event and
  // faction control, so the catalog cannot drift from buyItem().
  const buyContext = getShopBuyContext(app.db, app.gameData, shop);
  const sellContext = getShopSellContext(app.db, app.gameData);
  const offerByItem = new Map(offers.map((offer) => [offer.itemId, offer]));
  // v0.34: player/AI lots with their own prices.
  const lotsByItem = lotSummary(app.db, shop.id);
  const firstLotSeller = new Map<string, string | null>();
  /** @type {Map<string, Array<{ price: number; qty: number }>>} */
  const lotTiersByItem = new Map();
  for (const lot of listLots(app.db, shop.id)) {
    if (!firstLotSeller.has(lot.itemId)) firstLotSeller.set(lot.itemId, lot.sellerName);
    /** @type {Array<{ price: number; qty: number }>} */
    const tiers = /** @type {any} */ (lotTiersByItem.get(lot.itemId) ?? []);
    /** @type {{ price: number; qty: number } | undefined} */
    let same = /** @type {{ price: number; qty: number } | null} */ (null);
    for (const tier of tiers) {
      if (tier.price === lot.price) {
        same = tier;
        break;
      }
    }
    if (same) same.qty += lot.qty;
    else tiers.push({ price: lot.price, qty: lot.qty });
    lotTiersByItem.set(lot.itemId, tiers);
  }
  const lotInfo = (itemId: string) => {
    const summary = lotsByItem.get(itemId);
    if (!summary) return undefined;
    return {
      ...summary,
      sellerName: firstLotSeller.get(itemId) ?? null,
      tiers: lotTiersByItem.get(itemId) ?? [],
    };
  };
  // Exact quotes for stocked items (stock saturation + trend + perks), and a
  // shared multiplier for loot the shop does not list. The sell tab must not
  // keep its own hard-coded 50/70% table.
  const sellRates = Object.fromEntries(
    shop.stock.map((entry) => {
      const item = app.gameData.items.items.find((i) => i.id === entry.itemId)!;
      return [
        entry.itemId,
        getShopSellPrice(shop, item, byItem.get(entry.itemId), sellContext),
      ];
    }),
  );
  // v0.31: the catalog is the NPC list plus any row a player created by
  // selling an item the shop never stocked.
  const catalogIds = [
    ...shop.stock.map((entry) => entry.itemId),
    ...states.map((state) => state.itemId),
    ...lotsByItem.keys(),
  ];
  const visibleIds = [...new Set(catalogIds)].filter((itemId) => {
    const item = app.gameData.items.items.find((i) => i.id === itemId);
    if (!item) return false;
    if (offerByItem.has(itemId)) return true;
    // Player supply (lots) is visible regardless of tier.
    if ((lotsByItem.get(itemId)?.qty ?? 0) > 0) return true;
    // The NPC counter seeds consumables, ammo, materials and tier 1 only.
    return isVisibleBaseItem(app.gameData, shop, item);
  });
  for (const offer of offers) {
    if (!visibleIds.includes(offer.itemId)) visibleIds.push(offer.itemId);
  }
  return {
    id: shop.id,
    nameKey: shop.nameKey,
    locationId: shop.locationId,
    starterWeaponId: shop.starterWeaponId ?? null,
    freeCity: app.gameData.world.locations.find((loc) => loc.id === shop.locationId)?.freeCity ?? false,
    factions: factionStates,
    importEvent: getShopImportInfo(app.db, app.gameData, shop),
    military: {
      rank: buyContext.militaryRank,
      nameKey: buyContext.militaryNameKey,
      discountPercent: Math.round((1 - buyContext.rankMult) * 100),
    },
    sell: {
      baseMultiplier: sellContext.baseMultiplier,
      weaponMultiplier: sellContext.weaponMultiplier,
      armorMultiplier: sellContext.armorMultiplier,
      rates: sellRates,
    },
    city: shopCitySummary(app.db, app.gameData, shop),
    items: visibleIds
      .map((itemId) =>
        serializeItem(
          app,
          shop,
          itemId,
          byItem.get(itemId),
          offerByItem.get(itemId),
          reputation,
          buyContext,
          lotInfo(itemId),
        ),
      )
      .filter((item): item is NonNullable<typeof item> => Boolean(item)),
  };
}

// Shared guard: shop exists and the character stands in its city.
function resolveShop(
  app: FastifyInstance,
  shopId: string,
): { shop: Shop } | { status: number; error: string } {
  const shop = getShop(app.gameData, shopId);
  if (!shop) return { status: 404, error: 'not_found' };
  const character = getCharacter(app.db);
  if (!character) return { status: 404, error: 'no_character' };
  if (character.location_id !== shop.locationId) {
    return { status: 400, error: 'not_in_city' };
  }
  return { shop };
}

export async function shopRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: { shopId: string } }>('/api/shop/:shopId', async (req, reply) => {
    const resolved = resolveShop(app, req.params.shopId);
    if ('status' in resolved) {
      return reply.status(resolved.status).send({ error: resolved.error });
    }
    const states = prepareShopStock(app.db, app.gameData, resolved.shop);
    const offers = ensureShopOffers(app.db, app.gameData, resolved.shop);
    return { shop: serializeShop(app, resolved.shop, states, offers) };
  });

  app.post<{ Params: { shopId: string }; Body: unknown }>(
    '/api/shop/:shopId/buy',
    async (req, reply) => {
      const resolved = resolveShop(app, req.params.shopId);
      if ('status' in resolved) {
        return reply.status(resolved.status).send({ error: resolved.error });
      }
      const body = (req.body ?? {}) as { itemId?: unknown; qty?: unknown };
      const itemId = typeof body.itemId === 'string' ? body.itemId : '';
      const qty = Number.isInteger(body.qty) && (body.qty as number) >= 1 ? (body.qty as number) : 1;

      const result = buyItem(app.db, app.gameData, resolved.shop.id, itemId, qty);
      if (!result.ok) {
        const status = result.error === 'not_found' ? 404 : 400;
        return reply.status(status).send({ error: result.error });
      }
      const states = prepareShopStock(app.db, app.gameData, resolved.shop);
      const offers = ensureShopOffers(app.db, app.gameData, resolved.shop);
      return {
        character: result.character,
        inventory: result.inventory,
        shop: serializeShop(app, resolved.shop, states, offers),
        total: result.total,
      };
    },
  );

  app.post<{ Params: { shopId: string }; Body: unknown }>(
    '/api/shop/:shopId/sell',
    async (req, reply) => {
      const resolved = resolveShop(app, req.params.shopId);
      if ('status' in resolved) {
        return reply.status(resolved.status).send({ error: resolved.error });
      }
      const body = (req.body ?? {}) as { inventoryId?: unknown; qty?: unknown };
      const inventoryId = Number(body.inventoryId);
      if (!Number.isInteger(inventoryId)) {
        return reply.status(400).send({ error: 'not_found' });
      }
      const qty = body.qty === undefined ? 1 : Number(body.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 999) {
        return reply.status(400).send({ error: 'invalid_qty' });
      }
      const row = app.db
        .prepare('SELECT qty FROM inventory WHERE id = ?')
        .get(inventoryId) as { qty: number } | undefined;
      if (!row) return reply.status(404).send({ error: 'not_found' });
      if (qty > row.qty) return reply.status(400).send({ error: 'invalid_qty' });

      // v0.86: sell N units of a stack by repeating the atomic single-unit
      // sale; the response carries the total payout.
      let result: ReturnType<typeof sellItem> | undefined;
      let total = 0;
      for (let i = 0; i < qty; i += 1) {
        result = sellItem(app.db, app.gameData, resolved.shop.id, inventoryId);
        if (!result.ok) {
          const status = result.error === 'not_found' ? 404 : 400;
          return reply.status(status).send({ error: result.error });
        }
        total += result.price;
      }
      if (!result || !result.ok) return reply.status(400).send({ error: 'not_sellable' });
      const states = prepareShopStock(app.db, app.gameData, resolved.shop);
      const offers = ensureShopOffers(app.db, app.gameData, resolved.shop);
      return {
        character: result.character,
        inventory: result.inventory,
        shop: serializeShop(app, resolved.shop, states, offers),
        price: total,
        city: result.ok ? (result.city ?? null) : null,
      };
    },
  );

  // v0.34: every lot of one item, cheapest first. The catalog shows only the
  // best price; this is the "show all lots" expansion.
  app.get<{ Params: { shopId: string }; Querystring: { itemId?: string } }>(
    '/api/shop/:shopId/lots',
    async (req, reply) => {
      const resolved = resolveShop(app, req.params.shopId);
      if ('status' in resolved) {
        return reply.status(resolved.status).send({ error: resolved.error });
      }
      const itemId = typeof req.query.itemId === 'string' ? req.query.itemId : '';
      if (!itemId) return reply.status(400).send({ error: 'item_required' });
      return {
        itemId,
        lots: listLots(app.db, resolved.shop.id, itemId).map((lot) => ({
          id: lot.id,
          qty: lot.qty,
          price: lot.price,
          sellerName: lot.sellerName,
        })),
      };
    },
  );

  // v0.34: standing buy orders (contracts).
  app.get<{ Params: { shopId: string } }>(
    '/api/shop/:shopId/orders',
    async (req, reply) => {
      const resolved = resolveShop(app, req.params.shopId);
      if ('status' in resolved) {
        return reply.status(resolved.status).send({ error: resolved.error });
      }
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const names = new Map(
        (
          app.db.prepare('SELECT id, name FROM characters').all() as {
            id: number;
            name: string;
          }[]
        ).map((row) => [row.id, row.name]),
      );
      return {
        orders: listOrders(app.db, resolved.shop.id).map((order) => ({
          id: order.id,
          itemId: order.itemId,
          qty: order.qty,
          remaining: order.remaining,
          price: order.price,
          mine: order.buyerCharacterId === character.id,
          buyerName:
            order.buyerCharacterId !== null
              ? (names.get(order.buyerCharacterId) ?? null)
              : null,
          agent: order.buyerAgentId !== null,
        })),
      };
    },
  );

  app.post<{ Params: { shopId: string }; Body: unknown }>(
    '/api/shop/:shopId/orders',
    async (req, reply) => {
      const resolved = resolveShop(app, req.params.shopId);
      if ('status' in resolved) {
        return reply.status(resolved.status).send({ error: resolved.error });
      }
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const body = (req.body ?? {}) as { itemId?: unknown; qty?: unknown; price?: unknown };
      const itemId = typeof body.itemId === 'string' ? body.itemId : '';
      const qty = Number(body.qty);
      const price = Number(body.price);
      if (!app.gameData.items.items.some((item) => item.id === itemId)) {
        return reply.status(404).send({ error: 'not_found' });
      }
      if (!Number.isInteger(qty) || qty < 1 || qty > 999) {
        return reply.status(400).send({ error: 'invalid_qty' });
      }
      if (!Number.isInteger(price) || price < 1) {
        return reply.status(400).send({ error: 'invalid_price' });
      }
      const total = qty * price;
      if (character.money < total) {
        return reply.status(400).send({ error: 'not_enough_money' });
      }
      const id = db_transaction(app, () => {
        updateCharacter(app.db, { id: character.id, money: character.money - total });
        return insertOrder(app.db, {
          shopId: resolved.shop.id,
          itemId,
          buyerCharacterId: character.id,
          buyerAgentId: null,
          qty,
          remaining: qty,
          price,
        });
      });
      return { orderId: id, character: getCharacter(app.db) };
    },
  );

  app.delete<{ Params: { shopId: string; orderId: string } }>(
    '/api/shop/:shopId/orders/:orderId',
    async (req, reply) => {
      const resolved = resolveShop(app, req.params.shopId);
      if ('status' in resolved) {
        return reply.status(resolved.status).send({ error: resolved.error });
      }
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const orderId = Number(req.params.orderId);
      if (!Number.isInteger(orderId)) return reply.status(404).send({ error: 'not_found' });
      const order = getOrder(app.db, orderId);
      if (!order) return reply.status(404).send({ error: 'not_found' });
      if (order.buyerCharacterId !== character.id) {
        return reply.status(400).send({ error: 'not_owner' });
      }
      const removed = removeOrder(app.db, orderId)!;
      const refund = removed.remaining * removed.price;
      updateCharacter(app.db, { id: character.id, money: character.money + refund });
      return { character: getCharacter(app.db), refund };
    },
  );
}

// Small helper so the order creation stays atomic without importing the whole
// transaction helper from the repo layer.
function db_transaction<T>(app: FastifyInstance, fn: () => T): T {
  return app.db.transaction(fn)();
}
