// v1.03: balance sprint + LAN lobby battles + action rate limits.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import WebSocket from 'ws';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { getPerkBonuses, PERK_BUY_MULT_FLOOR, PERK_SELL_MULT_CEIL } from '../server/game/entities/perk';
import {
  consumeActionRateLimit,
  actionScopeForPath,
  resetActionRateLimits,
  resetLoginRateLimits,
} from '../server/auth/rate-limit';
import { installActionRateLimit } from '../server/auth/action-rate-limit';
import { getBattle } from '../server/db/battle-repo';
import { createCharacter } from '../server/game/entities/character';
import {
  createSession,
  registerAccount,
  SESSION_COOKIE,
  setSessionCharacter,
} from '../server/auth/accounts';
import { lobbyRoutes } from '../server/api/lobby';
import { lobbyWebsocketPlugin, type LobbyEvent } from '../server/ws/lobby';
import { addItem, equipItem } from '../server/db/inventory-repo';
import { runWithCharacter } from '../server/db/context';

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT, 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

describe('v1.03 trade perk stack caps', () => {
  const tradePerks = [
    'trader',
    'silver_tongue',
    'charm',
    'rich_man',
    'negotiator',
    'magnate',
    'fixer',
    'wasteland_king',
  ];

  it('caps the full trade chain at -50% buy / +50% sell', () => {
    const bonuses = getPerkBonuses(tradePerks, gameData.perks.perks);
    expect(bonuses.buyPriceMult).toBe(PERK_BUY_MULT_FLOOR);
    expect(bonuses.sellPriceMult).toBe(PERK_SELL_MULT_CEIL);
    // A single weak perk is not clamped.
    const single = getPerkBonuses(['silver_tongue'], gameData.perks.perks);
    expect(single.sellPriceMult).toBeCloseTo(1.1);
  });

  it('aggregates weapon_damage_bonus ranges (value..valueMax) per category', () => {
    const bonuses = getPerkBonuses(
      ['billy_kid_1', 'billy_kid_2', 'billy_kid_3'],
      gameData.perks.perks,
    );
    expect(bonuses.weaponDamageMin.light).toBe(3);
    expect(bonuses.weaponDamageMax.light).toBe(6);
  });
});

describe('v1.03 new mobs and spawn tables', () => {
  const mobs = gameData.mobs.mobs;
  const byId = new Map(mobs.map((mob) => [mob.id, mob]));

  it('fills the empty high levels 11/13/17/21/24', () => {
    const levels = new Set(mobs.map((mob) => mob.level));
    for (const level of [11, 13, 17, 21, 24]) {
      expect(levels.has(level), `level ${level}`).toBe(true);
    }
  });

  it('ships sprites for every new mob', () => {
    for (const id of ['cinder_dog', 'steel_ripper', 'spore_stalker', 'rust_titan', 'plague_wraith']) {
      expect(fs.existsSync(path.join(ROOT, 'client', 'assets', 'mobs', `${id}.png`)), id).toBe(true);
      expect(
        fs.existsSync(path.join(ROOT, 'client', 'assets', 'mobs', `${id}_golden.png`)),
        `${id}_golden`,
      ).toBe(true);
    }
  });

  it('keeps every location spawn inside its levelRange', () => {
    const violations: string[] = [];
    for (const loc of gameData.world.locations) {
      for (const row of loc.spawnTable) {
        const mob = byId.get(row.mobId);
        if (!mob) continue;
        if (mob.level < loc.levelRange[0] || mob.level > loc.levelRange[1]) {
          violations.push(`${loc.id}:${row.mobId}(${mob.level})`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});

describe('v1.03 action rate limits', () => {
  beforeEach(() => {
    resetLoginRateLimits();
    resetActionRateLimits();
  });

  it('maps only economy/battle POST routes', () => {
    expect(actionScopeForPath('POST', '/api/battle/abc/action')).toBe('battle');
    expect(actionScopeForPath('POST', '/api/shop/zarya_shop/buy')).toBe('shop');
    expect(actionScopeForPath('POST', '/api/craft')).toBe('craft');
    expect(actionScopeForPath('POST', '/api/inventory/drop')).toBe('inventory');
    expect(actionScopeForPath('POST', '/api/testing/battle')).toBeNull();
    expect(actionScopeForPath('GET', '/api/shop/zarya_shop')).toBeNull();
  });

  it('allows up to the limit per identity and returns 429 afterwards', async () => {
    const app = Fastify();
    installActionRateLimit(app);
    app.post('/api/shop/:id/buy', async () => ({ ok: true }));
    await app.ready();
    const headers = { cookie: `${SESSION_COOKIE}=burst-test-token` };
    let last = 0;
    for (let i = 0; i < 41; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/shop/zarya_shop/buy',
        headers,
        payload: {},
      });
      last = res.statusCode;
      if (i < 40) expect(res.statusCode).toBe(200);
    }
    expect(last).toBe(429);
    // A different session is not affected.
    const other = await app.inject({
      method: 'POST',
      url: '/api/shop/zarya_shop/buy',
      headers: { cookie: `${SESSION_COOKIE}=other-token` },
      payload: {},
    });
    expect(other.statusCode).toBe(200);
    await app.close();
  });

  it('refuses a full bucket', () => {
    resetActionRateLimits();
    const scope = 'craft' as const;
    for (let i = 0; i < 30; i += 1) {
      expect(consumeActionRateLimit(scope, 'unit')).toBe(true);
    }
    expect(consumeActionRateLimit(scope, 'unit')).toBe(false);
  });
});

interface WsClient {
  ws: WebSocket;
  messages: LobbyEvent[];
  send(message: Record<string, unknown>): void;
  next(predicate: (message: LobbyEvent) => boolean, timeoutMs?: number): Promise<LobbyEvent>;
}

function wsClient(ws: WebSocket): WsClient {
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

function openSocket(url: string, cookie?: string): Promise<WebSocket> {
  const ws = cookie ? new WebSocket(url, { headers: { cookie } }) : new WebSocket(url);
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

describe('v1.03 LAN lobby battles', () => {
  let db: Database.Database;
  let app: FastifyInstance;
  let wsUrl: string;
  const sockets: WebSocket[] = [];

  beforeEach(async () => {
    db = openDb(':memory:');
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(lobbyRoutes);
    await app.register(lobbyWebsocketPlugin, { gmEventIntervalMs: 0 });
    await app.listen({ port: 0 });
    const addr = app.server.address() as { port: number };
    wsUrl = `ws://127.0.0.1:${addr.port}/ws/lobby`;
  });

  afterEach(async () => {
    for (const ws of sockets) ws.terminate();
    sockets.length = 0;
    await app.close();
    db.close();
  });

  function seedPlayer(login: string, name: string, locationId: string) {
    const account = registerAccount(db, login, 'secret123');
    if (!account.ok) throw new Error('account');
    const character = createCharacter(db, {
      name,
      startLocationId: locationId,
      accountId: account.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    const token = createSession(db, account.account.id);
    setSessionCharacter(db, token, character.id);
    // Equip a weapon so co-op lobby battles pass the armed check.
    runWithCharacter(character.id, () => {
      const weapon = addItem(db, 'rusty_pipe', 1, null, [], true);
      equipItem(db, character, weapon.id, { items: gameData.items });
    });
    return { character, token, cookie: `${SESSION_COOKIE}=${token}`, login };
  }

  async function connect(cookie: string): Promise<WsClient> {
    const ws = await openSocket(wsUrl, cookie);
    sockets.push(ws);
    return wsClient(ws);
  }

  async function startLobby(
    host: WsClient,
    guest: WsClient,
    mode: 'coop' | 'pvp',
  ): Promise<void> {
    host.send({ type: 'lobby:create', name: 'Host', maxPlayers: 2, mode });
    const created = await host.next((m) => m.type === 'lobby:created');
    if (created.type !== 'lobby:created') throw new Error('no created');
    guest.send({ type: 'lobby:join', lobbyId: created.lobby.id, name: 'Guest' });
    await guest.next((m) => m.type === 'lobby:joined');
    host.send({ type: 'lobby:ready', ready: true });
    guest.send({ type: 'lobby:ready', ready: true });
    await host.next(
      (m) => m.type === 'lobby:update' && m.lobby.players.every((p) => p.ready),
    );
    host.send({ type: 'lobby:start' });
    const started = await host.next((m) => m.type === 'lobby:started');
    if (started.type !== 'lobby:started') throw new Error('no started');
    await guest.next((m) => m.type === 'lobby:started');
  }

  it('starts a co-op lobby battle with both players on the player side', async () => {
    const hostPlayer = seedPlayer('host1', 'Хост', 'ash_road');
    const guestPlayer = seedPlayer('guest1', 'Гость', 'ash_road');
    const host = await connect(hostPlayer.cookie);
    const guest = await connect(guestPlayer.cookie);
    await startLobby(host, guest, 'coop');
    host.send({ type: 'lobby:battle:start' });
    const evt = await host.next((m) => m.type === 'lobby:battle');
    if (evt.type !== 'lobby:battle') throw new Error('no battle');
    expect(evt.mode).toBe('coop');
    await guest.next((m) => m.type === 'lobby:battle' && m.battleId === evt.battleId);
    const state = getBattle(db, evt.battleId)!;
    const players = state.participants.filter((p) => p.kind === 'player');
    expect(players).toHaveLength(2);
    expect(players.every((p) => (p.side ?? 'player') === 'player')).toBe(true);
    expect(state.participants.some((p) => p.kind === 'mob')).toBe(true);
    expect(state.context.mode).toBe('coop');
  });

  it('starts a PvP lobby battle with players on opposing sides', async () => {
    const hostPlayer = seedPlayer('host2', 'Хост', 'zarya');
    const guestPlayer = seedPlayer('guest2', 'Гость', 'zarya');
    const host = await connect(hostPlayer.cookie);
    const guest = await connect(guestPlayer.cookie);
    await startLobby(host, guest, 'pvp');
    host.send({ type: 'lobby:battle:start' });
    const evt = await host.next((m) => m.type === 'lobby:battle');
    if (evt.type !== 'lobby:battle') throw new Error('no battle');
    expect(evt.mode).toBe('pvp');
    await guest.next((m) => m.type === 'lobby:battle' && m.battleId === evt.battleId);
    const state = getBattle(db, evt.battleId)!;
    const players = state.participants.filter((p) => p.kind === 'player');
    expect(players).toHaveLength(2);
    expect(players.some((p) => p.side === 'enemy')).toBe(true);
    expect(players.some((p) => (p.side ?? 'player') === 'player')).toBe(true);
    expect(state.participants.some((p) => p.kind === 'mob')).toBe(false);
    expect(state.context.mode).toBe('pvp');
    expect(state.roundDeadlineAt).toBeTruthy();
  });

  it('only the host can start the lobby battle and PvP needs two players', async () => {
    const hostPlayer = seedPlayer('host3', 'Хост', 'zarya');
    const host = await connect(hostPlayer.cookie);
    host.send({ type: 'lobby:create', name: 'Solo', maxPlayers: 2, mode: 'pvp' });
    const created = await host.next((m) => m.type === 'lobby:created');
    if (created.type !== 'lobby:created') throw new Error('no created');
    host.send({ type: 'lobby:ready', ready: true });
    await host.next((m) => m.type === 'lobby:update' && m.lobby.players[0].ready);
    host.send({ type: 'lobby:start' });
    await host.next((m) => m.type === 'lobby:started');
    host.send({ type: 'lobby:battle:start' });
    const err = await host.next((m) => m.type === 'lobby:error');
    expect(err).toMatchObject({ error: 'need_players' });
  });
});
