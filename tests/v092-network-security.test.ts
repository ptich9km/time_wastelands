// v0.92: network target model — localhost-only legacy/bootstrap, console
// account administration, throttled registration and battle participant
// access checks.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { WebSocket } from 'ws';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { ServerConfigSchema } from '../server/schemas/server-config';
import { installCharacterContext, authRoutes } from '../server/api/auth';
import { charactersRoutes } from '../server/api/characters';
import { battleRoutes } from '../server/api/battle';
import { battleWebsocketPlugin } from '../server/ws/battle';
import { testingApiAllowed } from '../server/api/testing';
import { runAccountCommand } from '../server/admin/console';
import { createCharacter } from '../server/game/entities/character';
import { buildBattleState } from '../server/game/battle/start';
import { createBattle } from '../server/db/battle-repo';
import {
  SESSION_COOKIE,
  clearAccountSessions,
  createSession,
  listAccountsAdmin,
  registerAccount,
  setAccountBanned,
  setAccountPassword,
  setSessionCharacter,
} from '../server/auth/accounts';
import {
  isLocalRequest,
  isLoopbackAddress,
  isLoopbackHost,
} from '../server/auth/locality';
import {
  recordRegisterAttempt,
  resetLoginRateLimits,
} from '../server/auth/rate-limit';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData: GameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const START = gameData.world.startLocationId;

function cookieOf(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value ?? '').split(';')[0] ?? '';
}

async function makeAuthApp(
  db: Database.Database,
  registration?: 'open' | 'closed',
): Promise<FastifyInstance> {
  const app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  if (registration) {
    app.decorate('serverConfig', ServerConfigSchema.parse({ server: { registration } }));
  }
  installCharacterContext(app);
  await app.register(authRoutes);
  await app.register(charactersRoutes);
  return app;
}

describe('v0.92 locality helpers', () => {
  it('recognizes loopback addresses and hosts', () => {
    expect(isLoopbackAddress('127.0.0.1')).toBe(true);
    expect(isLoopbackAddress('127.8.9.10')).toBe(true);
    expect(isLoopbackAddress('::1')).toBe(true);
    expect(isLoopbackAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isLoopbackAddress('192.168.1.25')).toBe(false);
    expect(isLoopbackAddress('8.8.8.8')).toBe(false);
    expect(isLoopbackAddress(undefined)).toBe(false);
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('0.0.0.0')).toBe(false);
    expect(isLoopbackHost('::')).toBe(false);
  });

  it('uses req.ip (proxy-aware) before the raw socket address', () => {
    expect(isLocalRequest({ ip: '10.0.0.4', socket: { remoteAddress: '127.0.0.1' } })).toBe(false);
    expect(isLocalRequest({ ip: '127.0.0.1', socket: { remoteAddress: '10.0.0.4' } })).toBe(true);
    expect(isLocalRequest({ socket: { remoteAddress: '::1' } })).toBe(true);
    expect(isLocalRequest({ socket: { remoteAddress: '10.0.0.4' } })).toBe(false);
  });
});

describe('v0.92 fail-closed auth and registration', () => {
  let db: Database.Database;
  let app: FastifyInstance;

  beforeEach(async () => {
    resetLoginRateLimits();
    db = openDb(':memory:');
    app = await makeAuthApp(db);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('keeps zero-account legacy mode localhost-only', async () => {
    createCharacter(db, { name: 'Старый', startLocationId: START, items: gameData.items.items });
    const local = await app.inject({ method: 'GET', url: '/api/characters' });
    expect(local.statusCode).toBe(200);

    const remote = await app.inject({
      method: 'GET',
      url: '/api/characters',
      remoteAddress: '192.168.1.50',
    });
    expect(remote.statusCode).toBe(403);
    expect(remote.json().error).toBe('local_only');
  });

  it('rejects remote bootstrap of the first account but allows local bootstrap', async () => {
    createCharacter(db, { name: 'Сирота', startLocationId: START, items: gameData.items.items });
    const remote = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      remoteAddress: '192.168.1.50',
      payload: { login: 'intruder', password: 'secret1' },
    });
    expect(remote.statusCode).toBe(403);
    expect(remote.json().error).toBe('local_bootstrap_required');

    const local = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'owner', password: 'secret1' },
    });
    expect(local.statusCode).toBe(201);
    expect(cookieOf(local)).toMatch(/^tw_sid=/);
    expect(local.json().characters[0].name).toBe('Сирота');

    // After the first account, LAN registration is open by default.
    const guest = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      remoteAddress: '192.168.1.50',
      payload: { login: 'guest', password: 'secret2' },
    });
    expect(guest.statusCode).toBe(201);
  });

  it('refuses public registration when registration = closed', async () => {
    const closed = await makeAuthApp(db, 'closed');
    try {
      const first = await closed.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { login: 'owner', password: 'secret1' },
      });
      expect(first.statusCode).toBe(201);
      const remote = await closed.inject({
        method: 'POST',
        url: '/api/auth/register',
        remoteAddress: '192.168.1.50',
        payload: { login: 'guest', password: 'secret2' },
      });
      expect(remote.statusCode).toBe(403);
      expect(remote.json().error).toBe('registration_closed');

      // Console account creation bypasses the closed web registration.
      const created = registerAccount(db, 'console_user', 'secret3');
      expect(created.ok).toBe(true);
      const login = await closed.inject({
        method: 'POST',
        url: '/api/auth/login',
        remoteAddress: '192.168.1.50',
        payload: { login: 'console_user', password: 'secret3' },
      });
      expect(login.statusCode).toBe(200);
    } finally {
      await closed.close();
    }
  });

  it('throttles repeated registration attempts per IP', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { login: 'owner', password: 'secret1' },
    });
    const ip = '10.0.0.9';
    for (let i = 0; i < 20; i += 1) recordRegisterAttempt(ip);
    const blocked = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      remoteAddress: ip,
      payload: { login: 'spam', password: 'secret2' },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error).toBe('too_many_attempts');
  });

  it('runs console account commands against the local DB', () => {
    const lines: string[] = [];
    const run = (...args: string[]) => runAccountCommand(db, args, (line) => lines.push(line));

    run('list');
    expect(lines.at(-1)).toContain('Аккаунтов нет');
    run('create', 'console_hero', 'secret1');
    expect(lines.at(-1)).toContain('Аккаунт создан');
    run('list');
    expect(lines.at(-1)).toContain('console_hero');
    expect(lines.at(-1)).toContain('персонажей: 0');
    run('kick', 'console_hero');
    expect(lines.at(-1)).toBe('Сессий завершено: 0');
    run('ban', 'console_hero');
    expect(listAccountsAdmin(db)[0].banned).toBe(true);
    run('unban', 'console_hero');
    expect(listAccountsAdmin(db)[0].banned).toBe(false);
    run('passwd', 'console_hero', 'secret2');
    expect(lines.at(-1)).toContain('Пароль изменён');
    run('kick', 'nobody');
    expect(lines.at(-1)).toBe('Аккаунт не найден.');
  });

  it('supports console account list, password reset, kick and ban', async () => {
    const account = registerAccount(db, 'hero', 'secret1');
    expect(account.ok).toBe(true);
    if (!account.ok) return;
    const character = createCharacter(db, {
      name: 'Герой',
      startLocationId: START,
      accountId: account.account.id,
      items: gameData.items.items,
    });
    const token = createSession(db, account.account.id);
    setSessionCharacter(db, token, character.id);

    const listed = listAccountsAdmin(db);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      login: 'hero',
      banned: false,
      characters: 1,
      sessions: 1,
    });

    const reset = await app.inject({
      method: 'GET',
      url: '/api/characters',
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
    });
    expect(reset.statusCode).toBe(200);

    expect(setAccountPassword(db, 'hero', '123')).toBe('invalid_password');
    expect(setAccountPassword(db, 'missing', 'secret2')).toBe('not_found');
    expect(setAccountPassword(db, 'hero', 'secret2')).toBe('ok');
    // Password reset invalidates existing sessions.
    const oldSession = await app.inject({
      method: 'GET',
      url: '/api/characters',
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
    });
    expect(oldSession.statusCode).toBe(401);
    const oldPassword = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { login: 'hero', password: 'secret1' },
    });
    expect(oldPassword.statusCode).toBe(401);
    const newLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { login: 'hero', password: 'secret2' },
    });
    expect(newLogin.statusCode).toBe(200);

    const liveToken = createSession(db, account.account.id);
    expect(clearAccountSessions(db, 'hero')).toBe(2);
    expect(clearAccountSessions(db, 'missing')).toBeNull();
    const kicked = await app.inject({
      method: 'GET',
      url: '/api/characters',
      headers: { cookie: `${SESSION_COOKIE}=${liveToken}` },
    });
    expect(kicked.statusCode).toBe(401);

    expect(setAccountBanned(db, 'hero', true)).toBe(true);
    expect(listAccountsAdmin(db)[0].banned).toBe(true);
    const bannedLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { login: 'hero', password: 'secret2' },
    });
    expect(bannedLogin.statusCode).toBe(403);
    expect(bannedLogin.json().error).toBe('banned');
    expect(setAccountBanned(db, 'hero', false)).toBe(true);
    const unbanned = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { login: 'hero', password: 'secret2' },
    });
    expect(unbanned.statusCode).toBe(200);
  });
});

describe('v0.92 battle participant access', () => {
  let db: Database.Database;
  let app: FastifyInstance;

  beforeEach(async () => {
    resetLoginRateLimits();
    db = openDb(':memory:');
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    installCharacterContext(app);
    await app.register(battleRoutes);
    await app.register(battleWebsocketPlugin);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('lets only participants read or act on an account-mode battle', async () => {
    const hostAccount = registerAccount(db, 'host', 'secret1');
    const outsiderAccount = registerAccount(db, 'outsider', 'secret2');
    expect(hostAccount.ok).toBe(true);
    expect(outsiderAccount.ok).toBe(true);
    if (!hostAccount.ok || !outsiderAccount.ok) return;

    const host = createCharacter(db, {
      name: 'Хост',
      startLocationId: 'ash_road',
      accountId: hostAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const outsider = createCharacter(db, {
      name: 'Чужой',
      startLocationId: 'ash_road',
      accountId: outsiderAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const hostToken = createSession(db, hostAccount.account.id);
    setSessionCharacter(db, hostToken, host.id);
    const outsiderToken = createSession(db, outsiderAccount.account.id);
    setSessionCharacter(db, outsiderToken, outsider.id);

    const rootMob = gameData.mobs.mobs.find((mob) => mob.id === 'pipe_rat')!;
    const battle = buildBattleState(
      db,
      gameData.world,
      host,
      [rootMob],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    createBattle(db, battle);

    const hostView = await app.inject({
      method: 'GET',
      url: `/api/battle/${battle.id}`,
      headers: { cookie: `${SESSION_COOKIE}=${hostToken}` },
    });
    expect(hostView.statusCode).toBe(200);

    const foreignView = await app.inject({
      method: 'GET',
      url: `/api/battle/${battle.id}`,
      headers: { cookie: `${SESSION_COOKIE}=${outsiderToken}` },
    });
    expect(foreignView.statusCode).toBe(403);
    expect(foreignView.json().error).toBe('forbidden_battle');

    const foreignHighlight = await app.inject({
      method: 'GET',
      url: `/api/battle/${battle.id}/highlight?action=move`,
      headers: { cookie: `${SESSION_COOKIE}=${outsiderToken}` },
    });
    expect(foreignHighlight.statusCode).toBe(403);

    const foreignAction = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/action`,
      headers: { cookie: `${SESSION_COOKIE}=${outsiderToken}` },
      payload: { action: { type: 'endTurn' }, lang: 'ru' },
    });
    expect(foreignAction.statusCode).toBe(403);

    const foreignAbandon = await app.inject({
      method: 'POST',
      url: `/api/battle/${battle.id}/abandon`,
      headers: { cookie: `${SESSION_COOKIE}=${outsiderToken}` },
    });
    expect(foreignAbandon.statusCode).toBe(403);
  });

  it('closes a battle websocket for a non-participant account', async () => {
    const hostAccount = registerAccount(db, 'wshost', 'secret1');
    const outsiderAccount = registerAccount(db, 'wsout', 'secret2');
    expect(hostAccount.ok).toBe(true);
    expect(outsiderAccount.ok).toBe(true);
    if (!hostAccount.ok || !outsiderAccount.ok) return;

    const host = createCharacter(db, {
      name: 'Хост',
      startLocationId: 'ash_road',
      accountId: hostAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const outsider = createCharacter(db, {
      name: 'Чужой',
      startLocationId: 'ash_road',
      accountId: outsiderAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const outsiderToken = createSession(db, outsiderAccount.account.id);
    setSessionCharacter(db, outsiderToken, outsider.id);

    const rootMob = gameData.mobs.mobs.find((mob) => mob.id === 'pipe_rat')!;
    const battle = buildBattleState(
      db,
      gameData.world,
      host,
      [rootMob],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    createBattle(db, battle);

    await app.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/battle/${battle.id}?lang=ru`, {
      headers: { cookie: `${SESSION_COOKIE}=${outsiderToken}` },
    });
    try {
      const code = await new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('ws close timeout')), 3000);
        ws.on('close', (value) => {
          clearTimeout(timer);
          resolve(value);
        });
        ws.on('error', (error) => {
          clearTimeout(timer);
          reject(error);
        });
      });
      expect(code).toBe(4003);
    } finally {
      ws.terminate();
    }
  });
});

describe('v0.92 test API locality guard', () => {
  it('allows the test API on loopback or explicit remote override only', () => {
    expect(testingApiAllowed('127.0.0.1', { MCP_TEST_API: '1' })).toBe(true);
    expect(testingApiAllowed('0.0.0.0', { MCP_TEST_API: '1' })).toBe(false);
    expect(
      testingApiAllowed('0.0.0.0', { MCP_TEST_API: '1', MCP_TEST_API_ALLOW_REMOTE: '1' }),
    ).toBe(true);
    expect(testingApiAllowed('127.0.0.1', {})).toBe(false);
  });
});
