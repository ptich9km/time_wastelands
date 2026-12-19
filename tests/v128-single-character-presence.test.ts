// v1.28: a single-character account used to work through authHook's fallback
// without sessions.character_id ever being set. LAN presence keys on that
// column, so the other player could not see the child in "Players nearby".

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { installCharacterContext, authRoutes } from '../server/api/auth';
import { charactersRoutes } from '../server/api/characters';
import {
  createSession,
  registerAccount,
  SESSION_COOKIE,
  setSessionCharacter,
} from '../server/auth/accounts';
import { createCharacter } from '../server/game/entities/character';
import { listPresentCharacters } from '../server/db/presence-repo';
import { resetLoginRateLimits } from '../server/auth/rate-limit';

const gameData = loadGameData(path.resolve('data'));
const START = gameData.world.startLocationId;

function cookieHeader(token: string): string {
  return `${SESSION_COOKIE}=${token}`;
}

function sessionCookieToken(setCookie: unknown): string {
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  const first = String(raw ?? '').split(';')[0] ?? '';
  return first.startsWith(`${SESSION_COOKIE}=`) ? first.slice(SESSION_COOKIE.length + 1) : '';
}

describe('v1.28 single-character LAN presence', () => {
  let db: Database.Database;
  let app: FastifyInstance;

  beforeEach(async () => {
    resetLoginRateLimits();
    db = openDb(':memory:');
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    installCharacterContext(app);
    await app.register(authRoutes);
    await app.register(charactersRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('persists the implicit single-character selection on the first protected request', async () => {
    const parentAccount = registerAccount(db, 'parent', 'secret1');
    const childAccount = registerAccount(db, 'child', 'secret1');
    expect(parentAccount.ok).toBe(true);
    expect(childAccount.ok).toBe(true);
    if (!parentAccount.ok || !childAccount.ok) return;
    const parent = createCharacter(db, {
      name: 'Родитель',
      startLocationId: START,
      accountId: parentAccount.account.id,
      items: gameData.items.items,
    });
    const child = createCharacter(db, {
      name: 'Ребёнок',
      startLocationId: START,
      accountId: childAccount.account.id,
      items: gameData.items.items,
    });

    const parentToken = createSession(db, parentAccount.account.id);
    setSessionCharacter(db, parentToken, parent.id);
    // Simulate an old single-character login: session exists, character_id NULL.
    const childToken = createSession(db, childAccount.account.id);

    expect(listPresentCharacters(db, START, parent.id)).toHaveLength(0);

    const res = await app.inject({
      method: 'GET',
      url: '/api/characters',
      headers: { cookie: cookieHeader(childToken) },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().activeCharacterId).toBe(child.id);

    const row = db
      .prepare('SELECT character_id FROM sessions WHERE token = ?')
      .get(childToken) as { character_id: number | null };
    expect(row.character_id).toBe(child.id);
    expect(listPresentCharacters(db, START, parent.id)).toContainEqual(
      expect.objectContaining({ id: child.id, name: 'Ребёнок' }),
    );
  });

  it('sets session character_id when a single-character account logs in', async () => {
    const account = registerAccount(db, 'solo', 'secret1');
    expect(account.ok).toBe(true);
    if (!account.ok) return;
    const character = createCharacter(db, {
      name: 'Одиночка',
      startLocationId: START,
      accountId: account.account.id,
      items: gameData.items.items,
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { login: 'solo', password: 'secret1' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().activeCharacterId).toBe(character.id);
    const token = sessionCookieToken(res.headers['set-cookie']);
    expect(token).toBeTruthy();
    const row = db
      .prepare('SELECT character_id FROM sessions WHERE token = ?')
      .get(token) as { character_id: number | null };
    expect(row.character_id).toBe(character.id);
  });

  it('backfills session character_id when /api/auth/me auto-selects the only character', async () => {
    const account = registerAccount(db, 'meuser', 'secret1');
    expect(account.ok).toBe(true);
    if (!account.ok) return;
    const character = createCharacter(db, {
      name: 'Одиночка-2',
      startLocationId: START,
      accountId: account.account.id,
      items: gameData.items.items,
    });
    const token = createSession(db, account.account.id);

    const res = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: cookieHeader(token) },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().activeCharacterId).toBe(character.id);
    const row = db
      .prepare('SELECT character_id FROM sessions WHERE token = ?')
      .get(token) as { character_id: number | null };
    expect(row.character_id).toBe(character.id);
  });
});
