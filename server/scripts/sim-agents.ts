// v1.04perf: world-agent performance harness.
// Seeds 100/200/500 simulated players in a temp WAL database, runs real
// ensureAgentTick passes and measures the HTTP read paths (/api/world,
// /api/location/:id, /api/feed).
//
// Env:
//   AGENT_BENCH_COUNTS=125,250       bot counts to test
//   AGENT_BENCH_TICKS=30             simulated one-minute ticks per count
//   AGENT_BENCH_DIR=.tools           temp DB directory (removed afterwards)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import Fastify from 'fastify';
import { openDb } from '../db';
import { loadGameData } from '../schemas/loader';
import { loadI18n, setI18n } from '../i18n';
import { createCharacter } from '../game/entities/character';
import { insertAgent, listAgents } from '../db/agent-repo';
import { addAgentItem } from '../db/agent-item-repo';
import {
  ensureAgents,
  ensureAgentTick,
  AGENT_TICK_MS,
  seededAgentFaction,
  seededAgentRole,
} from '../game/world/agents';
import { installCharacterContext } from '../api/auth';
import { worldRoutes } from '../api/world';
import { feedRoutes } from '../api/feed';

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const TEMP_DIR = process.env.AGENT_BENCH_DIR ?? path.resolve('.tools');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const cities = gameData.world.locations.filter((l) => l.type === 'city');
const ARCH = ['producer','producer','producer','producer','producer','producer','miner','miner','miner','miner','miner','killer','killer','killer','killer','killer'];
const PROF = ['scavenger','mercenary','stalker','medic','engineer','trader'];

function percentile(sorted: number[], p: number) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return sorted[idx];
}

async function bench(N: number, ticks: number) {
  const file = path.join(TEMP_DIR, `agent-bench-${N}.db`);
  for (const f of [file, `${file}-wal`, `${file}-shm`]) if (fs.existsSync(f)) fs.unlinkSync(f);
  const db = openDb(file);
  createCharacter(db, {
    name: `Bench${N}`,
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
    newGame: true,
  });
  ensureAgents(db, gameData, () => 0.5);
  const existing = listAgents(db).length;
  const insert = db.transaction(() => {
    for (let i = existing; i < N; i += 1) {
      const home = cities[i % cities.length]!;
      const archetype = ARCH[i % ARCH.length]! as 'producer' | 'miner' | 'killer';
      const level = 1 + (i % 22); // stress: all level bands
      const role = seededAgentRole(i, archetype);
      const factionId = seededAgentFaction(role, home.controllingFaction);
      const id = insertAgent(db, {
        nameKey: `agent.${i % 16}.name`,
        profession: PROF[i % PROF.length]!,
        archetype,
        role,
        level,
        xp: 0,
        hp: 40 + level * 10,
        hpMax: 40 + level * 10,
        locationId: home.id,
        homeId: home.id,
        factionId,
        wealth: level * 40,
        gearTier: Math.min(8, Math.max(1, Math.ceil(level / 3))),
        aggression: role === 'guard' || archetype === 'killer' ? 40 : 5,
        stamina: 100,
        deadAt: null,
        respawnAt: null,
        lastTickAt: null,
        outlawUntil: null,
      });
      addAgentItem(db, id, 'medkit', 1);
      if (archetype === 'producer') {
        for (const [item, qty] of [['scrap_metal',8],['polymer',4],['sulfur',2],['wood',4],['leather',2],['resin',2],['coal',2],['bandage',2],['ammo_light',3]] as const) {
          addAgentItem(db, id, item, qty);
        }
      }
      if (archetype === 'miner') {
        for (const [item, qty] of [['scrap_metal',4],['wood',3],['polymer',2],['sulfur',1]] as const) {
          addAgentItem(db, id, item, qty);
        }
      }
    }
  });
  insert();
  const count = db.prepare('SELECT COUNT(*) AS c FROM world_agents').get() as { c: number };
  console.log(`\n=== N=${count.c} (ticks=${ticks}) ===`);
  const seedStart = 1_700_000_000_000;
  const times: number[] = [];
  for (let t = 0; t < ticks; t += 1) {
    const now = seedStart + t * (AGENT_TICK_MS + 1);
    const s = performance.now();
    ensureAgentTick(db, gameData, now);
    times.push(performance.now() - s);
  }
  const sorted = [...times].sort((a,b) => a-b);
  const sum = times.reduce((a,b) => a+b, 0);
  const stats = {
    agents: count.c,
    ticks,
    totalMs: +sum.toFixed(1),
    avgMs: +(sum / ticks).toFixed(2),
    medianMs: +percentile(sorted, 0.5).toFixed(2),
    p95Ms: +percentile(sorted, 0.95).toFixed(2),
    maxMs: +sorted[sorted.length - 1]!.toFixed(2),
    firstTickMs: +times[0]!.toFixed(2),
  };
  console.log('tick:', JSON.stringify(stats));

  // Steady-state "no tick due" check cost + HTTP read routes.
  const noTickTimes: number[] = [];
  for (let i = 0; i < 50; i += 1) {
    const now = seedStart + ticks * (AGENT_TICK_MS + 1) + 1000;
    const s = performance.now();
    ensureAgentTick(db, gameData, now);
    noTickTimes.push(performance.now() - s);
  }
  const noTickSorted = [...noTickTimes].sort((a,b)=>a-b);
  console.log('ensureAgentTick (not due):', JSON.stringify({
    avgMs: +(noTickTimes.reduce((a,b)=>a+b,0)/noTickTimes.length).toFixed(3),
    p95Ms: +percentile(noTickSorted, 0.95).toFixed(3),
    maxMs: +noTickSorted[noTickSorted.length-1]!.toFixed(3),
  }));

  const app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  installCharacterContext(app);
  await app.register(worldRoutes);
  await app.register(feedRoutes);
  await app.ready();
  for (const url of ['/api/world', `/api/location/${cities[0]!.id}`, '/api/feed']) {
    const rt: number[] = [];
    let status = 0;
    for (let i = 0; i < 10; i += 1) {
      const s = performance.now();
      const res = await app.inject({ method: 'GET', url });
      rt.push(performance.now() - s);
      status = res.statusCode;
    }
    const rs = [...rt].sort((a,b)=>a-b);
    console.log(`GET ${url} [${status}]:`, JSON.stringify({
      avgMs: +(rt.reduce((a,b)=>a+b,0)/rt.length).toFixed(1),
      p95Ms: +percentile(rs, 0.95).toFixed(1),
      maxMs: +rs[rs.length-1]!.toFixed(1),
    }));
  }
  await app.close();

  const feed = (db.prepare('SELECT COUNT(*) AS c FROM world_feed').get() as { c: number }).c;
  const lots = (db.prepare('SELECT COUNT(*) AS c FROM shop_lots').get() as { c: number }).c;
  const orders = (db.prepare('SELECT COUNT(*) AS c FROM shop_buy_orders').get() as { c: number }).c;
  const items = (db.prepare('SELECT COUNT(*) AS c FROM agent_items').get() as { c: number }).c;
  const dead = (db.prepare('SELECT COUNT(*) AS c FROM world_agents WHERE dead_at IS NOT NULL').get() as { c: number }).c;
  const wounded = (db.prepare('SELECT COUNT(*) AS c FROM world_agents WHERE hp != hp_max').get() as { c: number }).c;
  const metas = (db.prepare('SELECT COUNT(*) AS c FROM meta').get() as { c: number }).c;
  const dbBytes = fs.statSync(file).size + (fs.existsSync(`${file}-wal`) ? fs.statSync(`${file}-wal`).size : 0);
  const agentsAfter = listAgents(db);
  const levelSum = agentsAfter.reduce((s,a)=>s+a.level, 0);
  console.log('db:', JSON.stringify({ feed, lots, orders, agentItems: items, dead, wounded, meta: metas, bytes: dbBytes, avgLevel: +(levelSum/agentsAfter.length).toFixed(2) }));
  db.close();
  for (const f of [file, `${file}-wal`, `${file}-shm`]) if (fs.existsSync(f)) fs.unlinkSync(f);
}

const counts = (process.env.AGENT_BENCH_COUNTS ?? '125,250').split(',').map(Number);
const ticks = Number(process.env.AGENT_BENCH_TICKS ?? 30);
for (const n of counts) await bench(n, ticks);
