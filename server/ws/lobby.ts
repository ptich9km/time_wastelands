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
import { getCharacter } from '../game/entities/character';
import { getActiveBattleForParticipant, updateBattleState } from '../db/battle-repo';
import { broadcastToRoom, schedulePvpTimer } from './battle';
import { startBattle } from '../game/battle/service';
import { buildPlayerParticipant } from '../game/battle/start';
import { stampPvpDeadline } from '../game/battle/pvp-timer';
import { runWithCharacter } from '../db/context';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getCharacterProfessionBonuses } from '../game/entities/profession';
import { pickGmEvent } from '../game/gm/director';
import { getMineBoss, spawnMineBoss } from '../db/mine-boss-repo';
import { addFeedEvent } from '../db/feed-repo';
import type { GmEvent } from '../schemas/gm-events';

export type LobbyMode = 'pvp' | 'coop';
export type LobbyStatus = 'waiting' | 'starting' | 'in_game';

export interface LobbyPlayer {
  name: string;
  ip: string;
  ready: boolean;
  joinedAt: string;
  characterId: number | null;
}

export interface GmEventState {
  id: string;
  nameKey: string;
  descriptionKey: string;
  tone: GmEvent['tone'];
  pickedAt: string;
  // v0.6-LAN: set when the directive was selected for an active shared battle.
  battleId?: string;
  battleMode?: 'solo' | 'coop' | 'pvp';
  // v0.6: set when this directive spawned a mine boss. The client shows the
  // mine name; the room stays undiscovered until the squad walks into it.
  mineBoss?: {
    dungeonId: string;
    dungeonNameKey: string;
    bossNameKey: string;
  };
}

export interface LobbySessionPlayer {
  playerId: string;
  name: string;
  characterId: number | null;
  isHost: boolean;
}

/**
 * v0.6-LANb: a started LAN party. It deliberately contains no battle state yet;
 * the session is the shared identity that battles and GM directives attach to.
 */
export interface LobbySession {
  id: string;
  lobbyId: string;
  hostPlayerId: string;
  mode: LobbyMode;
  players: LobbySessionPlayer[];
  startedAt: string;
  event: GmEventState | null;
  history: GmEventState[];
}

export interface Lobby {
  id: string;
  hostPlayerId: string;
  players: Map<string, LobbyPlayer>;
  status: LobbyStatus;
  createdAt: string;
  maxPlayers: number;
  mode: LobbyMode;
  session: LobbySession | null;
}

export interface LobbyViewPlayer {
  playerId: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  characterId: number | null;
}

export interface LobbyView {
  id: string;
  /** Short 8-character code shown to players (prefix of the full id). */
  inviteCode: string;
  hostPlayerId: string;
  players: LobbyViewPlayer[];
  status: LobbyStatus;
  maxPlayers: number;
  mode: LobbyMode;
  createdAt: string;
  session: LobbySession | null;
}

export type LobbyError =
  | 'not_found'
  | 'full'
  | 'already_in_lobby'
  | 'not_host'
  | 'invalid'
  | 'no_character'
  | 'battle_already_active'
  | 'need_players'
  | 'battle_failed';

export type LobbyMessage =
  | { type: 'lobby:create'; name: string; maxPlayers: number; mode: LobbyMode }
  | { type: 'lobby:join'; lobbyId: string; name: string }
  | { type: 'lobby:leave' }
  | { type: 'lobby:ready'; ready: boolean }
  | { type: 'lobby:start' }
  | { type: 'lobby:battle:start' }
  | { type: 'lobby:list' }
  | { type: 'ping' };

export type LobbyEvent =
  | { type: 'lobby:created'; lobby: LobbyView }
  | { type: 'lobby:joined'; lobby: LobbyView; playerId: string }
  | { type: 'lobby:started'; lobby: LobbyView; session: LobbySession }
  | { type: 'lobby:battle'; lobbyId: string; battleId: string; mode: LobbyMode }
  | { type: 'lobby:event'; lobbyId: string; event: GmEventState; session: LobbySession }
  | { type: 'lobby:update'; lobby: LobbyView }
  | { type: 'lobby:left' }
  | { type: 'lobby:list'; lobbies: LobbyView[] }
  | { type: 'lobby:error'; error: LobbyError }
  | { type: 'pong' };

/** Minimum and maximum players a lobby may hold. */
export const LOBBY_MIN_PLAYERS = 1;
export const LOBBY_MAX_PLAYERS = 5;
/** How often the AI game master pushes the next directive. */
export const GM_EVENT_INTERVAL_MS = 120_000;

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
        characterId: player.characterId,
      }));
    return {
      id: lobby.id,
      inviteCode: lobby.id.slice(0, 8),
      hostPlayerId: lobby.hostPlayerId,
      players,
      status: lobby.status,
      maxPlayers: lobby.maxPlayers,
      mode: lobby.mode,
      createdAt: lobby.createdAt,
      session: lobby.session,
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

/**
 * Resolves a full lobby id or a unique invite-code prefix (at least 4 chars,
 * case-insensitive). Returns undefined when nothing matches or the prefix is
 * ambiguous.
 */
export function resolveLobbyRef(store: LobbyStore, ref: string): Lobby | undefined {
  const raw = ref.trim();
  if (!raw) return undefined;
  const exact = store.lobbies.get(raw);
  if (exact) return exact;
  const prefix = raw.toLowerCase();
  if (prefix.length < 4) return undefined;
  const matches = [...store.lobbies.values()].filter((lobby) =>
    lobby.id.toLowerCase().startsWith(prefix),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

interface LobbyClient {
  ws: WebSocket;
  playerId: string;
  characterId: number | null;
  ip: string;
  joinedAt: string;
  lobbyId?: string;
  lastPingAt: number;
}

export interface LobbyWsOptions {
  /** Overridable for tests; production uses LOBBY_PING_TIMEOUT_MS. */
  pingTimeoutMs?: number;
  /** 0 disables the director timer in tests. */
  gmEventIntervalMs?: number;
  rng?: () => number;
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
  const gmEventIntervalMs = opts.gmEventIntervalMs ?? GM_EVENT_INTERVAL_MS;
  const rng = opts.rng ?? Math.random;
  const gmTimers = new Map<string, ReturnType<typeof setInterval>>();
  const wss = new WebSocketServer({ noServer: true });

  const eventState = (event: GmEvent): GmEventState => ({
    id: event.id,
    nameKey: event.nameKey,
    descriptionKey: event.descriptionKey,
    tone: event.tone,
    pickedAt: new Date().toISOString(),
  });

  const pickEventFor = (
    session: LobbySession,
  ): { event: GmEventState; battle: ReturnType<typeof getActiveBattleForParticipant> } | null => {
    const gmData = app.gameData?.gmEvents;
    if (!gmData) return null;
    const host = session.players.find((p) => p.playerId === session.hostPlayerId)
      ?? session.players[0];
    if (!host) return null;
    let battle: ReturnType<typeof getActiveBattleForParticipant> = null;
    if (app.db) {
      for (const player of session.players) {
        if (!player.characterId) continue;
        battle = getActiveBattleForParticipant(app.db, player.characterId);
        if (battle) break;
      }
    }
    const character =
      app.db && !battle && host.characterId
        ? getCharacter(app.db, host.characterId)
        : null;
    const locationId = battle?.context.locationId ?? character?.location_id ?? '';
    const location = app.gameData.world.locations.find(
      (entry) => entry.id === locationId,
    );
    const mineDungeon = app.gameData.dungeons.dungeons.find(
      (dungeon) =>
        dungeon.kind === 'mine' &&
        dungeon.locationId === locationId &&
        dungeon.mine?.boss !== undefined,
    );
    const mineBoss =
      app.db && mineDungeon ? getMineBoss(app.db, mineDungeon.id) : null;
    const event = pickGmEvent(
      gmData,
      {
        partySize: session.players.length,
        locationType: location?.type ?? 'waste',
        dangerLevel: location?.dangerLevel ?? 50,
        recentEventIds: session.history.map((entry) => entry.id),
        inBattle: Boolean(battle),
        battleMode: battle?.context.mode,
        battleRound: battle?.round,
        battlePlayers: battle?.participants.filter((p) => p.kind === 'player').length,
        mineDungeonId: mineDungeon?.id,
        hasMineBoss: mineBoss !== null,
      },
      rng,
    );
    if (!event) return null;
    const state = eventState(event);
    if (battle) {
      state.battleId = battle.id;
      state.battleMode = battle.context.mode;
    }
    if (event.effect === 'spawn_mine_boss') {
      if (!app.db || !mineDungeon?.mine?.boss) return null;
      const boss = spawnMineBoss(app.db, mineDungeon, rng);
      if (!boss) return null;
      state.mineBoss = {
        dungeonId: mineDungeon.id,
        dungeonNameKey: mineDungeon.nameKey,
        bossNameKey: mineDungeon.mine.boss.nameKey,
      };
    }
    if (app.db) {
      if (state.mineBoss) {
        addFeedEvent(app.db, 'mine_boss_spawned', {
          dungeonId: state.mineBoss.dungeonId,
          dungeonNameKey: state.mineBoss.dungeonNameKey,
          bossNameKey: state.mineBoss.bossNameKey,
        });
      } else {
        addFeedEvent(app.db, 'gm_event', {
          nameKey: event.nameKey,
          descriptionKey: event.descriptionKey,
        });
      }
    }
    return { event: state, battle };
  };

  /** Pushes the directive into the active battle banner and its WS room. */
  const attachGmToBattle = (
    payload: { event: GmEventState; battle: ReturnType<typeof getActiveBattleForParticipant> },
  ): void => {
    const battle = payload.battle;
    if (!battle || battle.status !== 'active') return;
    battle.context.gmEvent = {
      id: payload.event.id,
      nameKey: payload.event.nameKey,
      descriptionKey: payload.event.descriptionKey,
      tone: payload.event.tone,
      pickedAt: payload.event.pickedAt,
    };
    battle.updatedAt = payload.event.pickedAt;
    updateBattleState(app.db, battle);
    broadcastToRoom(battle.id, {
      type: 'update',
      state: battle,
      logEntries: [],
    });
  };

  const broadcastEvent = (lobby: Lobby, session: LobbySession): void => {
    if (!session.event) return;
    const event: LobbyEvent = {
      type: 'lobby:event',
      lobbyId: lobby.id,
      event: session.event,
      session,
    };
    for (const playerId of lobby.players.keys()) {
      const client = clients.get(playerId);
      if (client) send(client.ws, event);
    }
  };

  const stopGmTimer = (lobbyId: string): void => {
    const timer = gmTimers.get(lobbyId);
    if (timer) clearInterval(timer);
    gmTimers.delete(lobbyId);
  };

  const startGmTimer = (lobby: Lobby): void => {
    if (gmEventIntervalMs <= 0 || gmTimers.has(lobby.id)) return;
    const timer = setInterval(() => {
      const current = store.lobbies.get(lobby.id);
      const session = current?.session;
      if (!current || !session) {
        stopGmTimer(lobby.id);
        return;
      }
      const next = pickEventFor(session);
      if (!next) return;
      session.event = next.event;
      session.history = [next.event, ...session.history].slice(0, 12);
      attachGmToBattle(next);
      broadcastEvent(current, session);
    }, gmEventIntervalMs);
    timer.unref?.();
    gmTimers.set(lobby.id, timer);
  };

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
      stopGmTimer(lobbyId);
      store.lobbies.delete(lobbyId);
      return;
    }

    if (lobby.hostPlayerId === client.playerId) {
      const next = [...lobby.players.entries()].sort((a, b) =>
        a[1].joinedAt.localeCompare(b[1].joinedAt),
      )[0];
      if (next) lobby.hostPlayerId = next[0];
    }
    if (lobby.session) {
      lobby.session.hostPlayerId = lobby.hostPlayerId;
      lobby.session.players = [...lobby.players.entries()]
        .sort((a, b) => a[1].joinedAt.localeCompare(b[1].joinedAt))
        .map(([playerId, player]) => ({
          playerId,
          name: player.name,
          characterId: player.characterId,
          isHost: playerId === lobby.hostPlayerId,
        }));
    }
    broadcastUpdate(lobby);
  };

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const url = new URL(req.url ?? '', 'http://localhost');
    if (url.pathname !== '/ws/lobby' && url.pathname !== '/ws/lobby/') return;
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
    const forwarded = req.headers['x-forwarded-for'];
    const ip =
      (typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : undefined) ??
      req.socket.remoteAddress ??
      '';

    const client: LobbyClient = {
      ws,
      playerId: randomUUID(),
      characterId:
        (req as IncomingMessage & { characterId?: number | null }).characterId ?? null,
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
                  characterId: client.characterId,
                },
              ],
            ]),
            status: 'waiting',
            createdAt: new Date().toISOString(),
            maxPlayers: maxPlayers as number,
            mode: incoming.mode,
            session: null,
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
          if (typeof lobbyId !== 'string' || lobbyId.trim().length === 0) {
            error(client, 'invalid');
            return;
          }
          const name = normalizeName(incoming.name);
          if (!name) {
            error(client, 'invalid');
            return;
          }
          const lobby = resolveLobbyRef(store, lobbyId);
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
            characterId: client.characterId,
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
          if (lobby.status !== 'waiting' || typeof incoming.ready !== 'boolean') {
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

        case 'lobby:start': {
          const lobby = client.lobbyId ? store.lobbies.get(client.lobbyId) : undefined;
          if (!lobby) {
            error(client, 'invalid');
            return;
          }
          if (lobby.hostPlayerId !== client.playerId) {
            error(client, 'not_host');
            return;
          }
          if (lobby.status !== 'waiting') {
            error(client, 'invalid');
            return;
          }
          if (
            lobby.players.size < LOBBY_MIN_PLAYERS ||
            lobby.players.size > lobby.maxPlayers ||
            [...lobby.players.values()].some((player) => !player.ready)
          ) {
            error(client, 'invalid');
            return;
          }

          const session: LobbySession = {
            id: randomUUID(),
            lobbyId: lobby.id,
            hostPlayerId: lobby.hostPlayerId,
            mode: lobby.mode,
            players: [...lobby.players.entries()]
              .sort((a, b) => a[1].joinedAt.localeCompare(b[1].joinedAt))
              .map(([playerId, player]) => ({
                playerId,
                name: player.name,
                characterId: player.characterId,
                isHost: playerId === lobby.hostPlayerId,
              })),
            startedAt: new Date().toISOString(),
            event: null,
            history: [],
          };
          const firstEvent = pickEventFor(session);
          if (firstEvent) {
            session.event = firstEvent.event;
            session.history = [firstEvent.event];
            attachGmToBattle(firstEvent);
          }
          lobby.status = 'in_game';
          lobby.session = session;

          const started: LobbyEvent = {
            type: 'lobby:started',
            lobby: store.toView(lobby),
            session,
          };
          for (const playerId of lobby.players.keys()) {
            const playerClient = clients.get(playerId);
            if (playerClient) send(playerClient.ws, started);
          }
          startGmTimer(lobby);
          return;
        }

        case 'lobby:battle:start': {
          const lobby = client.lobbyId ? store.lobbies.get(client.lobbyId) : undefined;
          if (!lobby) {
            error(client, 'invalid');
            return;
          }
          if (lobby.hostPlayerId !== client.playerId) {
            error(client, 'not_host');
            return;
          }
          if (!lobby.session || lobby.status !== 'in_game') {
            error(client, 'invalid');
            return;
          }
          if (!app.db || !app.gameData) {
            error(client, 'battle_failed');
            return;
          }
          const db = app.db;
          const gameData = app.gameData;
          const ordered = [...lobby.players.entries()]
            .sort((a, b) => a[1].joinedAt.localeCompare(b[1].joinedAt))
            .map(([playerId, player]) => ({ playerId, ...player }));
          if (ordered.some((entry) => !entry.characterId)) {
            error(client, 'no_character');
            return;
          }
          if (lobby.mode === 'pvp' && ordered.length < 2) {
            error(client, 'need_players');
            return;
          }
          const chars = ordered.map((entry) => getCharacter(db, entry.characterId!));
          if (chars.some((character) => !character)) {
            error(client, 'no_character');
            return;
          }
          for (const character of chars) {
            if (getActiveBattleForParticipant(db, character!.id)) {
              error(client, 'battle_already_active');
              return;
            }
          }
          const hostEntry = ordered.find((entry) => entry.playerId === lobby.hostPlayerId) ?? ordered[0];
          const hostIdx = ordered.findIndex((entry) => entry.playerId === hostEntry.playerId);
          const hostChar = chars[hostIdx]!;

          const mobIds: string[] = [];
          if (lobby.mode === 'coop') {
            const loc = gameData.world.locations.find((l) => l.id === hostChar.location_id);
            const pool: Array<{ mobId: string; weight: number }> = [];
            for (const row of loc?.spawnTable ?? []) {
              const mob = gameData.mobs.mobs.find((m) => m.id === row.mobId);
              if (!mob) continue;
              if (mob.level < loc!.levelRange[0] || mob.level > loc!.levelRange[1]) continue;
              pool.push({ mobId: mob.id, weight: row.weight });
            }
            if (pool.length === 0) {
              const near = gameData.mobs.mobs.filter(
                (m) =>
                  !m.tags.includes('boss_candidate') &&
                  Math.abs(m.level - hostChar.level) <= 1,
              );
              for (const mob of near) pool.push({ mobId: mob.id, weight: 10 });
            }
            if (pool.length === 0) pool.push({ mobId: 'pipe_rat', weight: 10 });
            const maxMobs = gameData.serverConfig?.load.maxMobs ?? 3;
            const count = Math.min(maxMobs, 2 + Math.floor(rng() * 2));
            const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
            for (let i = 0; i < count; i += 1) {
              let roll = rng() * total;
              let picked = pool[0].mobId;
              for (const entry of pool) {
                roll -= entry.weight;
                if (roll <= 0) {
                  picked = entry.mobId;
                  break;
                }
              }
              mobIds.push(picked);
            }
          }

          const started = runWithCharacter(hostChar.id, () =>
            startBattle({
              db,
              gameData,
              character: hostChar,
              mobIds,
              lang: 'ru',
              requireWeapon: lobby.mode === 'coop',
              skipLevelCheck: true,
              mapSize: { width: 32, height: 16 },
              pvp: lobby.mode === 'pvp',
              rng,
            }),
          );
          if (!started.ok) {
            error(client, started.error === 'battle_already_active' ? 'battle_already_active' : 'battle_failed');
            return;
          }
          let state = started.state;
          state.context.mode =
            lobby.mode === 'pvp' ? 'pvp' : ordered.length > 1 ? 'coop' : 'solo';
          const occupied = new Set(
            state.participants
              .filter((p) => p.hp > 0)
              .map((p) => `${p.hex.q},${p.hex.r}`),
          );
          const blockedHex = new Set(
            state.map.obstacles
              .filter((o) => o.blocksMove)
              .map((o) => `${o.hex.q},${o.hex.r}`),
          );
          const pickHex = (preferred: Array<{ q: number; r: number }>) => {
            let hex = preferred.find(
              (h) => !occupied.has(`${h.q},${h.r}`) && !blockedHex.has(`${h.q},${h.r}`),
            );
            if (!hex) {
              for (let q = 0; q < state.map.width && !hex; q += 1) {
                for (let r = 0; r < state.map.height && !hex; r += 1) {
                  if (!occupied.has(`${q},${r}`) && !blockedHex.has(`${q},${r}`)) hex = { q, r };
                }
              }
            }
            return hex;
          };
          // Ordered list puts host first in turn order; alternation splits PvP
          // teams fairly (1v1, 2v1, 2v2, 3v2) and puts every ally on the
          // player side in co-op.
          const joinOrder = [hostIdx, ...ordered.map((_, i) => i).filter((i) => i !== hostIdx)];
          for (let order = 1; order < joinOrder.length; order += 1) {
            const index = joinOrder[order];
            const character = chars[index]!;
            const enemySide = lobby.mode === 'pvp' && order % 2 === 1;
            const preferred = enemySide
              ? [{ q: 11, r: 4 }, { q: 12, r: 4 }, { q: 11, r: 3 }, { q: 12, r: 3 }, { q: 10, r: 2 }]
              : [{ q: 3, r: 4 }, { q: 3, r: 3 }, { q: 3, r: 5 }, { q: 2, r: 4 }, { q: 4, r: 5 }];
            const hex = pickHex(preferred);
            if (!hex) continue;
            occupied.add(`${hex.q},${hex.r}`);
            const participant = runWithCharacter(character.id, () => {
              const profession = getCharacterProfessionBonuses(
                db,
                gameData.professions.professions,
              );
              const perks = getCharacterPerkBonuses(db, gameData.perks.perks);
              return buildPlayerParticipant(
                db,
                character,
                gameData.items.items,
                {
                  id: `player_${character.id}`,
                  side: enemySide ? 'enemy' : 'player',
                  hex,
                  carryCapacityMult: profession.carryCapacityMult,
                  armorBonusFlat: perks.armorBonusFlat + profession.armorBonusFlat,
                  config: gameData.battleConfig,
                },
                gameData.armorSets,
              );
            });
            participant.disconnectedAt = new Date().toISOString();
            state.participants.push(participant);
            state.turnOrder.push(participant.id);
          }
          state = stampPvpDeadline(
            { round: state.round, roundDeadlineAt: undefined },
            state,
          );
          updateBattleState(db, state);
          broadcastToRoom(state.id, { type: 'update', state, logEntries: [] });
          schedulePvpTimer(app, state.id, 'ru');
          const event = {
            type: 'lobby:battle' as const,
            lobbyId: lobby.id,
            battleId: state.id,
            mode: lobby.mode,
          };
          for (const playerId of lobby.players.keys()) {
            const playerClient = clients.get(playerId);
            if (playerClient) send(playerClient.ws, event);
          }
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

  // Terminate upgraded sockets before Fastify stops the HTTP server, or an
  // open lobby tab makes `tw> stop` wait forever for the connection.
  app.addHook('preClose', async () => {
    app.server.off('upgrade', onUpgrade);
    for (const timer of gmTimers.values()) clearInterval(timer);
    gmTimers.clear();
    for (const client of clients.values()) {
      client.ws.terminate();
    }
    clients.clear();
    store.clear();
  });

  app.addHook('onClose', async () => {
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  });
};
