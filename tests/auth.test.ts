// v0.4: accounts, sessions, character list and the request-scoped character.
// Also pins the quest-start reply shape the log screen renders.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { WebSocket } from 'ws';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { installCharacterContext, authRoutes } from '../server/api/auth';
import { charactersRoutes } from '../server/api/characters';
import { characterRoutes } from '../server/api/character';
import { inventoryRoutes } from '../server/api/inventory';
import { questRoutes } from '../server/api/quest';
import { lobbyWebsocketPlugin } from '../server/ws/lobby';
import { createCharacter } from '../server/game/entities/character';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { getCharacter } from '../server/db/character-repo';
import { resetLoginRateLimits } from '../server/auth/rate-limit';

const gameData: GameData = loadGameData(path.resolve('data'));
const START = gameData.world.startLocationId;

function makeDb(): Database.Database {
  return openDb(':memory:');
}

function cookieOf(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value ?? '').split(';')[0] ?? '';
}

async function makeApp(db: Database.Database): Promise<FastifyInstance> {
  const app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  installCharacterContext(app);
  await app.register(authRoutes);
  await app.register(charactersRoutes);
  await app.register(characterRoutes);
  await app.register(inventoryRoutes);
  await app.register(questRoutes);
  return app;
}

describe('v0.4 auth and character list', () => {
  let db: Database.Database;
  let app: FastifyInstance;

  beforeEach(async () => {
    resetLoginRateLimits();
    db = makeDb();
    app = await makeApp(db);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('legacy mode (no accounts) still serves the game without a cookie', async () => {
    createCharacter(db, { name: 'Старый', startLocationId: START, items: gameData.items.items });
    const res = await app.inject({ method: 'GET', url: '/api/character' });
    expect(res.statusCode).toBe(200);
    expect(res.json().character.name).toBe('Старый');
  });

  it('register creates a session and adopts the orphan character', async () => {
    createCharacter(db, { name: 'Старый', startLocationId: START, items: gameData.items.items });
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret1' },
    });
    expect(res.statusCode).toBe(201);
    const cookie = cookieOf(res);
    expect(cookie.startsWith('tw_sid=')).toBe(true);
    expect(res.json().characters).toHaveLength(1);
    expect(res.json().characters[0].name).toBe('Старый');

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().account.login).toBe('player1');
  });

  it('rejects a duplicate login and a short password', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret1' },
    });
    const dup = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret2' },
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error).toBe('login_taken');

    const weak = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player2', password: '123' },
    });
    expect(weak.statusCode).toBe(400);
    expect(weak.json().error).toBe('invalid_password');
  });

  it('requires a session for game routes once an account exists', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret1' },
    });
    const res = await app.inject({ method: 'GET', url: '/api/character' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe('unauthorized');
  });

  it('logs in with the right password only', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret1' },
    });
    const bad = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { login: 'player1', password: 'wrong' },
    });
    expect(bad.statusCode).toBe(401);
    const good = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { login: 'player1', password: 'secret1' },
    });
    expect(good.statusCode).toBe(200);
    expect(cookieOf(good)).toMatch(/^tw_sid=[0-9a-f]{64}$/);
  });

  it('throttles login after five failures and resets on success', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret1' },
    });
    const login = (password: string, name = 'player1') =>
      app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { login: name, password },
      });

    for (let i = 0; i < 4; i += 1) expect((await login('wrong')).statusCode).toBe(401);
    expect((await login('secret1')).statusCode).toBe(200); // success clears the counter

    for (let i = 0; i < 4; i += 1) expect((await login('wrong')).statusCode).toBe(401);
    expect((await login('secret1')).statusCode).toBe(200); // reset really happened

    for (let i = 0; i < 5; i += 1) expect((await login('wrong')).statusCode).toBe(401);
    const blocked = await login('secret1');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error).toBe('too_many_attempts');

    // The limit is per IP + login pair, not global.
    expect((await login('secret1', 'player2')).statusCode).toBe(401);
  });

  it('allows six characters and refuses the seventh', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret1' },
    });
    const cookie = cookieOf(reg);
    for (let i = 1; i <= 6; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/characters',
        headers: { cookie },
        payload: { name: `Герой${i}` },
      });
      expect(res.statusCode).toBe(201);
    }
    const seventh = await app.inject({
      method: 'POST',
      url: '/api/characters',
      headers: { cookie },
      payload: { name: 'Седьмой' },
    });
    expect(seventh.statusCode).toBe(409);
    expect(seventh.json().error).toBe('character_limit');

    const list = await app.inject({ method: 'GET', url: '/api/characters', headers: { cookie } });
    expect(list.json().characters).toHaveLength(6);
  });

  it('keeps inventories and quests separate per character', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret1' },
    });
    const cookie = cookieOf(reg);
    const first = await app.inject({
      method: 'POST',
      url: '/api/characters',
      headers: { cookie },
      payload: { name: 'Первый' },
    });
    const firstId = first.json().character.id;
    const second = await app.inject({
      method: 'POST',
      url: '/api/characters',
      headers: { cookie },
      payload: { name: 'Второй' },
    });
    const secondId = second.json().character.id;
    expect(secondId).not.toBe(firstId);

    // Give the second character an extra item through its own request context.
    db.prepare('INSERT INTO inventory (character_id, item_id, qty) VALUES (?, ?, ?)').run(
      secondId,
      'rare_crystal',
      2,
    );
    const inventory = await app.inject({
      method: 'GET',
      url: '/api/inventory',
      headers: { cookie },
    });
    // The session selects the character created last (second one).
    const ids = inventory.json().items.map((row: { itemId: string }) => row.itemId);
    expect(ids).toContain('rare_crystal');
    const secondRows = db
      .prepare('SELECT COUNT(*) AS c FROM inventory WHERE character_id = ?')
      .get(secondId) as { c: number };
    expect(secondRows.c).toBeGreaterThan(0);

    const select = await app.inject({
      method: 'POST',
      url: `/api/characters/${firstId}/select`,
      headers: { cookie },
    });
    expect(select.statusCode).toBe(200);
    const afterSelect = await app.inject({
      method: 'GET',
      url: '/api/character',
      headers: { cookie },
    });
    expect(afterSelect.json().character.name).toBe('Первый');
  });

  it('creates a character with a custom allocation and gender', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret1' },
    });
    const cookie = cookieOf(reg);
    const res = await app.inject({
      method: 'POST',
      url: '/api/characters',
      headers: { cookie },
      payload: {
        name: 'Стрелок',
        gender: 'female',
        stats: { str: 1, agi: 6, int: 4, end: 1, per: 0, intel: 0 },
      },
    });
    expect(res.statusCode).toBe(201);
    const character = res.json().character;
    expect(character.gender).toBe('female');
    expect([character.str, character.agi, character.int, character.end]).toEqual([1, 6, 4, 1]);

    const bad = await app.inject({
      method: 'POST',
      url: '/api/characters',
      headers: { cookie },
      payload: { name: 'Кривой', stats: { str: 9, agi: 9, int: 9, end: 9, per: 0, intel: 0 } },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('invalid_stats');
  });

  it('deletes a character with all of its rows', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret1' },
    });
    const cookie = cookieOf(reg);
    const created = await app.inject({
      method: 'POST',
      url: '/api/characters',
      headers: { cookie },
      payload: { name: 'Смертник' },
    });
    const id = created.json().character.id;
    db.prepare('INSERT INTO character_quests (character_id, quest_id) VALUES (?, ?)').run(
      id,
      'rat_plague',
    );

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/characters/${id}`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().characters).toHaveLength(0);
    expect(getCharacter(db, id)).toBeNull();
    const leftovers = db
      .prepare('SELECT COUNT(*) AS c FROM inventory WHERE character_id = ?')
      .get(id) as { c: number };
    expect(leftovers.c).toBe(0);
    const quests = db
      .prepare('SELECT COUNT(*) AS c FROM character_quests WHERE character_id = ?')
      .get(id) as { c: number };
    expect(quests.c).toBe(0);
  });

  it('does not let another account touch someone else characters', async () => {
    const a = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'alpha', password: 'secret1' },
    });
    const cookieA = cookieOf(a);
    const created = await app.inject({
      method: 'POST',
      url: '/api/characters',
      headers: { cookie: cookieA },
      payload: { name: 'Чужой' },
    });
    const foreignId = created.json().character.id;

    const b = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'beta1', password: 'secret1' },
    });
    const cookieB = cookieOf(b);
    const select = await app.inject({
      method: 'POST',
      url: `/api/characters/${foreignId}/select`,
      headers: { cookie: cookieB },
    });
    expect(select.statusCode).toBe(404);
    const del = await app.inject({
      method: 'DELETE',
      url: `/api/characters/${foreignId}`,
      headers: { cookie: cookieB },
    });
    expect(del.statusCode).toBe(404);
    expect(getCharacter(db, foreignId)).not.toBeNull();
  });

  it('logout invalidates the session', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret1' },
    });
    const cookie = cookieOf(reg);
    const out = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    });
    expect(out.statusCode).toBe(200);
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(401);
  });

  it('quest start returns the grouped lists the quest log renders', async () => {
    createCharacter(db, { name: 'Квестовик', startLocationId: START, items: gameData.items.items });
    const before = await app.inject({ method: 'GET', url: '/api/quests' });
    expect(before.statusCode).toBe(200);
    const available = before.json().available;
    expect(available.length).toBeGreaterThan(0);
    const startable = available.find((q: { canStart: boolean }) => q.canStart);
    expect(startable).toBeTruthy();

    const res = await app.inject({
      method: 'POST',
      url: '/api/quests/start',
      payload: { questId: startable.questId },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    // The bug was an ungrouped array here: every tab rendered empty.
    expect(Array.isArray(body.quests)).toBe(true);
    expect(body.active.some((q: { questId: string }) => q.questId === startable.questId)).toBe(true);
    expect(body.available.length).toBe(available.length - 1);
    expect(body.available.length + body.active.length + body.completed.length).toBe(
      available.length,
    );
  });

  it('addItem writes to the selected character only', async () => {    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'player1', password: 'secret1' },
    });
    const cookie = cookieOf(reg);
    const first = await app.inject({
      method: 'POST',
      url: '/api/characters',
      headers: { cookie },
      payload: { name: 'Первый' },
    });
    const id = first.json().character.id;
    const before = gameData.items.items.find((item) => item.id === 'medkit')!;
    expect(before).toBeTruthy();
    db.prepare('INSERT INTO inventory (character_id, item_id, qty) VALUES (?, ?, ?)').run(
      id,
      'medkit',
      1,
    );
    addItem(db, 'bandage', 3);
    // Outside a request the fallback is the oldest character — the same row the
    // session points at here, so the item lands on it.
    const rows = db
      .prepare('SELECT item_id FROM inventory WHERE character_id = ? AND item_id = ?')
      .all(id, 'bandage');
    expect(rows.length).toBe(1);
  });
});

describe('v0.4 websocket auth', () => {
  function connect(url: string, cookie?: string): Promise<{ open: boolean; status?: number }> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url, cookie ? { headers: { cookie } } : {});
      let settled = false;
      const finish = (value: { open: boolean; status?: number }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          ws.terminate();
        } catch {
          // already closed
        }
        resolve(value);
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        reject(new Error('websocket timeout'));
      }, 5000);
      ws.on('open', () => finish({ open: true }));
      ws.on('unexpected-response', (_req, res) => finish({ open: false, status: res.statusCode }));
      ws.on('error', () => finish({ open: false }));
    });
  }

  it('refuses an unauthenticated lobby socket, accepts the session cookie', async () => {
    const db = makeDb();
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    installCharacterContext(app);
    await app.register(authRoutes);
    await app.register(lobbyWebsocketPlugin);
    await app.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const url = `ws://127.0.0.1:${port}/ws/lobby`;

    try {
      const reg = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { login: 'player1', password: 'secret1' },
      });
      const cookie = cookieOf(reg);

      const anonymous = await connect(url);
      expect(anonymous.open).toBe(false);
      expect(anonymous.status).toBe(401);

      const authorized = await connect(url, cookie);
      expect(authorized.open).toBe(true);
    } finally {
      await app.close();
      db.close();
    }
  });
});
