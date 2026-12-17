// Stage 6a: WebSocket battle channel. Actions travel over the socket, but the
// server owns all rules — the client only sends a Zod-validatable action.

import type { FastifyInstance } from 'fastify';
import { WebSocket, WebSocketServer } from 'ws';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { getBattle, updateBattleState } from '../db/battle-repo';
import { ActionSchema, type Action } from '../game/battle/actions';
import type { BattleRewards } from '../game/battle/sync';
import {
  expirePvpRound,
  processBattleAction,
  type ExpirePvpRoundResult,
} from '../game/battle/service';
import { isPvpDeadlineDue, isPvpBattle, pvpDeadlineMs } from '../game/battle/pvp-timer';
import { t, type Lang } from '../i18n';
import { rejectUpgrade, resolveUpgrade } from '../auth/ws-auth';
import { countAccounts } from '../auth/accounts';
import { isBattleParticipant } from '../game/battle/access';
import { runWithCharacter } from '../db/context';

type OutgoingMessage =
  | { type: 'state'; state: unknown }
  | { type: 'update'; state: unknown; logEntries: unknown; rewards?: BattleRewards }
  | { type: 'end'; state: unknown; rewards?: BattleRewards }
  | { type: 'error'; error: string; message: string }
  | { type: 'pong' };

const rooms = new Map<string, Set<WebSocket>>();
const socketCharacters = new WeakMap<WebSocket, number | null>();
// v0.96: one server-authoritative timeout per active PvP battle + last lang.
const pvpTimers = new Map<string, { handle: ReturnType<typeof setTimeout>; due: number }>();
const battleLangs = new Map<string, Lang>();

function clearPvpTimer(battleId: string): void {
  const existing = pvpTimers.get(battleId);
  if (!existing) return;
  clearTimeout(existing.handle);
  pvpTimers.delete(battleId);
}

/** Schedules (or clears) the next PvP round deadline timeout for a battle. */
export function schedulePvpTimer(
  app: FastifyInstance,
  battleId: string,
  lang?: Lang,
): void {
  if (lang) battleLangs.set(battleId, lang);
  const state = getBattle(app.db, battleId);
  const deadline =
    state &&
    state.status === 'active' &&
    state.phase === 'player_turn' &&
    isPvpBattle(state)
      ? pvpDeadlineMs(state)
      : null;
  if (deadline === null) {
    clearPvpTimer(battleId);
    if (!state || state.status !== 'active') battleLangs.delete(battleId);
    return;
  }
  const existing = pvpTimers.get(battleId);
  if (existing && existing.due === deadline) return;
  if (existing) clearTimeout(existing.handle);
  const delay = Math.max(0, deadline - Date.now()) + 25;
  const handle = setTimeout(() => {
    pvpTimers.delete(battleId);
    try {
      const current = getBattle(app.db, battleId);
      if (!current || !isPvpDeadlineDue(current)) return;
      const result = expirePvpRound({
        db: app.db,
        gameData: app.gameData,
        state: current,
        lang: battleLangs.get(battleId) ?? lang ?? 'ru',
      });
      if (!result.changed) return;
      if (result.state.status !== 'active') {
        closeBattleRoom(battleId, result.state, result.rewardsByCharacterId);
      } else {
        broadcastToRoom(battleId, {
          type: 'update',
          state: result.state,
          logEntries: result.logEntries,
        });
        schedulePvpTimer(app, battleId);
      }
    } catch {
      // Server shutting down or the battle was removed; nothing to recover.
    }
  }, delay);
  handle.unref?.();
  pvpTimers.set(battleId, { handle, due: deadline });
}

/** Runs an expired PvP round timeout now (REST, WS timeout request, timer). */
export function runPvpTimeout(
  app: FastifyInstance,
  battleId: string,
  lang?: Lang,
): ExpirePvpRoundResult | null {
  const state = getBattle(app.db, battleId);
  if (!state || !isPvpDeadlineDue(state)) return null;
  if (lang) battleLangs.set(battleId, lang);
  const result = expirePvpRound({
    db: app.db,
    gameData: app.gameData,
    state,
    lang: lang ?? battleLangs.get(battleId) ?? 'ru',
  });
  if (!result.changed) return null;
  if (result.state.status !== 'active') {
    closeBattleRoom(battleId, result.state, result.rewardsByCharacterId);
  } else {
    broadcastToRoom(battleId, {
      type: 'update',
      state: result.state,
      logEntries: result.logEntries,
    });
    schedulePvpTimer(app, battleId, lang);
  }
  return result;
}

function send(ws: WebSocket, message: OutgoingMessage): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

export function broadcastToRoom(
  battleId: string,
  message: OutgoingMessage,
): void {
  for (const client of rooms.get(battleId) ?? []) send(client, message);
}

export function closeBattleRoom(
  battleId: string,
  state: unknown,
  rewards?: BattleRewards | Record<string, BattleRewards>,
): void {
  clearPvpTimer(battleId);
  battleLangs.delete(battleId);
  const perCharacter =
    rewards && !('xp' in rewards) ? (rewards as Record<string, BattleRewards>) : null;
  for (const client of rooms.get(battleId) ?? []) {
    const characterId = socketCharacters.get(client);
    send(client, {
      type: 'end',
      state,
      rewards: perCharacter
        ? perCharacter[String(characterId)]
        : (rewards as BattleRewards | undefined),
    });
    client.close(1000);
  }
  rooms.delete(battleId);
}

function hasCharacterSocket(battleId: string, characterId: number): boolean {
  for (const client of rooms.get(battleId) ?? []) {
    if (socketCharacters.get(client) === characterId) return true;
  }
  return false;
}

function resolveLang(query: URLSearchParams, body?: unknown): Lang {
  const fromBody = (body as { lang?: unknown } | undefined)?.lang;
  const lang = fromBody ?? query.get('lang');
  return lang === 'en' ? 'en' : 'ru';
}

function errorMessage(error: string, lang: Lang): string {
  const key = `battle.error.${error}`;
  const message = t(key, lang);
  return message.startsWith('[missing:') ? t('battle.error.invalid_action', lang) : message;
}

export async function battleWebsocketPlugin(app: FastifyInstance): Promise<void> {
  const wss = new WebSocketServer({ noServer: true });

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const url = new URL(req.url ?? '', 'http://localhost');
    if (!/^\/ws\/battle\/[^/]+\/?$/.test(url.pathname)) return;
    const identity = resolveUpgrade(app.db, req);
    if (!identity) {
      rejectUpgrade(socket);
      return;
    }
    (req as IncomingMessage & { characterId?: number | null }).characterId = identity.characterId;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  };
  app.server.on('upgrade', onUpgrade);

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url ?? '', 'http://localhost');
    const characterId = (req as IncomingMessage & { characterId?: number | null }).characterId ?? null;
    const battleId = decodeURIComponent(
      url.pathname.replace(/^\/ws\/battle\//, '').replace(/\/$/, ''),
    );
    const queryLang = url.searchParams;

    let state = getBattle(app.db, battleId);
    if (!state) {
      ws.close(4004, 'battle_not_found');
      return;
    }
    if (state.status !== 'active') {
      ws.close(4000, 'battle_finished');
      return;
    }
    if (countAccounts(app.db) > 0 && !isBattleParticipant(state, characterId)) {
      ws.close(4003, 'forbidden_battle');
      return;
    }
    if (isPvpDeadlineDue(state)) {
      const expired = runPvpTimeout(app, battleId, resolveLang(queryLang));
      if (expired) state = expired.state;
      if (state.status !== 'active') {
        ws.close(4000, 'battle_finished');
        return;
      }
    }
    schedulePvpTimer(app, battleId, resolveLang(queryLang));

    socketCharacters.set(ws, characterId);
    const clients = rooms.get(battleId) ?? new Set<WebSocket>();
    clients.add(ws);
    rooms.set(battleId, clients);
    const me = characterId
      ? state.participants.find(
          (participant) =>
            participant.kind === 'player' &&
            participant.refId === String(characterId),
        )
      : undefined;
    let presenceChanged = false;
    if (me?.disconnectedAt) {
      me.disconnectedAt = undefined;
      state.updatedAt = new Date().toISOString();
      updateBattleState(app.db, state);
      presenceChanged = true;
    }
    send(ws, { type: 'state', state });
    if (presenceChanged) {
      broadcastToRoom(battleId, { type: 'update', state, logEntries: [] });
    }

    const keepalive = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.ping();
    }, 30_000);

    ws.on('message', (raw) => {
      runWithCharacter(characterId, () => {
      let message: unknown;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        send(ws, {
          type: 'error',
          error: 'invalid_action',
          message: errorMessage('invalid_action', resolveLang(queryLang)),
        });
        return;
      }

      if (message !== null && typeof message === 'object' && (message as { type?: unknown }).type === 'ping') {
        send(ws, { type: 'pong' });
        return;
      }
      if (message !== null && typeof message === 'object' && (message as { type?: unknown }).type === 'timeout') {
        runPvpTimeout(app, battleId, resolveLang(queryLang, message));
        return;
      }
      const incoming = message as { type?: unknown; action?: unknown; lang?: unknown } | null;
      if (!incoming || incoming.type !== 'action') {
        send(ws, {
          type: 'error',
          error: 'invalid_action',
          message: errorMessage('invalid_action', resolveLang(queryLang, incoming ?? undefined)),
        });
        return;
      }
      const lang = resolveLang(queryLang, incoming);
      const parsed = ActionSchema.safeParse(incoming.action);
      if (!parsed.success) {
        send(ws, {
          type: 'error',
          error: 'invalid_action',
          message: errorMessage('invalid_action', lang),
        });
        return;
      }

      const current = getBattle(app.db, battleId);
      if (!current) {
        send(ws, { type: 'error', error: 'battle_not_found', message: errorMessage('battle_not_found', lang) });
        return;
      }
      if (isPvpDeadlineDue(current)) {
        runPvpTimeout(app, battleId, lang);
        send(ws, {
          type: 'error',
          error: 'round_timeout',
          message: errorMessage('round_timeout', lang),
        });
        return;
      }
      battleLangs.set(battleId, lang);
      const outcome = processBattleAction({
        db: app.db,
        gameData: app.gameData,
        state: current,
        action: parsed.data as Action,
        lang,
      });
      if (!outcome.ok) {
        send(ws, {
          type: 'error',
          error: outcome.error,
          message: outcome.message ?? errorMessage(outcome.error, lang),
        });
        return;
      }

      broadcastToRoom(battleId, {
        type: 'update',
        state: outcome.state,
        logEntries: outcome.logEntries,
      });
      if (outcome.state.status !== 'active') {
        closeBattleRoom(battleId, outcome.state, outcome.rewardsByCharacterId);
      } else {
        schedulePvpTimer(app, battleId, lang);
      }
      });
    });

    ws.on('close', () => {
      clearInterval(keepalive);
      const clients = rooms.get(battleId);
      clients?.delete(ws);
      if (
        characterId !== null &&
        !hasCharacterSocket(battleId, characterId)
      ) {
        const current = getBattle(app.db, battleId);
        const participant = current?.participants.find(
          (entry) =>
            entry.kind === 'player' &&
            entry.refId === String(characterId),
        );
        if (current?.status === 'active' && participant && !participant.disconnectedAt) {
          participant.disconnectedAt = new Date().toISOString();
          current.updatedAt = participant.disconnectedAt;
          updateBattleState(app.db, current);
          broadcastToRoom(battleId, {
            type: 'update',
            state: current,
            logEntries: [],
          });
        }
      }
      if (clients && clients.size === 0) rooms.delete(battleId);
    });
    ws.on('error', () => {
      clearInterval(keepalive);
    });
  });

  // Terminate upgraded sockets before Fastify stops the HTTP server, or an
  // open battle tab makes `tw> stop` wait forever for the connection.
  app.addHook('preClose', async () => {
    app.server.off('upgrade', onUpgrade);
    for (const battleId of [...pvpTimers.keys()]) clearPvpTimer(battleId);
    battleLangs.clear();
    for (const clients of rooms.values()) {
      for (const ws of clients) ws.terminate();
    }
    rooms.clear();
  });

  app.addHook('onClose', async () => {
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  });
}
