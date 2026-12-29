// v1.90: player chat — local/faction channels over REST, live delivery
// over /ws/player, per-session rate limit, faction membership gate, and bot
// chatter emitted from the agent sale hook (live-only, never persisted).

import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import path from 'node:path';
import { WebSocket } from 'ws';
import { openDb } from '../server/db';
import { loadGameData, loadServerConfig } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { authRoutes, installCharacterContext } from '../server/api/auth';
import { installActionRateLimit } from '../server/auth/action-rate-limit';
import { chatRoutes } from '../server/api/chat';
import { factionRoutes } from '../server/api/faction';
import { playerWebsocketPlugin } from '../server/ws/player';
import { fastifyOptions } from '../server/http-options';
import { registerAccount, createSession, setSessionCharacter } from '../server/auth/accounts';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { runWithCharacter } from '../server/db/context';
import { resetActionRateLimits } from '../server/auth/rate-limit';
import { emitAgentSaleChat } from '../server/game/world/agents';
import { addChatMessage, listChatMessages } from '../server/db/chat-repo';
import type { WebSocket as WsSocket } from 'ws';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const serverConfig = loadServerConfig(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

describe('v1.90 chat', () => {
  let app: FastifyInstance;
  const sockets: WsSocket[] = [];

  beforeAll(async () => {
    app = Fastify({ ...fastifyOptions(serverConfig), logger: false });
    app.decorate('db', openDb(':memory:'));
    app.decorate('gameData', gameData as never);
    installCharacterContext(app);
    installActionRateLimit(app);
    await app.register(authRoutes);
    await app.register(chatRoutes);
    await app.register(factionRoutes);
    await app.register(playerWebsocketPlugin);
    await app.listen({ port: 0, host: '127.0.0.1' });
  });

  beforeEach(() => {
    resetActionRateLimits();
  });

  afterAll(async () => {
    for (const ws of sockets) ws.terminate();
    await app.close();
    app.db.close();
  });

  function makePlayer(login: string, name: string) {
    const account = registerAccount(app.db, login, 'secret1');
    if (!account.ok) throw new Error('account failed');
    const character = createCharacter(app.db, {
      name,
      startLocationId: gameData.world.startLocationId,
      accountId: account.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const token = createSession(app.db, account.account.id);
    setSessionCharacter(app.db, token, character.id);
    return { character: getCharacter(app.db, character.id)!, token };
  }

  const cookieOf = (token: string) => `tw_sid=${token}`;

  async function post(token: string, payload: Record<string, unknown>) {
    return app.inject({
      method: 'POST',
      url: '/api/chat',
      headers: { cookie: cookieOf(token) },
      payload,
    });
  }

  async function get(token: string, query: string) {
    return app.inject({
      method: 'GET',
      url: `/api/chat?${query}`,
      headers: { cookie: cookieOf(token) },
    });
  }

  // Attaches the first-message listener before the open resolves, so the
  // connection `hello` is never missed.
  function openSocket(token: string): Promise<{ ws: WsSocket; hello: Promise<Record<string, unknown>> }> {
    const ws = new WebSocket(`ws://127.0.0.1:${(app.server.address() as { port: number }).port}/ws/player`, {
      headers: { cookie: cookieOf(token) },
    });
    sockets.push(ws);
    const hello = nextMessage(ws, 'hello');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('ws open timeout')), 3000);
      ws.on('open', () => { clearTimeout(timer); resolve({ ws, hello }); });
      ws.on('error', (error) => { clearTimeout(timer); reject(error); });
    });
  }

  function nextMessage(ws: WsSocket, type: string): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no ${type} message`)), 3000);
      ws.once('message', (raw) => {
        clearTimeout(timer);
        const parsed = JSON.parse(String(raw));
        if (parsed.type !== type) { reject(new Error(`unexpected ${parsed.type}`)); return; }
        resolve(parsed);
      });
    });
  }

  it('sends and reads a local message; both connected listeners hear it', async () => {
    const a = makePlayer('chat_a', 'Альфа');
    const b = makePlayer('chat_b', 'Бета');
    runWithCharacter(b.character.id, () => {});
    const opened = await openSocket(b.token);
    const wsB = opened.ws;
    await opened.hello;

    const sent = await post(a.token, { channel: 'local', body: 'Привет, пустошь!' });
    expect(sent.statusCode).toBe(200);
    const payload = sent.json();
    expect(payload.message.body).toBe('Привет, пустошь!');

    const pushed = await nextMessage(wsB, 'chat');
    expect((pushed.message as Record<string, unknown>).body).toBe('Привет, пустошь!');
    expect((pushed.message as Record<string, unknown>).fromName).toBe('Альфа');

    const history = await get(b.token, 'channel=local');
    expect(history.statusCode).toBe(200);
    const messages = history.json().messages;
    expect(messages.some((m: { body: string }) => m.body === 'Привет, пустошь!')).toBe(true);
  });

  it('rejects invalid input, wrong channels and non-members', async () => {
    const a = makePlayer('chat_c', 'Гамма');
    expect((await post(a.token, { channel: 'world', body: 'x' })).statusCode).toBe(400);
    expect((await post(a.token, { channel: 'local', body: '   ' })).json().error).toBe('empty_message');
    expect((await post(a.token, { channel: 'local', body: 'x'.repeat(201) })).json().error).toBe('message_too_long');
    expect((await post(a.token, { channel: 'faction', body: 'x' })).json().error).toBe('not_member');
  });

  it('rate limits spam', async () => {
    const a = makePlayer('chat_d', 'Дельта');
    // The chat bucket allows 10 messages per minute; spamming until 429 must
    // happen within 12 tries.
    let got429 = false;
    for (let i = 0; i < 12; i += 1) {
      const res = await post(a.token, { channel: 'local', body: `spam ${i}` });
      if (res.statusCode === 429) { got429 = true; break; }
    }
    expect(got429).toBe(true);
  });

  it('bot sale chatter is a live local push and is never persisted', async () => {
    const a = makePlayer('chat_e', 'Епсилон');
    const opened = await openSocket(a.token);
    const wsA = opened.ws;
    await opened.hello;

    const listeners = emitAgentSaleChat(
      app.db,
      { nameKey: 'agent.0.name', homeId: a.character.location_id },
      { nameKey: 'item.scrap_metal.name' },
      2,
      12,
    );
    // Every socket still open from earlier tests in this same location hears it too.
    expect(listeners).toBeGreaterThanOrEqual(1);
    const pushed = await nextMessage(wsA, 'chat');
    const message = pushed.message as Record<string, unknown>;
    expect(message.body).toBeUndefined();
    expect((message.bot as Record<string, unknown>).template).toBe('chat.bot.agent_sale');

    // Live-only: the local history still has no bot rows.
    const history = await get(a.token, 'channel=local');
    const rows = history.json().messages.filter((m: { fromCharacterId: number | null }) => m.fromCharacterId === null);
    expect(rows).toHaveLength(0);
    expect(listChatMessages(app.db, 'local', { locationId: a.character.location_id }).every(
      (row) => row.fromCharacterId !== null,
    )).toBe(true);
  });

  it('v1.95: messages older than the age window are deleted and never listed', () => {
    const a = makePlayer('chat_f', 'Дельта');
    const locationId = a.character.location_id;
    const fresh = listChatMessages(app.db, 'local', { locationId });
    expect(fresh.length).toBeGreaterThan(0);
    // Backdate one row past the 2-hour window, as if written this morning.
    const stale = fresh[0]!;
    app.db.prepare('UPDATE chat_messages SET created_at = ? WHERE id = ?').run(
      new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
      stale.id,
    );
    // Reads filter stale rows out.
    expect(
      listChatMessages(app.db, 'local', { locationId }).some((row) => row.id === stale.id),
    ).toBe(false);
    // The next send sweeps old rows from the table entirely.
    app.db.prepare(
      `INSERT INTO chat_messages (channel, location_id, faction_id, from_character_id, from_name, body, created_at)
       VALUES ('local', ?, NULL, NULL, NULL, 'stale', ?)`,
    ).run(locationId, new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString());
    app.db.prepare(
      `INSERT INTO chat_messages (channel, location_id, faction_id, from_character_id, from_name, body, created_at)
       VALUES ('local', ?, NULL, NULL, NULL, 'fresh', ?)`,
    ).run(locationId, new Date().toISOString());
    addChatMessage(app.db, { channel: 'local', locationId, fromCharacterId: 1, fromName: 'x', body: 'ping' });
    const bodies = listChatMessages(app.db, 'local', { locationId }).map((row) => row.body);
    expect(bodies).not.toContain('stale');
    expect(bodies).toContain('ping');
  });
});
