// v1.19: AI pressure — armor/medkits, killer/miner coordination, host heat,
// 2-hour respawn, economic pressure, guild bounty hunters and metrics.

import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { listAgents, saveAgent, getAgent } from '../server/db/agent-repo';
import { addAgentItem, getAgentItemQty } from '../server/db/agent-item-repo';
import { getShopState } from '../server/db/shop-repo';
import { listFeedEvents } from '../server/db/feed-repo';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  AGENT_LOT_MARKUP,
  AGENT_LOT_PRICE_MAX_MULT,
  AGENT_LOT_PRICE_MIN_MULT,
  AGENT_RESPAWN_MS,
  AGENT_TICK_MS,
  agentArmor,
  agentBattlePack,
  agentLotPrice,
  agentMinerOffers,
  agentToMob,
  ensureAgents,
  ensureAgentTick,
  markAgentsDeadForBattle,
  pressureShopStock,
  rollAgentAmbush,
} from '../server/game/world/agents';
import {
  addHostHeat,
  getHostHeat,
  heatAmbushMultiplier,
  heatPackBonus,
  setHostHeat,
} from '../server/game/world/agent-heat';
import { getAgentMetrics, recordMetricEvent } from '../server/game/world/agent-metrics';
import {
  BOUNTY_DURATION_MS,
  BOUNTY_GUILD_ID,
  getActiveBounty,
  issueGuildBountyIfNeeded,
  resolveBountyKilled,
} from '../server/game/world/agent-bounty';
import { buildMobParticipant } from '../server/game/battle/start';
import { agentRoutes } from '../server/api/agents';
import { worldRoutes } from '../server/api/world';
import { MINER_BUY_PRICE_MULT, MINER_SELL_PRICE_MULT } from '../server/game/world/nearby-trade';
import type { BattleState } from '../server/game/battle/state';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Наблюдатель',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  ensureAgents(db, gameData, () => 0.5);
});

afterEach(() => {
  db.close();
});

function killer(level = 1, gearTier = 1) {
  const agent = listAgents(db).find((entry) => entry.archetype === 'killer')!;
  agent.level = level;
  agent.gearTier = gearTier;
  agent.hp = 40 + level * 10;
  agent.hpMax = agent.hp;
  return agent;
}

describe('v1.19 agent armor and medkits', () => {
  it('gives agents best-in-slot allowed armor and battle medkit charges', () => {
    const agent = killer(12, 4);
    const armor = agentArmor(agent, gameData.items.items);
    expect(armor.torso).toBeTruthy();
    expect(armor.arms || armor.head || armor.legs).toBeTruthy();
    for (const id of Object.values(armor)) {
      if (!id) continue;
      const item = gameData.items.items.find((entry) => entry.id === id)!;
      expect(item.type).toBe('armor');
      expect((item.requirements as { level?: number }).level ?? 1).toBeLessThanOrEqual(agent.level);
      expect(item.tags.some((tag) => tag.startsWith('faction:') || tag === 'gm')).toBe(false);
    }
    const mob = agentToMob(agent, gameData.items.items);
    expect(mob.equipment?.armor.torso).toBe(armor.torso);
    expect(mob.loot.guaranteed.some((entry) => entry.itemId === 'medkit')).toBe(true);
    const participant = buildMobParticipant(mob, 'mob_1', { q: 0, r: 0 });
    expect(participant.equipment.armor.torso).toBe(armor.torso);
    expect(participant.medkitCharges).toBeGreaterThanOrEqual(1);

    const low = killer(1, 1);
    const lowMob = agentToMob(low, gameData.items.items);
    const lowParticipant = buildMobParticipant(lowMob, 'mob_2', { q: 0, r: 0 });
    expect(lowParticipant.medkitCharges).toBe(1);
  });
});

describe('v1.19 agent respawn timer', () => {
  it('keeps a defeated agent dead for two hours', () => {
    expect(AGENT_RESPAWN_MS).toBe(2 * 60 * 60 * 1000);
    const agent = killer();
    const state = {
      participants: [{ kind: 'mob', refId: `agent_${agent.id}`, hp: 0 }],
    } as unknown as BattleState;
    markAgentsDeadForBattle(db, state, () => 0.9, 10_000);
    expect(getAgent(db, agent.id)!.deadAt).not.toBeNull();
    ensureAgentTick(db, gameData, 10_000 + AGENT_TICK_MS + 1, () => 0.9);
    expect(getAgent(db, agent.id)!.deadAt).not.toBeNull();
    ensureAgentTick(db, gameData, 10_000 + AGENT_RESPAWN_MS + 1, () => 0.9);
    const revived = getAgent(db, agent.id)!;
    expect(revived.deadAt).toBeNull();
    expect(revived.hp).toBe(revived.hpMax);
  });
});

describe('v1.19 killer and miner coordination', () => {
  it('forms miner crews and heat-scaled killer packs', () => {
    const mine = gameData.world.locations.find((loc) => loc.type === 'mine')!.id;
    const all = listAgents(db);
    const miners = all.filter((agent) => agent.archetype === 'miner').slice(0, 3);
    for (const miner of miners) {
      miner.locationId = mine;
      saveAgent(db, miner);
    }
    expect(agentBattlePack(db, miners[0]!, 0).map((a) => a.id).sort()).toEqual(
      miners.map((a) => a.id).sort(),
    );

    const killers = all.filter((agent) => agent.archetype === 'killer').slice(0, 3);
    for (const k of killers) {
      k.locationId = 'ash_road';
      saveAgent(db, k);
    }
    expect(agentBattlePack(db, killers[0]!, 0)).toHaveLength(2);
    expect(agentBattlePack(db, killers[0]!, 80)).toHaveLength(3);
    expect(heatPackBonus(0)).toBe(0);
    expect(heatPackBonus(80)).toBe(2);
  });

  it('pulls the miner crew into a battle started through the API', async () => {
    const mine = gameData.world.locations.find((loc) => loc.type === 'mine')!.id;
    const miners = listAgents(db).filter((agent) => agent.archetype === 'miner').slice(0, 3);
    for (const miner of miners) {
      miner.locationId = mine;
      saveAgent(db, miner);
    }
    updateCharacter(db, { id: 1, location_id: mine });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(agentRoutes);
    const res = await app.inject({
      method: 'POST',
      url: `/api/agents/${miners[0]!.id}/attack`,
      payload: {},
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().allyIds.length).toBeGreaterThanOrEqual(1);
    await app.close();
  });
});

describe('v1.19 host heat', () => {
  it('rises from hostile actions, decays per hour and feeds ambush pressure', () => {
    const now = 1_800_000_000_000;
    expect(getHostHeat(db, 1, now).value).toBe(0);
    const raised = addHostHeat(db, 1, 60, now);
    expect(raised.value).toBe(60);
    expect(heatAmbushMultiplier(60)).toBeCloseTo(1.6);
    const later = getHostHeat(db, 1, now + 60 * 60 * 1000);
    expect(later.value).toBe(50);
    expect(heatAmbushMultiplier(later.value)).toBeCloseTo(1.5);
    db.prepare("UPDATE characters SET outlaw_until = ? WHERE id = 1").run(
      new Date(now + 2 * 60 * 60 * 1000).toISOString(),
    );
    expect(getHostHeat(db, 1, now).value).toBe(80);
    setHostHeat(db, 1, 10, now);
    expect(getHostHeat(db, 1, now).value).toBe(30);
  });
});

describe('v1.19 economic pressure', () => {
  it('lets a producer buy NPC shelf stock and raise inflation', () => {
    const producer = listAgents(db).find((agent) => agent.archetype === 'producer')!;
    producer.wealth = 1000;
    saveAgent(db, producer);
    const shop = gameData.shops.shops.find((entry) => entry.locationId === producer.homeId)!;
    let picked: typeof producer | null = null;
    for (const candidate of listAgents(db).filter((a) => a.archetype === 'producer')) {
      candidate.wealth = 1000;
      saveAgent(db, candidate);
      if (pressureShopStock(db, gameData, candidate, () => 0, 10_000)) {
        picked = candidate;
        break;
      }
    }
    expect(picked).toBeTruthy();
    const targetShop = gameData.shops.shops.find((entry) => entry.locationId === picked!.homeId)!;
    const firstStates = getShopState(db, targetShop.id);
    const touched = firstStates.find((row) => row.inflation > 0)!;
    expect(touched).toBeTruthy();
    const stockBefore = touched.stock;
    const itemBefore = getAgentItemQty(db, picked!.id, touched.itemId);
    expect(pressureShopStock(db, gameData, picked!, () => 0, 10_000)).toBe(true);
    const after = getShopState(db, targetShop.id).find((row) => row.itemId === touched.itemId)!;
    expect(after.stock).toBe(stockBefore - 1);
    expect(after.inflation).toBeGreaterThan(touched.inflation);
    expect(getAgentItemQty(db, picked!.id, touched.itemId)).toBe(itemBefore + 1);
    expect(shop).toBeTruthy();
  });

  it('marks up producer lots and makes miners sell resources above base price', () => {
    expect(AGENT_LOT_MARKUP).toBeGreaterThan(1);
    expect(MINER_SELL_PRICE_MULT).toBeGreaterThan(1);
    expect(MINER_BUY_PRICE_MULT).toBeLessThan(0.65);
    const miner = listAgents(db).find((agent) => agent.archetype === 'miner')!;
    miner.gearTier = 4;
    addAgentItem(db, miner.id, 'scrap_metal', 2);
    const offers = agentMinerOffers(db, miner, gameData.items.items);
    const scrap = gameData.items.items.find((item) => item.id === 'scrap_metal')!;
    expect(offers.find((offer) => offer.itemId === 'scrap_metal')?.price).toBe(
      Math.max(1, Math.round(scrap.price * MINER_SELL_PRICE_MULT)),
    );

    ensureAgentTick(db, gameData, 1_000, () => 0.01);
    const producer = listAgents(db).find((agent) => agent.archetype === 'producer')!;
    const producedLot = db
      .prepare('SELECT * FROM shop_lots WHERE seller_id = -1 ORDER BY id DESC LIMIT 1')
      .get() as { item_id: string; price: number } | undefined;
    expect(producer).toBeTruthy();
    if (producedLot) {
      const item = gameData.items.items.find((entry) => entry.id === producedLot.item_id)!;
      expect(producedLot.price).toBeGreaterThanOrEqual(
        Math.max(1, Math.round(item.price * AGENT_LOT_PRICE_MIN_MULT)),
      );
      expect(producedLot.price).toBeLessThanOrEqual(
        Math.max(1, Math.round(item.price * AGENT_LOT_PRICE_MAX_MULT)),
      );
      const seedPrices = new Set(
        [1, 2, 3, 7, 11].map((agentId) => agentLotPrice(item.price, `${agentId}:${item.id}:0`)),
      );
      expect(seedPrices.size).toBeGreaterThan(1);
    }
  });
});

describe('v1.19 guild bounty hunters', () => {
  it('issues a bounty at high heat, prioritizes the hunter for ambush and pays on kill', () => {
    const now = 1_800_000_000_000;
    updateCharacter(db, { id: 1, level: 5, location_id: 'ash_road' });
    setHostHeat(db, 1, 70, now);
    const character = getCharacter(db, 1)!;
    const issued = issueGuildBountyIfNeeded(db, gameData, character, now);
    expect(issued).not.toBeNull();
    expect(issued!.guildId).toBe(BOUNTY_GUILD_ID);
    expect(issued!.reward).toBeGreaterThan(100);
    expect(Date.parse(issued!.expiresAt)).toBe(now + BOUNTY_DURATION_MS);
    const hunter = getAgent(db, issued!.agentId)!;
    expect(hunter.locationId).toBe('ash_road');
    expect(hunter.aggression).toBe(100);
    expect(listFeedEvents(db).some((event) => event.kind === 'bounty_issued')).toBe(true);

    const ambush = rollAgentAmbush(db, 'ash_road', () => 0, 1, 1);
    expect(ambush?.id).toBe(hunter.id);
    const resolved = resolveBountyKilled(db, 1, hunter.id, now + 1000, 'Наблюдатель');
    expect(resolved?.reward).toBe(issued!.reward);
    expect(getActiveBounty(db, 1, now + 1000)).toBeNull();
    expect(listFeedEvents(db).some((event) => event.kind === 'bounty_killed')).toBe(true);
  });

  it('exposes heat, bounty and agent marks in the location API', async () => {
    updateCharacter(db, { id: 1, location_id: 'ash_road' });
    setHostHeat(db, 1, 75);
    ensureAgents(db, gameData, () => 0.5);
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(worldRoutes);
    const res = await app.inject({ method: 'GET', url: '/api/location/ash_road?lang=ru' });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.hostHeat).toBeGreaterThan(70);
    expect(body.activeBounty).toBeTruthy();
    expect(body.agents.some((agent: { bounty?: boolean }) => agent.bounty === true)).toBe(true);
    await app.close();
  });
});

describe('v1.19 AI pressure metrics', () => {
  it('records rolling events, exposes gauges and serves the metrics endpoint', async () => {
    const now = Date.now();
    recordMetricEvent(db, 'ambush', now);
    recordMetricEvent(db, 'agent_killed', now);
    recordMetricEvent(db, 'economic_pressure', now);
    recordMetricEvent(db, 'bounty_issued', now);
    const metrics = getAgentMetrics(db, gameData, { now, characterId: 1 });
    expect(metrics.hour.ambushes).toBe(1);
    expect(metrics.hour.agentsKilled).toBe(1);
    expect(metrics.hour.economicActions).toBe(1);
    expect(metrics.hour.bountiesIssued).toBe(1);
    expect(metrics.agents.total).toBe(125);
    expect(metrics.agents.alive).toBe(125);
    expect(metrics.agents.producers).toBe(10);
    expect(metrics.agents.miners).toBe(40);
    expect(metrics.agents.killers).toBe(75);
    expect(metrics.market).toHaveProperty('agentLots');

    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(agentRoutes);
    const res = await app.inject({ method: 'GET', url: '/api/agents/metrics' });
    expect(res.statusCode).toBe(200);
    expect(res.json().agents.total).toBe(125);
    await app.close();
  });
});
