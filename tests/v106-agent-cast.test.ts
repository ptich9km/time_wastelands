// v1.18: the default world cast is 125 simulated players (10 producers, 40
// miners, 75 killers), older saves top up to the same count without replacing
// existing agents, and every bot stays alive at full health after a world tick.

import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { listAgents, saveAgent } from '../server/db/agent-repo';
import {
  AGENT_COUNT,
  AGENT_TICK_MS,
  ensureAgents,
  ensureAgentTick,
} from '../server/game/world/agents';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Кастинг',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
});

afterEach(() => {
  db.close();
});

describe('v1.06 default agent cast', () => {
  it('seeds 125 bots with 10 producers, 40 miners and 75 killers', () => {
    expect(AGENT_COUNT).toBe(125);
    const dicts = loadI18n(DATA_DIR);
    for (let i = 0; i < AGENT_COUNT; i += 1) {
      expect(dicts.ru[`agent.${i}.name` as keyof typeof dicts.ru], `ru ${i}`).toBeTruthy();
      expect(dicts.en[`agent.${i}.name` as keyof typeof dicts.en], `en ${i}`).toBeTruthy();
    }
    ensureAgents(db, gameData, () => 0.5);
    const agents = listAgents(db);
    expect(agents).toHaveLength(125);
    const counts = { producer: 0, miner: 0, killer: 0 };
    for (const agent of agents) counts[agent.archetype] += 1;
    expect(counts).toEqual({ producer: 10, miner: 40, killer: 75 });
    expect(agents.every((agent) => agent.hp === agent.hpMax && agent.deadAt === null)).toBe(true);
  });

  it('tops up a legacy 16-agent save without touching existing agents', () => {
    ensureAgents(db, gameData, () => 0.5);
    const legacy = listAgents(db).slice(0, 16);
    const removed = listAgents(db).slice(16).map((agent) => agent.id);
    db.prepare(`DELETE FROM agent_items WHERE agent_id IN (${removed.map(() => '?').join(',')})`).run(
      ...removed,
    );
    db.prepare(`DELETE FROM world_agents WHERE id IN (${removed.map(() => '?').join(',')})`).run(
      ...removed,
    );
    const first = legacy[0]!;
    first.level = 11;
    first.wealth = 4321;
    saveAgent(db, first);
    ensureAgents(db, gameData, () => 0.5);
    const after = listAgents(db);
    expect(after).toHaveLength(125);
    const kept = after.find((agent) => agent.id === first.id)!;
    expect(kept.level).toBe(11);
    expect(kept.wealth).toBe(4321);
    expect(new Set(after.map((agent) => agent.nameKey)).size).toBe(125);
  });

  it('keeps all 125 bots whole after a due tick', () => {
    ensureAgents(db, gameData, () => 0.5);
    const first = listAgents(db)[0]!;
    first.hp = 1;
    saveAgent(db, first);
    ensureAgentTick(db, gameData, 1_000, () => 0.9);
    ensureAgentTick(db, gameData, 1_000 + AGENT_TICK_MS + 1, () => 0.9);
    // v1.72: the tick also seeds the 64 faction patrols; the original cast
    // stays at AGENT_COUNT non-patrol bots.
    const agents = listAgents(db);
    expect(agents.filter((agent) => agent.role !== 'patrol')).toHaveLength(125);
    expect(agents.filter((agent) => agent.role === 'patrol')).toHaveLength(64);
    for (const agent of agents) {
      expect(agent.deadAt).toBeNull();
      expect(agent.hp).toBe(agent.hpMax);
    }
  });
});
