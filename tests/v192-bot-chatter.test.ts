// v1.92: ambient bot chatter — arrival/departure lines when bots cross a
// listening location, idle role lines, help calls and threats that carry a
// clickable link to the player. Everything is live-only over /ws/player:
// no chat_messages rows, no world_feed rows.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import path from 'node:path';
import { WebSocket, type WebSocket as WsSocket } from 'ws';
import { openDb } from '../server/db';
import { loadGameData, loadServerConfig } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { authRoutes, installCharacterContext } from '../server/api/auth';
import { playerWebsocketPlugin } from '../server/ws/player';
import { fastifyOptions } from '../server/http-options';
import { registerAccount, createSession, setSessionCharacter } from '../server/auth/accounts';
import { createCharacter } from '../server/game/entities/character';
import {
  emitBotTransitChat,
  emitAmbientBotChatter,
  newBotChatterBudget,
} from '../server/game/world/bot-chatter';
import type { WorldAgent } from '../server/db/agent-repo';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

interface AgentRow {
  id: number;
  nameKey: string;
  archetype: 'miner' | 'killer';
  role: 'civilian';
}

describe('v1.92 bot chatter', () => {
  let app: FastifyInstance;
  let token = '';
  let characterId = 0;
  let agentRow: AgentRow;
  const sockets: WsSocket[] = [];
  const pushed: Array<Record<string, unknown>> = [];

  beforeAll(async () => {
    app = Fastify({ ...fastifyOptions(loadServerConfig(DATA_DIR)), logger: false });
    app.decorate('db', openDb(':memory:'));
    app.decorate('gameData', gameData as never);
    installCharacterContext(app);
    await app.register(authRoutes);
    await app.register(playerWebsocketPlugin);
    await app.listen({ port: 0, host: '127.0.0.1' });

    const account = registerAccount(app.db, 'chatter', 'secret1');
    if (!account.ok) throw new Error('account failed');
    const character = createCharacter(app.db, {
      name: 'Слухач',
      startLocationId: gameData.world.startLocationId,
      accountId: account.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    characterId = character.id;
    token = createSession(app.db, account.account.id);
    setSessionCharacter(app.db, token, character.id);
    // Park the listener in zarya where the bots will speak.
    app.db.prepare("UPDATE characters SET location_id = 'zarya' WHERE id = ?").run(characterId);

    const insert = app.db.prepare(
      `INSERT INTO world_agents
         (name_key, profession, archetype, level, hp, hp_max, location_id, home_id,
          faction_id, wealth, gear_tier, aggression, stamina, role)
       VALUES (?, ?, ?, 5, 50, 50, 'zarya', 'zarya', NULL, 0, 1, 0, 100, ?)`,
    );
    agentRow = {
      id: Number(insert.run('agent.0.name', 'scavenger', 'miner', 'civilian').lastInsertRowid),
      nameKey: 'agent.0.name',
      archetype: 'miner',
      role: 'civilian' as const,
    };
    insert.run('agent.50.name', 'mercenary', 'killer', 'civilian');

    // Collecting socket: hello is awaited with a listener attached before
    // the open resolves, every later push lands in `pushed`.
    const ws = new WebSocket(
      `ws://127.0.0.1:${(app.server.address() as { port: number }).port}/ws/player`,
      { headers: { cookie: `tw_sid=${token}` } },
    );
    sockets.push(ws);
    const hello = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no hello')), 3000);
      ws.once('message', (raw) => {
        clearTimeout(timer);
        if (JSON.parse(String(raw)).type === 'hello') resolve();
        else reject(new Error('unexpected first message'));
      });
    });
    ws.on('message', (raw) => {
      const parsed = JSON.parse(String(raw)) as Record<string, unknown>;
      if (parsed.type !== 'hello') pushed.push(parsed);
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('ws open timeout')), 3000);
      ws.on('open', () => { clearTimeout(timer); resolve(); });
      ws.on('error', (error) => { clearTimeout(timer); reject(error); });
    });
    await hello;
  });

  afterAll(async () => {
    for (const ws of sockets) ws.terminate();
    await app.close();
    app.db.close();
  });

  function agent(overrides: Partial<WorldAgent> = {}): WorldAgent {
    return {
      id: agentRow.id,
      nameKey: agentRow.nameKey,
      profession: 'scavenger',
      archetype: 'miner',
      role: agentRow.role,
      level: 5,
      xp: 0,
      hp: 50,
      hpMax: 50,
      locationId: 'zarya',
      homeId: 'zarya',
      factionId: null,
      wealth: 0,
      gearTier: 1,
      aggression: 0,
      stamina: 100,
      deadAt: null,
      respawnAt: null,
      lastTickAt: null,
      outlawUntil: null,
      ...overrides,
    };
  }

  function lastChat(): {
    message: {
      bot: { template: string; params: Record<string, string> };
      fromNameKey: string;
      link: { characterId: number; name: string } | null;
    };
  } {
    const entry = pushed.filter((m) => m.type === 'chat').at(-1);
    expect(entry).toBeTruthy();
    return entry as never;
  }

  /** WS delivery is async: wait until n chat pushes have arrived. */
  async function waitForChats(n: number): Promise<void> {
    const deadline = Date.now() + 3000;
    while (pushed.filter((m) => m.type === 'chat').length < n) {
      if (Date.now() > deadline) throw new Error(`only ${pushed.filter((m) => m.type === 'chat').length} of ${n} chat pushes`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  it('announces an arrival into the listening location', async () => {
    const budget = newBotChatterBudget();
    expect(emitBotTransitChat(app.db, agent(), 'zarya', true, budget)).toBe(true);
    await waitForChats(1);
    const payload = lastChat();
    expect(payload.message.bot.template).toBe('chat.bot.arrive');
    expect(payload.message.fromNameKey).toBe('agent.0.name');
    // Chatter is live-only: no chat_messages row, no world_feed row.
    expect(
      (app.db.prepare('SELECT COUNT(*) AS n FROM chat_messages').get() as { n: number }).n,
    ).toBe(0);
    expect(
      (app.db.prepare("SELECT COUNT(*) AS n FROM world_feed WHERE kind LIKE 'chat%'").get() as { n: number }).n,
    ).toBe(0);
  });

  it('stays silent where nobody listens', () => {
    const budget = newBotChatterBudget();
    expect(emitBotTransitChat(app.db, agent(), 'dead_facility', true, budget)).toBe(false);
    expect(budget.lines).toBe(0);
  });

  it('emits ambient lines and links the player in threats', async () => {
    // Deterministic draws: attempt 1 picks the killer (index 1) and its
    // hostile branch (threat); attempt 2 picks the miner for an idle line.
    let step = 0;
    const rng = () => [0.99, 0.1, 0.0, 0.5][step++] ?? 0.5;
    const killer = agent({
      id: 99,
      archetype: 'killer',
      nameKey: 'agent.50.name',
    });
    const budget = newBotChatterBudget();
    const before = pushed.filter((m) => m.type === 'chat').length;
    emitAmbientBotChatter(app.db, [agent(), killer], rng, budget);
    expect(budget.lines).toBe(2);
    await waitForChats(before + 2);
    // The threat is the first of the two new pushes.
    const threat = pushed.filter((m) => m.type === 'chat')[before] as {
      message: {
        bot: { template: string; params: Record<string, string> };
        link: { characterId: number; name: string } | null;
      };
    };
    expect(threat.message.bot.template).toBe('chat.bot.threat');
    expect(threat.message.bot.params.player).toBe('Слухач');
    expect(threat.message.link?.characterId).toBe(characterId);
    expect(threat.message.link?.name).toBe('Слухач');
  });
});
