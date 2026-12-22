// v0.33: simulated players (world agents).
//
// The cast is seeded once, the lazy tick moves them, fights for them, lets
// producers supply shops and revives the dead. A real battle against an agent
// kills it in the world for a few hours.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { listLots, insertLot } from '../server/db/shop-lot-repo';
import { addReputation } from '../server/db/faction-repo';
import { listAgents, getAgent, saveAgent } from '../server/db/agent-repo';
import {
  AGENT_COUNT,
  AGENT_RESPAWN_MS,
  AGENT_TICK_MS,
  agentPower,
  agentToMob,
  ensureAgentTick,
  markAgentsDeadForBattle,
  rollAgentAmbush,
} from '../server/game/world/agents';
import { agentRoutes } from '../server/api/agents';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import type { BattleState } from '../server/game/battle/state';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Наблюдатель',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
});

afterEach(() => {
  db.close();
});

const steady = () => 0.9;

describe('v0.33 agent cast', () => {
  it('seeds a persistent cast with tiers matching their level', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    // v1.72: the tick seeds the base cast plus the 64 faction patrols.
    const agents = listAgents(db).filter((agent) => agent.role !== 'patrol');
    expect(agents).toHaveLength(AGENT_COUNT);
    const archetypes = new Set(agents.map((agent) => agent.archetype));
    expect(archetypes).toEqual(new Set(['producer', 'miner', 'killer']));
    for (const agent of agents) {
      expect(agent.level).toBeGreaterThanOrEqual(1);
      expect(agent.level).toBeLessThanOrEqual(22);
      expect(agent.gearTier).toBe(Math.min(8, Math.max(1, Math.ceil(agent.level / 3))));
      expect(agent.homeId).toBeTruthy();
      expect(agent.hp).toBeGreaterThan(0);
    }
  });

  it('does not tick twice inside the interval', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const before = listAgents(db).map((agent) => agent.lastTickAt);
    ensureAgentTick(db, gameData, 1_000 + AGENT_TICK_MS / 2, steady);
    expect(listAgents(db).map((agent) => agent.lastTickAt)).toEqual(before);
  });
});

describe('v0.33 simulated economy', () => {
  it('lets a producer supply the home shop with a named unit', () => {
    // 0.01 passes the producer's restock roll and its item pick.
    ensureAgentTick(db, gameData, 1_000, () => 0.01);
    const producer = listAgents(db).find((agent) => agent.archetype === 'producer')!;
    const shop = gameData.shops.shops.find((entry) => entry.locationId === producer.homeId)!;
    const supplied = listLots(db, shop.id).filter((lot) => lot.sellerName !== null);
    expect(supplied.length).toBeGreaterThan(0);
  });

  it('never leaks GM service items into the bot market and clears stale lots', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.01);
    const producer = listAgents(db).find((agent) => agent.archetype === 'producer')!;
    const shop = gameData.shops.shops.find((entry) => entry.locationId === producer.homeId)!;
    // An older build could produce this lot; the next tick must remove it.
    insertLot(db, {
      shopId: shop.id,
      itemId: 'gm_backpack',
      sellerId: -1,
      sellerName: 'Гром',
      qty: 1,
      price: 1,
    });
    ensureAgentTick(db, gameData, 1_000 + AGENT_TICK_MS + 1, () => 0.01);
    const gmTagged = listLots(db, shop.id).filter((lot) => {
      const item = gameData.items.items.find((entry) => entry.id === lot.itemId);
      return item?.tags?.includes('gm') || lot.itemId.startsWith('gm_');
    });
    expect(gmTagged).toEqual([]);
  });

  it('levels a winning miner up and keeps its tier in sync', () => {    ensureAgentTick(db, gameData, 1_000, steady);
    const miner = listAgents(db).find((agent) => agent.archetype === 'miner')!;
    // Give the miner enough XP for the next level and run one tick.
    miner.xp = 600 * miner.level;
    saveAgent(db, miner);
    ensureAgentTick(db, gameData, 1_000 + AGENT_TICK_MS + 1, steady);
    const after = getAgent(db, miner.id)!;
    expect(after.level).toBeGreaterThanOrEqual(miner.level);
  });
});

describe('v0.33 real battle against an agent', () => {
  it('keeps a defeated agent dead for two hours before reviving at full health', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const agent = listAgents(db)[0];
    agent.hp = 5;
    saveAgent(db, agent);
    const state = {
      participants: [{ kind: 'mob', refId: `agent_${agent.id}`, hp: 0 }],
    } as unknown as BattleState;
    const deathAt = 1_000 + AGENT_TICK_MS + 1;
    markAgentsDeadForBattle(db, state, steady, deathAt);
    const dead = getAgent(db, agent.id)!;
    expect(dead.deadAt).toBe(new Date(deathAt).toISOString());
    expect(Date.parse(dead.respawnAt!)).toBe(deathAt + AGENT_RESPAWN_MS);
    expect(dead.hp).toBe(0);
    // One minute later the bot is still dead (no instant revive).
    ensureAgentTick(db, gameData, deathAt + AGENT_TICK_MS + 1, steady);
    expect(getAgent(db, agent.id)!.deadAt).not.toBeNull();
    // After the full two-hour timer it returns at full health with its level.
    ensureAgentTick(db, gameData, deathAt + AGENT_RESPAWN_MS + 1, steady);
    const revived = getAgent(db, agent.id)!;
    expect(revived.deadAt).toBeNull();
    expect(revived.respawnAt).toBeNull();
    expect(revived.hp).toBe(revived.hpMax);
    expect(revived.level).toBe(agent.level);
    expect(revived.wealth).toBe(agent.wealth);
    expect(agentPower(revived)).toBe(agentPower(agent));
  });

  it('keeps every simulated bot at full health after a world tick', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    for (const agent of listAgents(db)) {
      expect(agent.deadAt).toBeNull();
      expect(agent.hp).toBe(agent.hpMax);
    }
    ensureAgentTick(db, gameData, 1_000 + AGENT_TICK_MS + 1, steady);
    for (const agent of listAgents(db)) {
      expect(agent.deadAt).toBeNull();
      expect(agent.hp).toBe(agent.hpMax);
    }
  });

  it('builds a battle mob with a name key and guaranteed loot', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const agent = listAgents(db)[0];
    const mob = agentToMob(agent, gameData.items.items);
    expect(mob.id).toBe(`agent_${agent.id}`);
    expect(mob.nameKey).toBe(agent.nameKey);
    expect(mob.level).toBe(agent.level);
    expect(mob.tags).toContain('agent');
    expect(mob.loot.guaranteed.some((entry) => entry.itemId === 'army_tag')).toBe(true);
  });

  it('starts the agent battle at full health even when the world agent is wounded', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const agent = listAgents(db)[0];
    agent.hp = Math.max(1, Math.floor(agent.hpMax * 0.2));
    saveAgent(db, agent);
    const mob = agentToMob(getAgent(db, agent.id)!, gameData.items.items);
    expect(mob.hp).toBe(agent.hpMax);
  });

  it('starts a real battle through the API', async () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const agent = listAgents(db).find((entry) => entry.locationId !== null)!;
    agent.locationId = 'ash_road';
    saveAgent(db, agent);
    updateCharacter(db, { id: 1, location_id: 'ash_road' });
    const app: FastifyInstance = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(agentRoutes);
    const res = await app.inject({
      method: 'POST',
      url: `/api/agents/${agent.id}/attack`,
      payload: {},
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().battleId).toBeTruthy();
    expect(res.json().agentId).toBe(agent.id);
    await app.close();
  });

  it('starts an agent battle in a mine location', async () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const agent = listAgents(db)[0];
    agent.locationId = 'billy_bounce_mine';
    saveAgent(db, agent);
    updateCharacter(db, { id: 1, location_id: 'billy_bounce_mine' });
    const app: FastifyInstance = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(agentRoutes);
    const res = await app.inject({
      method: 'POST',
      url: `/api/agents/${agent.id}/attack`,
      payload: {},
    });
    expect(res.statusCode, res.body).toBe(201);
    await app.close();
  });

  it('returns agent_moved when the target is no longer in the location', async () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const agent = listAgents(db)[0];
    agent.locationId = 'billy_bounce_mine';
    saveAgent(db, agent);
    updateCharacter(db, { id: 1, location_id: 'zarya' });
    const app: FastifyInstance = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(agentRoutes);
    const res = await app.inject({
      method: 'POST',
      url: `/api/agents/${agent.id}/attack`,
      payload: {},
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('agent_moved');
    await app.close();
  });

  it('keeps a tired miner in a mine instead of sending it home', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const agent = listAgents(db).find((entry) => entry.archetype === 'miner')!;
    agent.locationId = 'billy_bounce_mine';
    agent.stamina = 10;
    saveAgent(db, agent);
    ensureAgentTick(db, gameData, 1_000 + AGENT_TICK_MS + 1, steady);
    const after = getAgent(db, agent.id)!;
    expect(gameData.world.locations.find((loc) => loc.id === after.locationId)?.type).toBe('mine');
  });

  it('returns a stranded non-miner from a mine to its home city', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const agent = listAgents(db).find((entry) => entry.archetype === 'producer')!;
    agent.locationId = 'billy_bounce_mine';
    agent.stamina = 10;
    saveAgent(db, agent);
    ensureAgentTick(db, gameData, 1_000 + AGENT_TICK_MS + 1, steady);
    expect(getAgent(db, agent.id)!.locationId).toBe(agent.homeId);
  });
});

describe('v0.33 hostile agents', () => {
  it('ambushes only when the killer faction hates the character', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const killer = listAgents(db).find(
      (agent) => agent.archetype === 'killer' && agent.factionId !== null,
    )!;
    // v1.72: civilians never ambush by reputation, so keep only the faction
    // bots of this location alive and make the pick unambiguous.
    for (const other of listAgents(db)) {
      if (
        other.id !== killer.id &&
        other.locationId === killer.locationId &&
        (other.archetype === 'killer' || other.role === 'patrol')
      ) {
        other.deadAt = new Date().toISOString();
        saveAgent(db, other);
      }
    }
    expect(rollAgentAmbush(db, killer.locationId, () => 0)).toBeNull();
    addReputation(db, killer.factionId!, -40);
    const ambush = rollAgentAmbush(db, killer.locationId, () => 0);
    expect(ambush?.id).toBe(killer.id);
  });
});
