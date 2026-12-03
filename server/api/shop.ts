// Stage 8: shop REST API — catalog with live prices, buy and sell.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getShop, type ShopStateRow } from '../db/shop-repo';
import {
  buyItem,
  getShopBuyContext,
  getShopBuyPrice,
  getShopImportInfo,
  getShopSellContext,
  getShopSellPrice,
  prepareShopStock,
  sellItem,
} from '../game/economy/shop';
import { factionIdOfTags, getFactionStates } from '../game/entities/faction';
import type { Shop } from '../schemas/shops';

// Serializes the shop for the client: base catalog merged with live state.
function serializeShop(app: FastifyInstance, shop: Shop, states: ShopStateRow[]) {
  const byItem = new Map(states.map((s) => [s.itemId, s]));
  const factionStates = getFactionStates(app.db);
  const reputation = new Map(factionStates.map((faction) => [faction.id, faction.reputation]));
  // v0.2-B1a: show the same buy price the purchase will actually charge.
  // v0.6-fix: the shared context includes perks, profession, world event and
  // faction control, so the catalog cannot drift from buyItem().
  const buyContext = getShopBuyContext(app.db, app.gameData, shop);
  const sellContext = getShopSellContext(app.db, app.gameData);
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
  return {
    id: shop.id,
    nameKey: shop.nameKey,
    locationId: shop.locationId,
    factions: factionStates,
    importEvent: getShopImportInfo(app.db, app.gameData, shop),
    military: {
      rank: buyContext.militaryRank,
      nameKey: buyContext.militaryNameKey,
      discountPercent: Math.round((1 - buyContext.rankMult) * 100),
    },
    sell: {
      baseMultiplier: sellContext.baseMultiplier,
      rates: sellRates,
    },
    items: shop.stock.map((entry) => {
      const item = app.gameData.items.items.find((i) => i.id === entry.itemId)!;
      const state = byItem.get(entry.itemId);
      const factionId = factionIdOfTags(item.tags);
      const requiredRep = item.type === 'weapon' ? item.factionRep : 0;
      const unlocked =
        !factionId ||
        requiredRep === 0 ||
        (reputation.get(factionId) ?? 0) >= requiredRep;
      return {
        itemId: item.id,
        nameKey: item.nameKey,
        type: item.type,
        icon: item.icon,
        ...(item.iconImage ? { iconImage: item.iconImage } : {}),
        rarity: item.rarity,
        tags: item.tags,
        factionId: factionId ?? null,
        requiredRep,
        unlocked,
        price: getShopBuyPrice(shop, item, state, buyContext),
        stock: state?.stock ?? 0,
        inflation: Math.round((state?.inflation ?? 0) * 10) / 10,
        trend: state?.trend === 1,
        requirements: item.requirements,
        // v0.5-fix: buyers must see what a gun eats before spending tags.
        ...(item.type === 'weapon'
          ? {
              ammoType: item.ammoType ?? null,
              charges: item.charges ?? null,
              damage: item.damage,
              burst: item.burst,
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
          ? { armor: item.armor, armorLevel: item.level, slot: item.slot }
          : {}),
        // Ammo is priced per pack; show how many rounds one purchase gives.
        ...(item.type === 'ammo' ? { packSize: item.charges ?? null } : {}),
      };
    }),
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
    return { shop: serializeShop(app, resolved.shop, states) };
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
      return {
        character: result.character,
        inventory: result.inventory,
        shop: serializeShop(app, resolved.shop, states),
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
      const body = (req.body ?? {}) as { inventoryId?: unknown };
      const inventoryId = Number(body.inventoryId);
      if (!Number.isInteger(inventoryId)) {
        return reply.status(400).send({ error: 'not_found' });
      }

      const result = sellItem(app.db, app.gameData, resolved.shop.id, inventoryId);
      if (!result.ok) {
        const status = result.error === 'not_found' ? 404 : 400;
        return reply.status(status).send({ error: result.error });
      }
      const states = prepareShopStock(app.db, app.gameData, resolved.shop);
      return {
        character: result.character,
        inventory: result.inventory,
        shop: serializeShop(app, resolved.shop, states),
        price: result.price,
      };
    },
  );
}
