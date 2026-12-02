// v0.3-LANa1a: WebSocket lobby skeleton — create/join/leave/ready/list and the
// public lobby listing REST endpoint. No PvP or UI is exercised here.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import WebSocket from 'ws';
import { lobbyRoutes } from '../server/api/lobby';
import {
  lobbyWebsocketPlugin,
  type LobbyEvent,
  type LobbyView,
} from '../server/ws/lobby';

interface Client {
  ws: WebSocket;
  messages: LobbyEvent[];
  send(message: Record<string, unknown>): void;
  next(predicate: (message: LobbyEvent) => boolean, timeoutMs?: number): Promise<LobbyEvent>;
}

function socketHandler(ws: WebSocket): Client {
  const messages: LobbyEvent[] = [];
  const waiters: Array<(message: LobbyEvent) => void> = [];
  ws.on('message', (raw) => {
    const message = JSON.parse(raw.toString()) as LobbyEvent;
    messages.push(message);
    for (const waiter of [...waiters]) waiter(message);
  });
  return {
    ws,
    messages,
    send(message) {
      ws.send(JSON.stringify(message));
    },
    next(predicate, timeoutMs = 3000) {
      const found = messages.find(predicate);
      if (found) return Promise.resolve(found);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`no matching message: ${JSON.stringify(messages)}`)),
          timeoutMs,
        );
        const check = (message: LobbyEvent) => {
          if (!predicate(message)) return;
          clearTimeout(timer);
          waiters.splice(waiters.indexOf(check), 1);
          resolve(message);
        };
        waiters.push(check);
      });
    },
  };
}

function untilOpen(ws: WebSocket): Promise<void> {
  if (ws.readyState === WebSocket.OPEN) return Promise.resolve();
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', (err) => reject(err));
  });
}

function asCreated(message: LobbyEvent): Extract<LobbyEvent, { type: 'lobby:created' }> {
  expect(message.type).toBe('lobby:created');
  return message as Extract<LobbyEvent, { type: 'lobby:created' }>;
}

function asJoined(message: LobbyEvent): Extract<LobbyEvent, { type: 'lobby:joined' }> {
  expect(message.type).toBe('lobby:joined');
  return message as Extract<LobbyEvent, { type: 'lobby:joined' }>;
}

function asUpdate(message: LobbyEvent): Extract<LobbyEvent, { type: 'lobby:update' }> {
  expect(message.type).toBe('lobby:update');
  return message as Extract<LobbyEvent, { type: 'lobby:update' }>;
}

describe('v0.3-LANa1a: LAN lobby server', () => {
  let app: FastifyInstance;
  let baseUrl: string;
  let wsUrl: string;
  const sockets: WebSocket[] = [];

  beforeEach(async () => {
    app = Fastify();
    await app.register(lobbyRoutes);
    await app.register(lobbyWebsocketPlugin);
    await app.listen({ port: 0 });
    const addr = app.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsUrl = `ws://127.0.0.1:${addr.port}/ws/lobby`;
  });

  afterEach(async () => {
    for (const ws of sockets) ws.terminate();
    sockets.length = 0;
    await app.close();
  });

  async function connect(): Promise<Client> {
    const ws = new WebSocket(wsUrl);
    sockets.push(ws);
    await untilOpen(ws);
    return socketHandler(ws);
  }

  async function createHost(
    client: Client,
    overrides: Record<string, unknown> = {},
  ): Promise<LobbyView> {
    client.send({
      type: 'lobby:create',
      name: 'Хост',
      maxPlayers: 2,
      mode: 'pvp',
      ...overrides,
    });
    return asCreated(await client.next((m) => m.type === 'lobby:created')).lobby;
  }

  async function apiLobbies(): Promise<
    Array<{ id: string; hostName: string; playersCount: number; maxPlayers: number }>
  > {
    const res = await fetch(`${baseUrl}/api/lobby`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { lobbies: Array<{ id: string; hostName: string; playersCount: number; maxPlayers: number }> };
    return data.lobbies;
  }

  it('lobby:create answers lobby:created and makes the creator host', async () => {
    const host = await connect();
    host.send({ type: 'lobby:create', name: 'Хост', maxPlayers: 2, mode: 'pvp' });

    const view = asCreated(await host.next((m) => m.type === 'lobby:created')).lobby;
    expect(view.id).toBeTruthy();
    expect(view.status).toBe('waiting');
    expect(view.mode).toBe('pvp');
    expect(view.maxPlayers).toBe(2);
    expect(view.players).toHaveLength(1);
    expect(view.players[0]).toMatchObject({ name: 'Хост', ready: false, isHost: true });
    expect(view.hostPlayerId).toBe(view.players[0].playerId);
  });

  it('lobby:create twice answers already_in_lobby', async () => {
    const host = await connect();
    await createHost(host);
    host.send({ type: 'lobby:create', name: 'Второй', maxPlayers: 2, mode: 'coop' });

    const err = await host.next((m) => m.type === 'lobby:error');
    expect(err).toMatchObject({ type: 'lobby:error', error: 'already_in_lobby' });
  });

  it('lobby:join answers lobby:joined and broadcasts lobby:update to everyone', async () => {
    const host = await connect();
    const lobby = await createHost(host);

    const guest = await connect();
    guest.send({ type: 'lobby:join', lobbyId: lobby.id, name: 'Гость' });
    const joined = asJoined(await guest.next((m) => m.type === 'lobby:joined'));
    expect(joined.playerId).toBeTruthy();
    expect(joined.lobby.players.map((p) => p.name)).toEqual(['Хост', 'Гость']);

    const hostUpdate = asUpdate(
      await host.next(
        (m) => m.type === 'lobby:update' && m.lobby.players.length === 2,
      ),
    );
    expect(hostUpdate.lobby.players.find((p) => p.name === 'Гость')?.isHost).toBe(false);
    await guest.next((m) => m.type === 'lobby:update' && m.lobby.players.length === 2);
  });

  it('lobby:join into a full lobby answers full', async () => {
    const host = await connect();
    const lobby = await createHost(host, { maxPlayers: 2 });

    const guest = await connect();
    guest.send({ type: 'lobby:join', lobbyId: lobby.id, name: 'Гость' });
    await guest.next((m) => m.type === 'lobby:joined');

    const late = await connect();
    late.send({ type: 'lobby:join', lobbyId: lobby.id, name: 'Опоздавший' });
    const err = await late.next((m) => m.type === 'lobby:error');
    expect(err).toMatchObject({ error: 'full' });
  });

  it('lobby:join into a missing lobby answers not_found', async () => {
    const guest = await connect();
    guest.send({ type: 'lobby:join', lobbyId: 'does-not-exist', name: 'Гость' });
    const err = await guest.next((m) => m.type === 'lobby:error');
    expect(err).toMatchObject({ error: 'not_found' });
  });

  it('lobby:ready broadcasts an update with ready=true', async () => {
    const host = await connect();
    const lobby = await createHost(host);
    const guest = await connect();
    guest.send({ type: 'lobby:join', lobbyId: lobby.id, name: 'Гость' });
    const joined = asJoined(await guest.next((m) => m.type === 'lobby:joined'));

    guest.send({ type: 'lobby:ready', ready: true });
    const update = asUpdate(
      await host.next(
        (m) =>
          m.type === 'lobby:update' &&
          m.lobby.players.some((p) => p.playerId === joined.playerId && p.ready),
      ),
    );
    expect(update.lobby.players.find((p) => p.playerId === joined.playerId)?.ready).toBe(true);
    await guest.next(
      (m) =>
        m.type === 'lobby:update' &&
        m.lobby.players.some((p) => p.playerId === joined.playerId && p.ready),
    );
  });

  it('lobby:leave answers lobby:left and broadcasts the smaller roster', async () => {
    const host = await connect();
    const lobby = await createHost(host);
    const guest = await connect();
    guest.send({ type: 'lobby:join', lobbyId: lobby.id, name: 'Гость' });
    await guest.next((m) => m.type === 'lobby:joined');
    await host.next((m) => m.type === 'lobby:update' && m.lobby.players.length === 2);

    guest.send({ type: 'lobby:leave' });
    await guest.next((m) => m.type === 'lobby:left');
    const update = asUpdate(
      await host.next((m) => m.type === 'lobby:update' && m.lobby.players.length === 1),
    );
    expect(update.lobby.players[0].name).toBe('Хост');
  });

  it('when the host leaves, the earliest remaining player becomes host', async () => {
    const host = await connect();
    const lobby = await createHost(host);
    const guest = await connect();
    guest.send({ type: 'lobby:join', lobbyId: lobby.id, name: 'Гость' });
    const joined = asJoined(await guest.next((m) => m.type === 'lobby:joined'));

    host.send({ type: 'lobby:leave' });
    await host.next((m) => m.type === 'lobby:left');

    const update = asUpdate(
      await guest.next(
        (m) => m.type === 'lobby:update' && m.lobby.hostPlayerId === joined.playerId,
      ),
    );
    expect(update.lobby.hostPlayerId).toBe(joined.playerId);
    expect(update.lobby.players).toHaveLength(1);
    expect(update.lobby.players[0].isHost).toBe(true);
  });

  it('when the last player leaves, the lobby is deleted', async () => {
    const host = await connect();
    const lobby = await createHost(host);
    host.send({ type: 'lobby:leave' });
    await host.next((m) => m.type === 'lobby:left');

    expect(await apiLobbies()).toHaveLength(0);
    const observer = await connect();
    observer.send({ type: 'lobby:list' });
    const list = await observer.next((m) => m.type === 'lobby:list');
    expect(list).toMatchObject({ type: 'lobby:list', lobbies: [] });
  });

  it('lobby:list returns open lobbies for a player outside a lobby', async () => {
    const host = await connect();
    const lobby = await createHost(host, { name: 'Комната', maxPlayers: 3, mode: 'coop' });

    const observer = await connect();
    observer.send({ type: 'lobby:list' });
    const event = (await observer.next((m) => m.type === 'lobby:list')) as Extract<
      LobbyEvent,
      { type: 'lobby:list' }
    >;
    expect(event.lobbies).toHaveLength(1);
    expect(event.lobbies[0]).toMatchObject({
      id: lobby.id,
      hostPlayerId: lobby.hostPlayerId,
      maxPlayers: 3,
      mode: 'coop',
      status: 'waiting',
    });
    expect(event.lobbies[0].players.map((p) => p.name)).toEqual(['Комната']);
  });

  it('lobby:list while inside a lobby answers already_in_lobby', async () => {
    const host = await connect();
    await createHost(host);
    host.send({ type: 'lobby:list' });
    const err = await host.next((m) => m.type === 'lobby:error');
    expect(err).toMatchObject({ error: 'already_in_lobby' });
  });

  it('closing the socket automatically leaves the lobby', async () => {
    const host = await connect();
    const lobby = await createHost(host);
    const guest = await connect();
    guest.send({ type: 'lobby:join', lobbyId: lobby.id, name: 'Гость' });
    await guest.next((m) => m.type === 'lobby:joined');
    await host.next((m) => m.type === 'lobby:update' && m.lobby.players.length === 2);

    guest.ws.close();
    const update = asUpdate(
      await host.next((m) => m.type === 'lobby:update' && m.lobby.players.length === 1),
    );
    expect(update.lobby.players[0].name).toBe('Хост');
  });

  it('GET /api/lobby lists lobbies without leaking player IPs', async () => {
    const host = await connect();
    const lobby = await createHost(host, { name: 'Сервер', maxPlayers: 4, mode: 'coop' });

    const res = await fetch(`${baseUrl}/api/lobby`);
    expect(res.status).toBe(200);
    const raw = await res.text();
    expect(raw).not.toContain('127.0.0.1');
    expect(raw).not.toContain('"ip"');

    const data = JSON.parse(raw) as {
      lobbies: Array<Record<string, unknown>>;
    };
    expect(data.lobbies).toHaveLength(1);
    expect(data.lobbies[0]).toMatchObject({
      id: lobby.id,
      hostName: 'Сервер',
      playersCount: 1,
      maxPlayers: 4,
      mode: 'coop',
      status: 'waiting',
    });
  });

  it('lobby:create validates maxPlayers within 1..5', async () => {
    const host = await connect();
    host.send({ type: 'lobby:create', name: 'Хост', maxPlayers: 0, mode: 'pvp' });
    expect(await host.next((m) => m.type === 'lobby:error')).toMatchObject({ error: 'invalid' });

    host.send({ type: 'lobby:create', name: 'Хост', maxPlayers: 6, mode: 'pvp' });
    const second = await host.next(
      (m) => m.type === 'lobby:error' && host.messages.filter((x) => x.type === 'lobby:error').length > 1,
    );
    expect(second).toMatchObject({ error: 'invalid' });

    host.send({ type: 'lobby:create', name: 'Хост', maxPlayers: 5, mode: 'pvp' });
    const created = asCreated(await host.next((m) => m.type === 'lobby:created'));
    expect(created.lobby.maxPlayers).toBe(5);
  });

  it('lobby:start opens a 5-player session and picks a GM directive', async () => {
    const host = await connect();
    const lobby = await createHost(host, { name: 'Хост', maxPlayers: 5, mode: 'coop' });
    const guests = [];
    for (let i = 1; i <= 4; i += 1) {
      const guest = await connect();
      guest.send({ type: 'lobby:join', lobbyId: lobby.id, name: `Гость ${i}` });
      await guest.next((m) => m.type === 'lobby:joined');
      guests.push(guest);
    }
    await host.next((m) => m.type === 'lobby:update' && m.lobby.players.length === 5);

    for (const client of [host, ...guests]) {
      client.send({ type: 'lobby:ready', ready: true });
    }
    const readyUpdate = asUpdate(
      await host.next((m) =>
        m.type === 'lobby:update' &&
        m.lobby.players.length === 5 &&
        m.lobby.players.every((player) => player.ready),
      ),
    );
    expect(readyUpdate.lobby.players).toHaveLength(5);

    host.send({ type: 'lobby:start' });
    const started = await host.next((m) => m.type === 'lobby:started');
    expect(started.type).toBe('lobby:started');
    if (started.type !== 'lobby:started') return;
    expect(started.lobby.status).toBe('in_game');
    expect(started.lobby.session?.id).toBe(started.session.id);
    expect(started.session.players).toHaveLength(5);

    for (const guest of guests) {
      const guestStarted = await guest.next((m) => m.type === 'lobby:started');
      expect(guestStarted.type).toBe('lobby:started');
    }
  });

  it('lobby:start is host-only and requires every player to be ready', async () => {
    const host = await connect();
    const lobby = await createHost(host, { maxPlayers: 2, mode: 'coop' });
    const guest = await connect();
    guest.send({ type: 'lobby:join', lobbyId: lobby.id, name: 'Гость' });
    await guest.next((m) => m.type === 'lobby:joined');

    host.send({ type: 'lobby:start' });
    expect(await host.next((m) => m.type === 'lobby:error')).toMatchObject({ error: 'invalid' });

    host.send({ type: 'lobby:ready', ready: true });
    guest.send({ type: 'lobby:start' });
    expect(await guest.next((m) => m.type === 'lobby:error')).toMatchObject({ error: 'not_host' });
  });

  it('rejects malformed names, modes and unknown message types', async () => {
    const host = await connect();
    host.send({ type: 'lobby:create', name: '   ', maxPlayers: 2, mode: 'pvp' });
    expect(await host.next((m) => m.type === 'lobby:error')).toMatchObject({ error: 'invalid' });

    host.send({ type: 'lobby:create', name: 'Хост', maxPlayers: 2, mode: 'duel' });
    const modeErr = await host.next(
      (m) => m.type === 'lobby:error' && host.messages.filter((x) => x.type === 'lobby:error').length > 1,
    );
    expect(modeErr).toMatchObject({ error: 'invalid' });

    host.send({ type: 'nonsense' });
    const unknown = await host.next(
      (m) => m.type === 'lobby:error' && host.messages.filter((x) => x.type === 'lobby:error').length > 2,
    );
    expect(unknown).toMatchObject({ error: 'invalid' });
  });

  it('lobby:ready outside a lobby answers invalid', async () => {
    const guest = await connect();
    guest.send({ type: 'lobby:ready', ready: true });
    expect(await guest.next((m) => m.type === 'lobby:error')).toMatchObject({ error: 'invalid' });
  });

  it('ping answers pong both inside and outside a lobby', async () => {
    const host = await connect();
    host.send({ type: 'ping' });
    expect(await host.next((m) => m.type === 'pong')).toMatchObject({ type: 'pong' });

    await createHost(host);
    host.send({ type: 'ping' });
    await host.next(
      (m) =>
        m.type === 'pong' &&
        host.messages.filter((entry) => entry.type === 'pong').length > 1,
    );
    const pongs = host.messages.filter((m) => m.type === 'pong');
    expect(pongs.length).toBe(2);
  });

  it('closes a client that stops pinging with code 4001', async () => {
    const slowApp = Fastify();
    await slowApp.register(lobbyRoutes);
    await slowApp.register(lobbyWebsocketPlugin, { pingTimeoutMs: 80 });
    await slowApp.listen({ port: 0 });
    const { port } = slowApp.server.address() as { port: number };

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/lobby`);
    sockets.push(ws);
    await untilOpen(ws);
    const code = await new Promise<number>((resolve) => ws.once('close', (value) => resolve(value)));
    expect(code).toBe(4001);

    await slowApp.close();
  });
});
