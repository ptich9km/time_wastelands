// v0.61: per-character push channel. Battle and lobby sockets already exist,
// but nothing could reach a player standing in a city. This socket carries
// interlude offers and is the future home of chat and party invitations.
//
// The server never trusts the socket for game state: it only pushes offers, and
// the answer comes back over REST where the normal auth hook runs.

import type { FastifyInstance } from 'fastify';
import { WebSocket, WebSocketServer } from 'ws';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { rejectUpgrade, resolveUpgrade } from '../auth/ws-auth';
import { runWithCharacter } from '../db/context';
import { getCharacter } from '../game/entities/character';
import {
  INTERLUDE_FIRST_DELAY_MS,
  maybeOfferInterlude,
  serializeInterlude,
} from '../game/world/interludes';

export interface LobbyInvitePush {
  lobbyId: string;
  inviteCode: string;
  hostName: string;
  fromCharacterId: number;
  fromName: string;
  mode: 'coop' | 'pvp';
  maxPlayers: number;
  playersCount: number;
}

export interface TradeItemPush {
  inventoryId: number;
  itemId: string;
  qty: number;
  nameKey: string;
  iconImage?: string | null;
}

export interface TradeSidePush {
  characterId: number;
  name: string;
  items: TradeItemPush[];
  money: number;
  ready: boolean;
}

export interface TradeSessionPush {
  id: string;
  sides: TradeSidePush[];
  expiresAt: string;
}

export interface TradeResultPush {
  tradeId: string;
  status: 'accepted' | 'declined' | 'expired' | 'failed';
  byName?: string;
  reason?: string;
}

// v1.90: one chat line pushed to every connected recipient. `body` carries
// human text as-is; bot lines carry a template id + params instead, so the
// client renders them in the viewer's language.
export interface ChatMessagePush {
  id: number | null;
  channel: 'local' | 'faction';
  locationId?: string | null;
  factionId?: string | null;
  fromCharacterId: number | null;
  fromName?: string | null;
  fromNameKey?: string | null;
  body?: string | null;
  createdAt: string;
  bot?: { template: string; params: Record<string, string | number> } | null;
  /** Clickable `{player}` target for bot lines (help calls, threats). */
  link?: { characterId?: number; name?: string } | null;
}

type OutgoingMessage =
  | { type: 'hello'; characterId: number }
  | { type: 'interlude'; offer: unknown }
  | { type: 'interlude:expired'; id: number }
  | { type: 'lobby:invite'; invite: LobbyInvitePush }
  | { type: 'trade:update'; session: TradeSessionPush }
  | { type: 'trade:result'; result: TradeResultPush }
  | { type: 'chat'; message: ChatMessagePush }
  | { type: 'pong' };

/** How often a connected character is checked for a new card. */
export const PLAYER_TICK_MS = 20_000;

const clients = new Map<number, Set<WebSocket>>();
const lastOffer = new WeakMap<WebSocket, number>();

function send(ws: WebSocket, message: OutgoingMessage): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

function offerFor(
  app: FastifyInstance,
  characterId: number,
  now: number,
): { eventId: number; offer: unknown } | null {
  return runWithCharacter(characterId, () => {
    const character = getCharacter(app.db, characterId);
    if (!character) return null;
    const event = maybeOfferInterlude({
      db: app.db,
      gameData: app.gameData,
      character,
      now,
    });
    if (!event) return null;
    const fresh = getCharacter(app.db, characterId) ?? character;
    const offer = serializeInterlude({
      db: app.db,
      gameData: app.gameData,
      character: fresh,
      event,
      now,
    });
    if (!offer) return null;
    return { eventId: event.id, offer };
  });
}

export async function playerWebsocketPlugin(app: FastifyInstance): Promise<void> {
  const wss = new WebSocketServer({ noServer: true });

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const url = new URL(req.url ?? '', 'http://localhost');
    if (url.pathname !== '/ws/player') return;
    const identity = resolveUpgrade(app.db, req);
    if (!identity || identity.characterId === null) {
      rejectUpgrade(socket);
      return;
    }
    (req as IncomingMessage & { characterId?: number | null }).characterId =
      identity.characterId;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  };
  app.server.on('upgrade', onUpgrade);

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const characterId =
      (req as IncomingMessage & { characterId?: number | null }).characterId ??
      null;
    if (characterId === null) {
      ws.close(4001, 'no_character');
      return;
    }
    const room = clients.get(characterId) ?? new Set<WebSocket>();
    room.add(ws);
    clients.set(characterId, room);
    send(ws, { type: 'hello', characterId });

    // v1.09: do not pester a player who just logged in. The first card waits
    // INTERLUDE_FIRST_DELAY_MS (30 minutes) per connection; later cards are
    // also spaced by the same gap inside maybeOfferInterlude.
    let offerWindowOpen = INTERLUDE_FIRST_DELAY_MS <= 0;
    const push = (): void => {
      if (!offerWindowOpen) return;
      const result = offerFor(app, characterId, Date.now());
      if (!result) return;
      if (lastOffer.get(ws) === result.eventId) return;
      lastOffer.set(ws, result.eventId);
      send(ws, { type: 'interlude', offer: result.offer });
    };
    let firstOfferTimer: ReturnType<typeof setTimeout> | null = null;
    if (offerWindowOpen) {
      push();
    } else {
      firstOfferTimer = setTimeout(() => {
        firstOfferTimer = null;
        offerWindowOpen = true;
        push();
      }, INTERLUDE_FIRST_DELAY_MS);
      firstOfferTimer.unref?.();
    }
    const tick = setInterval(push, PLAYER_TICK_MS);
    const keepalive = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.ping();
    }, 30_000);

    ws.on('message', (raw) => {
      let message: unknown;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (
        message !== null &&
        typeof message === 'object' &&
        (message as { type?: unknown }).type === 'ping'
      ) {
        send(ws, { type: 'pong' });
      }
    });

    ws.on('close', () => {
      clearInterval(tick);
      clearInterval(keepalive);
      if (firstOfferTimer) clearTimeout(firstOfferTimer);
      const set = clients.get(characterId);
      set?.delete(ws);
      if (set && set.size === 0) clients.delete(characterId);
    });
  });

  // `preClose` runs before Fastify stops the HTTP server. Without terminating
  // upgraded sockets here, an open /ws/player tab keeps `tw> stop` waiting
  // until Ctrl+C (exit 130).
  app.addHook('preClose', async () => {
    app.server.off('upgrade', onUpgrade);
    for (const set of clients.values()) {
      for (const ws of set) ws.terminate();
    }
    clients.clear();
  });

  app.addHook('onClose', async () => {
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  });
}

/** Push a message to every open socket of one character (future chat hooks). */
export function pushToCharacter(
  characterId: number,
  message: OutgoingMessage,
): void {
  for (const ws of clients.get(characterId) ?? []) send(ws, message);
}

/** True when the character has at least one open /ws/player socket. */
export function isCharacterConnected(characterId: number): boolean {
  for (const ws of clients.get(characterId) ?? []) {
    if (ws.readyState === WebSocket.OPEN) return true;
  }
  return false;
}
