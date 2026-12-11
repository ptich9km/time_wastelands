// Long-horizon simulation harness for the strategic OOS layer.
// It runs the real tick against an in-memory DB and prints map-control
// snapshots at fixed checkpoints, so a balance change can be judged by how the
// board looks after 10, 100 or 300 game days rather than by one tick.
//
// Env:
//   SIM_SCENARIO=bubble10|bubble100|nobubble100|long|all (default all)
//   SIM_DAYS=<n>      game days for `long` (default 300)
//   SIM_DAY_MS=<n>    length of a simulated day (default GAME_DAY_MS = 15 min);
//                     pass 86400000 to simulate 24-hour real days instead
//   SIM_DIAG=1        dump per-location owners, garrisons and hostile borders

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type Database from 'better-sqlite3';
import { openDb } from '../db';
import { loadGameData } from '../schemas/loader';
import {
  bubbleForLocation,
  ensureStrategySeeded,
  ensureStrategyTick,
  STRATEGY_TICK_MS,
} from '../game/world/strategy';
import {
  listFactionStrategies,
  listLocationStrategies,
  listRelations,
} from '../db/strategy-repo';
import { listFeedEvents } from '../db/feed-repo';
import { GAME_DAY_MS } from '../game/entities/faction-front';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(HERE, '..', '..', 'data');
const gameData = loadGameData(DATA_DIR);

const FACTIONS_LIST = ['soviet', 'usa', 'europe', 'china'] as const;
const MAP_COLS = 12;
const MAP_ROWS = 12;
const START = Date.UTC(2026, 0, 1, 0, 0, 0);

function controllerCounts(db: Database.Database) {
  const locations = listLocationStrategies(db);
  const byLoc: Record<string, number> = { neutral: 0 };
  for (const id of FACTIONS_LIST) byLoc[id] = 0;
  for (const state of locations) {
    byLoc[state.controllerId ?? 'neutral'] += 1;
  }

  // Replicate the map wash: every 12x12 cell is owned by the nearest location.
  const stateById = new Map(locations.map((s) => [s.locationId, s]));
  const xs = gameData.world.locations.map((l) => l.coords.x);
  const ys = gameData.world.locations.map((l) => l.coords.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const cellW = (maxX - minX) / MAP_COLS;
  const cellH = (maxY - minY) / MAP_ROWS;
  const byCell: Record<string, number> = { neutral: 0 };
  for (const id of FACTIONS_LIST) byCell[id] = 0;
  for (let row = 0; row < MAP_ROWS; row += 1) {
    for (let col = 0; col < MAP_COLS; col += 1) {
      const x = minX + (col + 0.5) * cellW;
      const y = minY + (row + 0.5) * cellH;
      let best: string | null = null;
      let bestD = Number.POSITIVE_INFINITY;
      for (const loc of gameData.world.locations) {
        const dx = loc.coords.x - x;
        const dy = loc.coords.y - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = loc.id;
        }
      }
      const state = best ? stateById.get(best) : null;
      // map.js uses activeControllerId ?? controllingFaction ?? null
      const controller =
        state?.controllerId ?? gameData.world.locations.find((l) => l.id === best)?.controllingFaction ?? null;
      byCell[controller ?? 'neutral'] += 1;
    }
  }
  return { byLoc, byCell };
}

interface Events {
  capture: number;
  repelled: number;
  truce: number;
  peace: number;
  war: number;
}

function run(label: string, bubbleId: string | null, days: number) {
  const db = openDb(':memory:');
  ensureStrategySeeded(db, gameData);
  const bubble = bubbleForLocation(gameData, bubbleId);
  const dayMs = Number(process.env.SIM_DAY_MS ?? GAME_DAY_MS);
  const totalTicks = Math.round((days * dayMs) / STRATEGY_TICK_MS);
  const checkpoints = new Set([0, 1, 3, 10, 30, days]);
  const events: Events = { capture: 0, repelled: 0, truce: 0, peace: 0, war: 0 };
  let lastFeedId = 0;
  let flips = 0;
  let prevControllers = new Map(
    listLocationStrategies(db).map((s) => [s.locationId, s.controllerId]),
  );

  const snapshots: Array<{ day: number; text: string }> = [];

  function snapshot(day: number) {
    const { byLoc, byCell } = controllerCounts(db);
    const states = listFactionStrategies(db);
    const relations = listRelations(db);
    const locLine = FACTIONS_LIST.map((id) => `${id}:${byLoc[id]}`).join(' ');
    const cellLine = FACTIONS_LIST.map((id) => `${id}:${byCell[id]}`).join(' ');
    const army = states
      .map((s) => `${s.factionId} mil=${s.military} sup=${s.supplies} scrap=${s.scrap} pol=${s.polymer} mor=${s.morale}`)
      .join(' | ');
    const rel = relations.map((r) => `${r.factionA}/${r.factionB}:${r.state}`).join(' ');
    snapshots.push({
      day,
      text:
        `  day ${String(day).padStart(3)}: locations ${locLine} neutral:${byLoc.neutral} | cells ${cellLine} neutral:${byCell.neutral}\n` +
        `           ${army}\n` +
        `           relations ${rel}`,
    });
  }

  snapshot(0);
  let now = START;
  for (let tick = 1; tick <= totalTicks; tick += 1) {
    now += STRATEGY_TICK_MS;
    ensureStrategyTick(db, gameData, now, undefined, bubble);

    const fresh = listFeedEvents(db, 40).filter((e) => e.id > lastFeedId);
    for (const event of fresh) {
      lastFeedId = Math.max(lastFeedId, event.id);
      const kind = event.kind.replace('faction_', '');
      if (kind in events) events[kind as keyof Events] += 1;
    }

    // Count controller flips directly, independent of the feed window.
    const controllers = new Map(
      listLocationStrategies(db).map((s) => [s.locationId, s.controllerId]),
    );
    for (const [id, controller] of controllers) {
      if (prevControllers.get(id) !== controller) flips += 1;
    }
    prevControllers = controllers;

    const day = Math.floor((tick * STRATEGY_TICK_MS) / dayMs);
    if (checkpoints.has(day) && tick === Math.round((day * dayMs) / STRATEGY_TICK_MS)) {
      snapshot(day);
    }
  }

  const { byLoc, byCell } = controllerCounts(db);
  const finalStates = listFactionStrategies(db);
  console.log(`\n=== ${label} — ${days} game days (${totalTicks} ticks, ${dayMs / 60000} min/day) ===`);
  for (const entry of snapshots) console.log(entry.text);
  console.log(
    `  events: captures=${events.capture} repelled=${events.repelled} truce=${events.truce} peace=${events.peace} war=${events.war} | controller flips=${flips}`,
  );
  console.log(
    `  final faction rows: ${finalStates
      .map((s) => `${s.factionId}(mil ${s.military}, sup ${s.supplies}, scrap ${s.scrap}, pol ${s.polymer})`)
      .join(', ')}`,
  );
  console.log(
    `  final map: locations ${JSON.stringify(byLoc)} | cells ${JSON.stringify(byCell)}`,
  );
  if (process.env.SIM_DIAG === '1') {
    const states = listLocationStrategies(db);
    const byId = new Map(gameData.world.locations.map((l) => [l.id, l]));
    const stateById = new Map(states.map((s) => [s.locationId, s]));
    const owners: Record<string, string[]> = {};
    for (const s of states) {
      const key = s.controllerId ?? 'neutral';
      if (!owners[key]) owners[key] = [];
      owners[key].push(`${s.locationId}(g${s.garrison},u${s.unrest})`);
    }
    for (const [key, list] of Object.entries(owners)) {
      console.log(`  ${key}: ${list.join(' ')}`);
    }
    console.log('  neutral neighbors by faction:');
    for (const factionId of FACTIONS_LIST) {
      const border: string[] = [];
      for (const s of states) {
        if (s.controllerId !== factionId) continue;
        const loc = byId.get(s.locationId)!;
        for (const c of loc.connections) {
          const t = stateById.get(c.to);
          if (t && !t.controllerId) border.push(`${c.to}(g${t.garrison})`);
        }
      }
      console.log(`   ${factionId}: ${border.join(' ') || '-'}`);
    }
    console.log('  hostile borders by faction:');
    for (const factionId of FACTIONS_LIST) {
      const border: string[] = [];
      for (const s of states) {
        if (s.controllerId !== factionId) continue;
        const loc = byId.get(s.locationId)!;
        for (const c of loc.connections) {
          const t = stateById.get(c.to);
          if (t && t.controllerId && t.controllerId !== factionId) {
            border.push(`${c.to}:${t.controllerId}(g${t.garrison},u${t.unrest})`);
          }
        }
      }
      console.log(`   ${factionId}: ${border.join(' ') || '-'}`);
    }
    const rel = listRelations(db)
      .map((r) => `${r.factionA}/${r.factionB}:${r.state}(${r.relation})`)
      .join(' ');
    console.log(`  relations ${rel}`);
  }
  db.close();
}

const scenario = process.env.SIM_SCENARIO ?? 'all';
if (scenario === 'all' || scenario === 'bubble10') {
  run('bubble=zarya (player stands in the centre city)', 'zarya', 10);
}
if (scenario === 'all' || scenario === 'bubble100') {
  run('bubble=zarya (player stands in the centre city)', 'zarya', 100);
}
if (scenario === 'all' || scenario === 'nobubble100') {
  run('no bubble (pure OOS, nobody online)', null, 100);
}
if (scenario === 'long') {
  run('no bubble — long horizon', null, Number(process.env.SIM_DAYS ?? 300));
}
