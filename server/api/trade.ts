// v1.24: shared two-sided trade window over /ws/player. Both participants
// edit their side live over REST; every change is pushed as trade:update.

import type { FastifyInstance } from 'fastify';
import { activeCharacterId } from '../db/context';
import { runWithCharacter } from '../db/context';
import { getCharacter } from '../game/entities/character';
import { getActiveBattleForParticipant } from '../db/battle-repo';
import { getInventory } from '../db/inventory-repo';
import {
  createTradeSession,
  deleteTradeSession,
  executeTradeSession,
  findTradeSessionByCharacter,
  findTradeSide,
  getTradeSession,
  TRADE_SESSION_TTL_MS,
  validateTradeLines,
  validateTradeSession,
  type PlayerTradeSession,
  type TradeError,
  type TradeItemRequest,
} from '../game/world/player-trade';
import { isCharacterConnected, pushToCharacter } from '../ws/player';

function parseSelection(raw: unknown): TradeItemRequest[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return null;
  const out: TradeItemRequest[] = [];
  const seen = new Set<number>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') return null;
    const rec = entry as { inventoryId?: unknown; qty?: unknown };
    const inventoryId =
      typeof rec.inventoryId === 'number' ? rec.inventoryId : Number(rec.inventoryId);
    const qty = typeof rec.qty === 'number' ? rec.qty : Number(rec.qty);
    if (!Number.isInteger(inventoryId) || inventoryId <= 0) return null;
    if (!Number.isInteger(qty) || qty <= 0) return null;
    if (seen.has(inventoryId)) return null;
    seen.add(inventoryId);
    out.push({ inventoryId, qty });
  }
  return out;
}

function parseMoney(raw: unknown): number | null {
  if (raw === undefined || raw === null) return 0;
  const value = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(value) || value < 0) return null;
  return value;
}

function statusFor(error: TradeError): number {
  if (error === 'not_found') return 404;
  if (error === 'forbidden' || error === 'in_battle') return 403;
  if (error === 'already_trading' || error === 'inventory_full' || error === 'needs_backpack' || error === 'not_enough_money' || error === 'last_backpack') {
    return 409;
  }
  return 400;
}

export async function tradeRoutes(app: FastifyInstance): Promise<void> {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const itemDefs = () => app.gameData.items.items;

  const buildView = (session: PlayerTradeSession) => {
    const defs = new Map(itemDefs().map((item) => [item.id, item]));
    const sideView = (side: PlayerTradeSession['sides'][number]) => {
      const rows = runWithCharacter(side.characterId, () => getInventory(app.db));
      const rowById = new Map(rows.map((row) => [row.id, row]));
      return {
        characterId: side.characterId,
        name: side.name,
        money: side.money,
        ready: side.ready,
        items: side.items.map((entry) => {
          const row = rowById.get(entry.inventoryId);
          const itemId = row?.itemId ?? '';
          const def = defs.get(itemId);
          return {
            inventoryId: entry.inventoryId,
            itemId,
            qty: entry.qty,
            nameKey: def?.nameKey ?? itemId,
            iconImage: def?.iconImage ?? null,
          };
        }),
      };
    };
    return {
      id: session.id,
      sides: session.sides.map(sideView),
      expiresAt: new Date(session.expiresAt).toISOString(),
    };
  };

  const clearTimer = (tradeId: string) => {
    const timer = timers.get(tradeId);
    if (timer) clearTimeout(timer);
    timers.delete(tradeId);
  };

  const notifyResult = (
    session: PlayerTradeSession,
    status: 'accepted' | 'declined' | 'expired' | 'failed',
    reason?: string,
    byName?: string,
  ) => {
    const result = {
      tradeId: session.id,
      status,
      ...(reason ? { reason } : {}),
      ...(byName ? { byName } : {}),
    };
    for (const side of session.sides) {
      pushToCharacter(side.characterId, { type: 'trade:result', result });
    }
  };

  const broadcastSession = (session: PlayerTradeSession) => {
    const view = buildView(session);
    for (const side of session.sides) {
      pushToCharacter(side.characterId, { type: 'trade:update', session: view });
    }
    return view;
  };

  const scheduleExpiry = (session: PlayerTradeSession) => {
    clearTimer(session.id);
    const timer = setTimeout(() => {
      timers.delete(session.id);
      const expired = deleteTradeSession(session.id);
      if (expired) notifyResult(expired, 'expired');
    }, TRADE_SESSION_TTL_MS);
    timer.unref?.();
    timers.set(session.id, timer);
  };

  app.post<{ Body: unknown }>('/api/trade/open', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const senderId = activeCharacterId(app.db);
    const rawTarget = body.toCharacterId;
    const targetId =
      typeof rawTarget === 'number' ? rawTarget : Number(rawTarget);
    if (!Number.isInteger(targetId) || targetId <= 0 || !senderId || senderId === targetId) {
      return reply.code(400).send({ error: 'invalid_target' });
    }
    const sender = getCharacter(app.db, senderId);
    const target = getCharacter(app.db, targetId);
    if (!sender) return reply.code(409).send({ error: 'not_in_game' });
    if (!target) return reply.code(404).send({ error: 'not_found' });
    if (!isCharacterConnected(targetId)) {
      return reply.code(409).send({ error: 'target_offline' });
    }
    if (
      getActiveBattleForParticipant(app.db, senderId) ||
      getActiveBattleForParticipant(app.db, targetId)
    ) {
      return reply.code(409).send({ error: 'in_battle' });
    }
    if (
      findTradeSessionByCharacter(senderId) ||
      findTradeSessionByCharacter(targetId)
    ) {
      return reply.code(409).send({ error: 'already_trading' });
    }
    const session = createTradeSession(
      { characterId: senderId, name: sender.name },
      { characterId: targetId, name: target.name },
    );
    scheduleExpiry(session);
    const view = buildView(session);
    pushToCharacter(targetId, { type: 'trade:update', session: view });
    return { ok: true, session: view };
  });

  app.post<{ Params: { id: string }; Body: unknown }>(
    '/api/trade/:id/selection',
    async (req, reply) => {
      const session = getTradeSession(req.params.id);
      if (!session) return reply.code(404).send({ error: 'not_found' });
      const actorId = activeCharacterId(app.db);
      const side = actorId ? findTradeSide(session, actorId) : undefined;
      if (!actorId || !side) return reply.code(403).send({ error: 'forbidden' });
      const body = (req.body ?? {}) as Record<string, unknown>;
      const selection = parseSelection(body.items);
      if (!selection) return reply.code(400).send({ error: 'invalid_items' });
      const money = parseMoney(body.money);
      if (money === null) return reply.code(400).send({ error: 'invalid_money' });
      const actor = getCharacter(app.db, actorId);
      if (!actor) return reply.code(404).send({ error: 'not_found' });
      if (actor.money < money) {
        return reply.code(409).send({ error: 'not_enough_money' });
      }
      const checked = validateTradeLines(app.db, actorId, selection, itemDefs());
      if (!checked.ok) {
        return reply.code(statusFor(checked.error)).send({ error: checked.error });
      }
      side.items = selection;
      side.money = money;
      // Any change to the deal requires both sides to confirm again.
      for (const entry of session.sides) entry.ready = false;
      const view = broadcastSession(session);
      return { ok: true, session: view };
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/trade/:id/confirm',
    async (req, reply) => {
      const session = getTradeSession(req.params.id);
      if (!session) return reply.code(404).send({ error: 'not_found' });
      const actorId = activeCharacterId(app.db);
      const side = actorId ? findTradeSide(session, actorId) : undefined;
      if (!actorId || !side) return reply.code(403).send({ error: 'forbidden' });
      if (
        getActiveBattleForParticipant(app.db, session.sides[0].characterId) ||
        getActiveBattleForParticipant(app.db, session.sides[1].characterId)
      ) {
        return reply.code(409).send({ error: 'in_battle' });
      }
      const valid = validateTradeSession(app.db, itemDefs(), session);
      if (!valid.ok) {
        return reply.code(statusFor(valid.error)).send({ error: valid.error });
      }
      side.ready = true;
      if (session.sides.every((entry) => entry.ready)) {
        const result = executeTradeSession(app.db, itemDefs(), session);
        if (!result.ok) {
          for (const entry of session.sides) entry.ready = false;
          broadcastSession(session);
          return reply.code(statusFor(result.error)).send({ error: result.error });
        }
        clearTimer(session.id);
        deleteTradeSession(session.id);
        notifyResult(session, 'accepted', undefined, side.name);
        return { ok: true, accepted: true };
      }
      const view = broadcastSession(session);
      return { ok: true, session: view };
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/trade/:id/decline',
    async (req, reply) => {
      const session = getTradeSession(req.params.id);
      if (!session) return reply.code(404).send({ error: 'not_found' });
      const actorId = activeCharacterId(app.db);
      const side = actorId ? findTradeSide(session, actorId) : undefined;
      if (!actorId || !side) return reply.code(403).send({ error: 'forbidden' });
      clearTimer(session.id);
      deleteTradeSession(session.id);
      notifyResult(session, 'declined', undefined, side.name);
      return { ok: true };
    },
  );

  app.addHook('preClose', async () => {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  });
}
