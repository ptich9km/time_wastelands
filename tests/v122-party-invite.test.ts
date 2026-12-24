// v1.22: right-click party invite from "Players nearby" — REST pushes a
// lobby:invite message over the target's /ws/player socket.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import WebSocket from 'ws';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { createCharacter } from '../server/game/entities/character';
import {
  createSession,
  registerAccount,
  SESSION_COOKIE,
  setSessionCharacter,
} from '../server/auth/accounts';
import { installCharacterContext } from '../server/api/auth';
import { lobbyRoutes } from '../server/api/lobby';
import { lobbyWebsocketPlugin } from '../server/ws/lobby';
import { playerWebsocketPlugin } from '../server/ws/player';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

function cookie(token: string): string {
  return `${SESSION_COOKIE}=${token}`;
}

async function waitOpen(ws: WebSocket): Promise<void> {
  if (ws.readyState === WebSocket.OPEN) return;
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
}

/** Shapes of the lobby pushes this test waits for. */
interface WsMessage {
  type: string;
  lobby?: { id: string };
  invite?: { lobbyId: string; inviteCode: string; fromName: string };
}

function waitMessage(ws: WebSocket, type: string, timeoutMs = 3000): Promise<WsMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${type} message`)), timeoutMs);
    const onMessage = (raw: WebSocket.RawData) => {
      const message = JSON.parse(raw.toString()) as WsMessage;
      if (message?.type !== type) return;
      clearTimeout(timer);
      ws.off('message', onMessage);
      resolve(message);
    };
    ws.on('message', onMessage);
  });
}

describe('v1.22 LAN nearby party invite', () => {
  let db: Database.Database;
  let app: FastifyInstance;
  let baseUrl: string;
  let wsUrl: string;
  const sockets: WebSocket[] = [];

  beforeEach(async () => {
    db = openDb(':memory:');
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as never);
    installCharacterContext(app);
    await app.register(lobbyRoutes);
    await app.register(lobbyWebsocketPlugin);
    await app.register(playerWebsocketPlugin);
    await app.listen({ port: 0, host: '127.0.0.1' });
    const addr = app.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsUrl = `ws://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    for (const ws of sockets) ws.terminate();
    sockets.length = 0;
    await app.close();
    db.close();
  });

  async function makePlayer(login: string, name: string) {
    const account = registerAccount(db, login, 'secret1');
    if (!account.ok) throw new Error('account failed');
    const character = createCharacter(db, {
      name,
      startLocationId: gameData.world.startLocationId,
      accountId: account.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const token = createSession(db, account.account.id);
    setSessionCharacter(db, token, character.id);
    return { character, token };
  }

  it('pushes a lobby:invite to the target and reports offline targets', async () => {
    const host = await makePlayer('host', 'Хозяин');
    const guest = await makePlayer('guest', 'Гость');
    const outsider = await makePlayer('outsider', 'Лишний');

    const hostLobbyWs = new WebSocket(`${wsUrl}/ws/lobby`, {
      headers: { cookie: cookie(host.token) },
    });
    sockets.push(hostLobbyWs);
    await waitOpen(hostLobbyWs);
    const createdPromise = waitMessage(hostLobbyWs, 'lobby:created');
    hostLobbyWs.send(
      JSON.stringify({ type: 'lobby:create', name: 'Хозяин', maxPlayers: 4, mode: 'coop' }),
    );
    const created = await createdPromise;
    const lobbyId = created.lobby!.id as string;

    const guestPlayerWs = new WebSocket(`${wsUrl}/ws/player`, {
      headers: { cookie: cookie(guest.token) },
    });
    sockets.push(guestPlayerWs);
    const helloPromise = waitMessage(guestPlayerWs, 'hello');
    await waitOpen(guestPlayerWs);
    await helloPromise;

    const invitePromise = waitMessage(guestPlayerWs, 'lobby:invite');
    const res = await fetch(`${baseUrl}/api/lobby/invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: cookie(host.token),
      },
      body: JSON.stringify({ characterId: guest.character.id }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    const pushed = await invitePromise;
    expect(pushed.invite).toMatchObject({
      lobbyId,
      inviteCode: lobbyId.slice(0, 8),
      fromCharacterId: host.character.id,
      fromName: 'Хозяин',
      mode: 'coop',
      playersCount: 1,
    });

    // A player with no open /ws/player socket is reported offline.
    guestPlayerWs.close();
    await new Promise<void>((resolve) => guestPlayerWs.once('close', () => resolve()));
    const offline = await fetch(`${baseUrl}/api/lobby/invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: cookie(host.token),
      },
      body: JSON.stringify({ characterId: guest.character.id }),
    });
    expect(offline.status).toBe(409);
    expect(await offline.json()).toMatchObject({ error: 'target_offline' });

    // A character without a room cannot invite.
    const noLobby = await fetch(`${baseUrl}/api/lobby/invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: cookie(outsider.token),
      },
      body: JSON.stringify({ characterId: guest.character.id }),
    });
    expect(noLobby.status).toBe(409);
    expect(await noLobby.json()).toMatchObject({ error: 'not_in_lobby' });
  });
});
