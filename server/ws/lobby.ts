// v0.3-LANa1a: server-side LAN lobby skeleton. The host runs this server; every
// connected client gets an in-memory playerId (the local characters.id = 1 is a
// single-player concept and must not leak into LAN sessions). No PvP, no party,
// no UI — this module owns the protocol only.

import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { WebSocket, WebSocketServer } from 'ws';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { rejectUpgrade, resolveUpgrade } from '../auth/ws-auth';

export type LobbyMode = 'pvp' | 'coop';
export type LobbyStatus = 'waiting' | 'starting' | 'in_game';

export interface LobbyPlayer {
  name: string;
  ip: string;
  ready: boolean;
  joinedAt: string;
}

export interface Lobby {
  id: string;
  hostPlayerId: string;
  players: Map<string, LobbyPlayer>;
  status: LobbyStatus;
  createdAt: string;
  maxPlayers: number;
  mode: LobbyMode;
}

export interface LobbyViewPlayer {
  playerId: string;
  name: string;
  ready: boolean;
  isHost: boolean;
}

export interface LobbyView {
  id: string;
  hostPlayerId: string;
  players: LobbyViewPlayer[];
  status: LobbyStatus;
  maxPlayers: number;
  mode: LobbyMode;
  createdAt: string;
}

export type LobbyError =
  | 'not_found'
  | 'full'
  | 'already_in_lobby'
  | 'not_host'
  | 'invalid';

export type LobbyMessage =
  | { type: 'lobby:create'; name: string; maxPlayers: number; mode: LobbyMode }
  | { type: 'lobby:join'; lobbyId: string; name: string }
  | { type: 'lobby:leave' }
  | { type: 'lobby:ready'; ready: boolean }
  | { type: 'lobby:list' }
  | { type: 'ping' };

export type LobbyEvent =
  | { type: 'lobby:created'; lobby: LobbyView }
  | { type: 'lobby:joined'; lobby: LobbyView; playerId: string }
  | { type: 'lobby:update'; lobby: LobbyView }
  | { type: 'lobby:left' }
  | { type: 'lobby:list'; lobbies: LobbyView[] }
  | { type: 'lobby:error'; error: LobbyError }
  | { type: 'pong' };

/** Minimum and maximum players a lobby may hold. */
export const LOBBY_MIN_PLAYERS = 2;
export const LOBBY_MAX_PLAYERS = 4;

/** A client that sends nothing for this long is dropped with close code 4001. */
export const LOBBY_PING_TIMEOUT_MS = 60_000;

const MAX_NAME_LENGTH = 32;

/** In-memory lobby registry. One instance per Fastify app. */
export class LobbyStore {
  readonly lobbies = new Map<string, Lobby>();

  toView(lobby: Lobby): LobbyView {
    const players = [...lobby.players.entries()]
      .sort((a, b) => a[1].joinedAt.localeCompare(b[1].joinedAt))
      .map(([playerId, player]) => ({
        playerId,
        name: player.name,
        ready: player.ready,
        isHost: playerId === lobby.hostPlayerId,
      }));
    return {
      id: lobby.id,
      hostPlayerId: lobby.hostPlayerId,
      players,
      status: lobby.status,
      maxPlayers: lobby.maxPlayers,
      mode: lobby.mode,
      createdAt: lobby.createdAt,
    };
  }

  list(): LobbyView[] {
    return [...this.lobbies.values()]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((lobby) => this.toView(lobby));
  }

  clear(): void {
    this.lobbies.clear();
  }
}

// Fastify `register` encapsulates decorators, so two sibling plugins would each
// see their own store. The underlying HTTP server is shared by the whole app,
// which makes it the correct identity for a process-wide lobby registry.
const stores = new WeakMap<object, LobbyStore>();

/** Returns the app's lobby store, creating it on first use. */
export function ensureLobbyStore(app: FastifyInstance): LobbyStore {
  let store = stores.get(app.server);
  if (!store) {
    store = new LobbyStore();
    stores.set(app.server, store);
  }
  return store;
}

interface LobbyClient {
  ws: WebSocket;
  playerId: string;
  ip: string;
  joinedAt: string;
  lobbyId?: string;
  lastPingAt: number;
}

export interface LobbyWsOptions {
  /** Overridable for tests; production uses LOBBY_PING_TIMEOUT_MS. */
  pingTimeoutMs?: number;
}

function send(ws: WebSocket, event: LobbyEvent): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event));
}

function normalizeName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) return null;
  return name;
}

function isLobbyMode(value: unknown): value is LobbyMode {
  return value === 'pvp' || value === 'coop';
}

export const lobbyWebsocketPlugin: FastifyPluginAsync<LobbyWsOptions> = async (
  app,
  opts,
) => {
  const store = ensureLobbyStore(app);
  const clients = new Map<string, LobbyClient>();
  const pingTimeoutMs = opts.pingTimeoutMs ?? LOBBY_PING_TIMEOUT_MS;
  const checkIntervalMs = Math.max(10, Math.min(pingTimeoutMs, 10_000));
  const wss = new WebSocketServer({ noServer: true });

  const error = (client: LobbyClient, code: LobbyError): void => {
    send(client.ws, { type: 'lobby:error', error: code });
  };

  const broadcastUpdate = (lobby: Lobby): void => {
    const event: LobbyEvent = { type: 'lobby:update', lobby: store.toView(lobby) };
    for (const playerId of lobby.players.keys()) {
      const client = clients.get(playerId);
      if (client) send(client.ws, event);
    }
  };

  const leaveLobby = (client: LobbyClient, notify: boolean): void => {
    const lobbyId = client.lobbyId;
    if (!lobbyId) return;
    client.lobbyId = undefined;
    const lobby = store.lobbies.get(lobbyId);
    if (!lobby) return;

    lobby.players.delete(client.playerId);
    if (notify) send(client.ws, { type: 'lobby:left' });

    if (lobby.players.size === 0) {
      store.lobbies.delete(lobbyId);
      return;
    }

    if (lobby.hostPlayerId === client.playerId) {
      const next = [...lobby.players.entries()].sort((a, b) =>
        a[1].joinedAt.localeCompare(b[1].joinedAt),
      )[0];
      if (next) lobby.hostPlayerId = next[0];
    }
    broadcastUpdate(lobby);
  };

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const url = new URL(req.url ?? '', 'http://localhost');
    if (url.pathname !== '/ws/lobby' && url.pathname !== '/ws/lobby/') return;
    if (!resolveUpgrade(app.db, req)) {
      rejectUpgrade(socket);
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  };
  app.server.on('upgrade', onUpgrade);

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const forwarded = req.headers['x-forwarded-for'];
    const ip =
      (typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : undefined) ??
      req.socket.remoteAddress ??
      '';

    const client: LobbyClient = {
      ws,
      playerId: randomUUID(),
      ip,
      joinedAt: new Date().toISOString(),
      lastPingAt: Date.now(),
    };
    clients.set(client.playerId, client);

    const heartbeat = setInterval(() => {
      if (Date.now() - client.lastPingAt <= pingTimeoutMs) return;
      clearInterval(heartbeat);
      ws.close(4001, 'ping_timeout');
    }, checkIntervalMs);

    ws.on('message', (raw) => {
      let message: unknown;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        error(client, 'invalid');
        return;
      }
      if (!message || typeof message !== 'object' || typeof (message as { type?: unknown }).type !== 'string') {
        error(client, 'invalid');
        return;
      }
      const incoming = message as Record<string, unknown> & { type: string };

      switch (incoming.type) {
        case 'ping': {
          client.lastPingAt = Date.now();
          send(ws, { type: 'pong' });
          return;
        }

        case 'lobby:create': {
          if (client.lobbyId) {
            error(client, 'already_in_lobby');
            return;
          }
          const name = normalizeName(incoming.name);
          if (!name) {
            error(client, 'invalid');
            return;
          }
          const maxPlayers = incoming.maxPlayers;
          if (
            !Number.isInteger(maxPlayers) ||
            (maxPlayers as number) < LOBBY_MIN_PLAYERS ||
            (maxPlayers as number) > LOBBY_MAX_PLAYERS
          ) {
            error(client, 'invalid');
            return;
          }
          if (!isLobbyMode(incoming.mode)) {
            error(client, 'invalid');
            return;
          }

          const lobby: Lobby = {
            id: randomUUID(),
            hostPlayerId: client.playerId,
            players: new Map([
              [
                client.playerId,
                {
                  name,
                  ip: client.ip,
                  ready: false,
                  joinedAt: client.joinedAt,
                },
              ],
            ]),
            status: 'waiting',
            createdAt: new Date().toISOString(),
            maxPlayers: maxPlayers as number,
            mode: incoming.mode,
          };
          store.lobbies.set(lobby.id, lobby);
          client.lobbyId = lobby.id;
          send(ws, { type: 'lobby:created', lobby: store.toView(lobby) });
          return;
        }

        case 'lobby:join': {
          if (client.lobbyId) {
            error(client, 'already_in_lobby');
            return;
          }
          const lobbyId = incoming.lobbyId;
          if (typeof lobbyId !== 'string' || lobbyId.length === 0) {
            error(client, 'invalid');
            return;
          }
          const name = normalizeName(incoming.name);
          if (!name) {
            error(client, 'invalid');
            return;
          }
          const lobby = store.lobbies.get(lobbyId);
          if (!lobby) {
            error(client, 'not_found');
            return;
          }
          if (lobby.status !== 'waiting') {
            error(client, 'invalid');
            return;
          }
          if (lobby.players.size >= lobby.maxPlayers) {
            error(client, 'full');
            return;
          }

          lobby.players.set(client.playerId, {
            name,
            ip: client.ip,
            ready: false,
            joinedAt: client.joinedAt,
          });
          client.lobbyId = lobby.id;
          send(ws, {
            type: 'lobby:joined',
            lobby: store.toView(lobby),
            playerId: client.playerId,
          });
          broadcastUpdate(lobby);
          return;
        }

        case 'lobby:ready': {
          const lobby = client.lobbyId ? store.lobbies.get(client.lobbyId) : undefined;
          if (!lobby) {
            error(client, 'invalid');
            return;
          }
          if (typeof incoming.ready !== 'boolean') {
            error(client, 'invalid');
            return;
          }
          const player = lobby.players.get(client.playerId);
          if (!player) {
            error(client, 'invalid');
            return;
          }
          player.ready = incoming.ready;
          broadcastUpdate(lobby);
          return;
        }

        case 'lobby:leave': {
          if (!client.lobbyId) {
            send(ws, { type: 'lobby:left' });
            return;
          }
          leaveLobby(client, true);
          return;
        }

        case 'lobby:list': {
          if (client.lobbyId) {
            error(client, 'already_in_lobby');
            return;
          }
          send(ws, { type: 'lobby:list', lobbies: store.list() });
          return;
        }

        default:
          error(client, 'invalid');
      }
    });

    ws.on('close', () => {
      clearInterval(heartbeat);
      leaveLobby(client, false);
      clients.delete(client.playerId);
    });

    ws.on('error', () => {
      clearInterval(heartbeat);
    });
  });

  app.addHook('onClose', async () => {
    app.server.off('upgrade', onUpgrade);
    for (const client of clients.values()) {
      client.ws.terminate();
    }
    clients.clear();
    store.clear();
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  });
};
