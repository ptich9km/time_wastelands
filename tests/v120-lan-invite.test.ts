// v1.20: LAN invite links — host network URLs and joining by short room code.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import WebSocket from 'ws';
import {
  isLanBound,
  lanInviteUrls,
  lobbyRoutes,
} from '../server/api/lobby';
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

describe('v1.20: LAN lobby invite helpers', () => {
  it('classifies loopback and LAN bind addresses', () => {
    expect(isLanBound('0.0.0.0')).toBe(true);
    expect(isLanBound('::')).toBe(true);
    expect(isLanBound('192.168.1.20')).toBe(true);
    expect(isLanBound('127.0.0.1')).toBe(false);
    expect(isLanBound('::1')).toBe(false);
    expect(isLanBound(null)).toBe(false);
  });

  it('builds port-qualified IPv4 URLs for every non-loopback adapter', () => {
    const urls = lanInviteUrls(3000);
    for (const url of urls) {
      expect(url).toMatch(/^http:\/\/\d+\.\d+\.\d+\.\d+:3000$/);
    }
    expect(lanInviteUrls(0)).toEqual([]);
  });

  it('GET /api/lobby/network reports loopback listeners as LAN-disabled', async () => {
    const app = Fastify();
    await app.register(lobbyRoutes);
    await app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const { port } = app.server.address() as { port: number };
      const res = await fetch(`http://127.0.0.1:${port}/api/lobby/network`);
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        lanEnabled: boolean;
        port: number;
        urls: string[];
      };
      expect(data).toMatchObject({ lanEnabled: false, port, urls: [] });
    } finally {
      await app.close();
    }
  });
});

describe('v1.20: LAN lobby join by invite code', () => {
  let app: FastifyInstance;
  let wsUrl: string;
  const sockets: WebSocket[] = [];

  beforeEach(async () => {
    app = Fastify();
    await app.register(lobbyRoutes);
    await app.register(lobbyWebsocketPlugin);
    await app.listen({ port: 0 });
    const addr = app.server.address() as { port: number };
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

  async function createHost(client: Client): Promise<LobbyView> {
    client.send({ type: 'lobby:create', name: 'Хост', maxPlayers: 3, mode: 'coop' });
    const created = await client.next((m) => m.type === 'lobby:created');
    if (created.type !== 'lobby:created') throw new Error('expected lobby:created');
    return created.lobby;
  }

  it('exposes a short invite code and joins with it case-insensitively', async () => {
    const host = await connect();
    const lobby = await createHost(host);
    expect(lobby.inviteCode).toHaveLength(8);
    expect(lobby.id.startsWith(lobby.inviteCode)).toBe(true);

    const guest = await connect();
    guest.send({
      type: 'lobby:join',
      lobbyId: lobby.inviteCode.toUpperCase(),
      name: 'Гость',
    });
    const joined = await guest.next((m) => m.type === 'lobby:joined');
    if (joined.type !== 'lobby:joined') throw new Error('expected lobby:joined');
    expect(joined.lobby.players.map((p) => p.name)).toEqual(['Хост', 'Гость']);
  });

  it('accepts a unique 4+ character prefix and rejects unknown or short refs', async () => {
    const host = await connect();
    const lobby = await createHost(host);

    const guest = await connect();
    guest.send({ type: 'lobby:join', lobbyId: lobby.id.slice(0, 4), name: 'Гость' });
    const joined = await guest.next((m) => m.type === 'lobby:joined');
    expect(joined.type).toBe('lobby:joined');

    const late = await connect();
    late.send({ type: 'lobby:join', lobbyId: 'zzzz', name: 'Опоздавший' });
    const missing = await late.next((m) => m.type === 'lobby:error');
    expect(missing).toMatchObject({ error: 'not_found' });

    late.send({ type: 'lobby:join', lobbyId: 'ab', name: 'Опоздавший' });
    const tooShort = await late.next(
      (m) => m.type === 'lobby:error' && late.messages.filter((x) => x.type === 'lobby:error').length > 1,
    );
    expect(tooShort).toMatchObject({ error: 'not_found' });
  });
});
