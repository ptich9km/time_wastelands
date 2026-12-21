// v1.71: AI producers (traders) gain trade XP while working in their city, so
// they level up like miners and killers instead of staying at their starting
// level forever.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { listAgents, saveAgent } from '../server/db/agent-repo';
import { AGENT_TICK_MS, ensureAgentTick } from '../server/game/world/agents';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Торговец-тест',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
});

afterEach(() => {
  db.close();
});

describe('v1.71 producer trade progression', () => {
  it('gives producers trade XP and levels them up over time', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.5);
    const producers = listAgents(db).filter((agent) => agent.archetype === 'producer');
    expect(producers.length).toBeGreaterThan(0);
    // Start one producer at level 1 so the level-up threshold is reachable in
    // 100 city ticks (3 XP each -> 300 XP > 250 XP).
    const trainee = { ...producers[0]!, level: 1, xp: 0 };
    saveAgent(db, trainee);
    let now = 1_000;
    for (let i = 0; i < 100; i += 1) {
      now += AGENT_TICK_MS + 1;
      ensureAgentTick(db, gameData, now, () => 0.5);
    }
    const after = listAgents(db);
    const grown = after.find((agent) => agent.id === trainee.id)!;
    expect(grown.level).toBeGreaterThan(1);
    for (const agent of after.filter((entry) => entry.archetype === 'producer' && entry.id !== trainee.id)) {
      const before = producers.find((entry) => entry.id === agent.id)!;
      expect(agent.xp + agent.level * 1000).toBeGreaterThan(before.xp + before.level * 1000);
    }
  }, 20_000);

  it('awards extra XP for successful producer sales', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.5);
    const producer = listAgents(db).find((agent) => agent.archetype === 'producer')!;
    const startXp = producer.xp;
    let now = 1_000;
    // A low roll hits the sellProduced branch every time the producer is in
    // the city; expected XP per tick is much higher than the 3 XP passive base.
    for (let i = 0; i < 8; i += 1) {
      now += AGENT_TICK_MS + 1;
      ensureAgentTick(db, gameData, now, () => 0.01);
    }
    const grown = listAgents(db).find((agent) => agent.id === producer.id)!;
    expect(grown.level > producer.level || grown.xp > startXp + 3 * 8).toBe(true);
  }, 20_000);
});
