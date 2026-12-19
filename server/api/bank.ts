// v0.6-LAN3: city bank storage API.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getInventory, getItemById, } from '../db/inventory-repo';
import { depositInventoryItem, getBank, withdrawBankItem } from '../db/bank-repo';
import type { Item } from '../schemas/items';
import { normalizeQuality } from '../game/items/quality';
import { effectiveItemForDisplay } from '../game/items/display';
import { canFitEntries } from '../game/items/capacity';

function isCity(app: FastifyInstance): boolean {
  const character = getCharacter(app.db);
  if (!character) return false;
  const location = app.gameData.world.locations.find(
    (entry) => entry.id === character.location_id,
  );
  // v0.26: cities always bank; a trade post can run a bank via `bank: true`.
  return Boolean(location && (location.type === 'city' || location.bank));
}

function conditionOf(
  row: {
    durability: number | null;
    durabilityMax: number | null;
    upgradeAccuracy: number;
    upgradeMagazine: number;
    upgradeRange: number;
    upgradeDamage: number;
  },
  item: Item | undefined,
) {
  if (!item || (item.type !== 'weapon' && item.type !== 'armor')) return null;
  const max = row.durabilityMax ?? item.durability;
  return {
    current: row.durability ?? max,
    max,
    base: item.durability,
    accuracy: row.upgradeAccuracy,
    magazine: row.upgradeMagazine,
    range: row.upgradeRange,
    damage: row.upgradeDamage,
  };
}

function serializedBank(app: FastifyInstance) {
  return getBank(app.db).map((row) => {
    const item = getItemById(app.gameData, row.itemId) ?? null;
    const quality = normalizeQuality(row.quality);
    const condition = conditionOf(row, item ?? undefined);
    const shownItem = item
      ? effectiveItemForDisplay(
          item,
          condition ?? undefined,
          quality,
          app.gameData.battleConfig.itemCondition,
        )
      : null;
    return {
      bankId: row.id,
      itemId: row.itemId,
      qty: row.qty,
      quality,
      boundTo: row.boundTo,
      rounds: row.rounds,
      durability: row.durability,
      durabilityMax: row.durabilityMax,
      upgradeAccuracy: row.upgradeAccuracy,
      upgradeMagazine: row.upgradeMagazine,
      upgradeRange: row.upgradeRange,
      upgradeDamage: row.upgradeDamage,
      condition,
      item: shownItem,
      baseItem: item,
    };
  });
}

export async function bankRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/bank', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    if (!isCity(app)) return reply.status(400).send({ error: 'not_in_city' });
    return { bank: serializedBank(app), character };
  });

  app.post<{ Body: unknown }>('/api/bank/deposit', async (req, reply) => {
    if (!isCity(app)) return reply.status(400).send({ error: 'not_in_city' });
    const body = (req.body ?? {}) as { inventoryId?: unknown; qty?: unknown };
    if (typeof body.inventoryId !== 'number') {
      return reply.status(400).send({ error: 'not_found' });
    }
    const row = getInventory(app.db).find((entry) => entry.id === body.inventoryId);
    const item = row ? getItemById(app.gameData, row.itemId) : undefined;
    const qty = body.qty === undefined ? undefined : Number(body.qty);
    const result = depositInventoryItem(
      app.db,
      body.inventoryId,
      qty,
      item?.type === 'ammo' ? item.charges : 0,
      item !== undefined && item.type !== 'weapon' && item.type !== 'armor' && item.type !== 'backpack',
    );
    if (!result.ok) return reply.status(400).send({ error: result.error });
    return { bank: serializedBank(app), character: getCharacter(app.db) };
  });

  app.post<{ Body: unknown }>('/api/bank/withdraw', async (req, reply) => {
    if (!isCity(app)) return reply.status(400).send({ error: 'not_in_city' });
    const body = (req.body ?? {}) as { bankId?: unknown; qty?: unknown };
    if (typeof body.bankId !== 'number') {
      return reply.status(400).send({ error: 'not_found' });
    }
    const row = getBank(app.db).find((entry) => entry.id === body.bankId);
    const item = row ? getItemById(app.gameData, row.itemId) : undefined;
    const qty = body.qty === undefined ? undefined : Number(body.qty);
    if (row) {
      const fit = canFitEntries(
        app.db,
        [{ itemId: row.itemId, qty: qty ?? row.qty, quality: normalizeQuality(row.quality) }],
        app.gameData.items.items,
      );
      if (!fit.ok) return reply.status(400).send({ error: fit.error });
    }
    const result = withdrawBankItem(
      app.db,
      body.bankId,
      qty,
      item?.type === 'ammo' ? item.charges : 0,
      item !== undefined && item.type !== 'weapon' && item.type !== 'armor' && item.type !== 'backpack',
    );
    if (!result.ok) return reply.status(400).send({ error: result.error });
    return { bank: serializedBank(app), character: getCharacter(app.db) };
  });
}
