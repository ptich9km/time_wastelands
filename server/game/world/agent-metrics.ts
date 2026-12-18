// v1.19: lightweight pressure instrumentation for the AI simulation. Events
// are stored in a small rolling table and pruned to 24 hours on the world tick.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import { listAgents } from '../../db/agent-repo';
import { getHostHeat } from './agent-heat';

export const AGENT_METRIC_RETENTION_MS = 24 * 60 * 60 * 1000;
export const AGENT_METRIC_HOUR_MS = 60 * 60 * 1000;

export type AgentMetricKey =
  | 'ambush'
  | 'pack_ambush'
  | 'player_death'
  | 'agent_killed'
  | 'bounty_issued'
  | 'bounty_killed'
  | 'economic_pressure';

const METRIC_KEYS: AgentMetricKey[] = [
  'ambush',
  'pack_ambush',
  'player_death',
  'agent_killed',
  'bounty_issued',
  'bounty_killed',
  'economic_pressure',
];

export function recordMetricEvent(
  db: Database.Database,
  key: AgentMetricKey,
  now: number = Date.now(),
): void {
  db.prepare('INSERT INTO agent_metric_events (key, created_at) VALUES (?, ?)').run(
    key,
    new Date(now).toISOString(),
  );
}

export function pruneMetricEvents(
  db: Database.Database,
  now: number = Date.now(),
): number {
  const cutoff = new Date(now - AGENT_METRIC_RETENTION_MS).toISOString();
  return db
    .prepare('DELETE FROM agent_metric_events WHERE created_at < ?')
    .run(cutoff).changes;
}

function eventCounts(
  db: Database.Database,
  since: string,
): Record<AgentMetricKey, number> {
  const result = Object.fromEntries(
    METRIC_KEYS.map((key) => [key, 0]),
  ) as Record<AgentMetricKey, number>;
  const rows = db
    .prepare(
      `SELECT key, COUNT(*) AS c
       FROM agent_metric_events
       WHERE created_at >= ?
       GROUP BY key`,
    )
    .all(since) as { key: string; c: number }[];
  for (const row of rows) {
    if ((METRIC_KEYS as string[]).includes(row.key)) {
      result[row.key as AgentMetricKey] = row.c;
    }
  }
  return result;
}

function shapeWindow(counts: Record<AgentMetricKey, number>) {
  return {
    ambushes: counts.ambush,
    packAmbushes: counts.pack_ambush,
    playerDeaths: counts.player_death,
    agentsKilled: counts.agent_killed,
    bountiesIssued: counts.bounty_issued,
    bountiesKilled: counts.bounty_killed,
    economicActions: counts.economic_pressure,
  };
}

export interface AgentMetrics {
  generatedAt: string;
  hour: ReturnType<typeof shapeWindow>;
  day: ReturnType<typeof shapeWindow>;
  agents: {
    total: number;
    alive: number;
    dead: number;
    producers: number;
    miners: number;
    killers: number;
    advanced: number;
    outlawKillers: number;
    avgLevel: number;
  };
  market: {
    agentLots: number;
    agentOrders: number;
    resourceLots: number;
    avgResourceLotPrice: number;
    avgResourceBasePrice: number;
  };
  bounties: {
    active: number;
  };
  heat: {
    character: number;
    stored: number;
    outlaw: boolean;
  };
}

export function getAgentMetrics(
  db: Database.Database,
  gameData: GameData,
  options: { now?: number; characterId?: number } = {},
): AgentMetrics {
  const now = options.now ?? Date.now();
  const hour = eventCounts(db, new Date(now - AGENT_METRIC_HOUR_MS).toISOString());
  const day = eventCounts(db, new Date(now - AGENT_METRIC_RETENTION_MS).toISOString());
  const agents = listAgents(db);
  const alive = agents.filter((agent) => !agent.deadAt);
  const counts = { producer: 0, miner: 0, killer: 0 };
  const outlawKillers = { count: 0 };
  for (const agent of alive) {
    counts[agent.archetype] += 1;
    if (agent.archetype === 'killer' && agent.factionId === null) {
      outlawKillers.count += 1;
    }
  }
  const avgLevel = alive.length > 0
    ? alive.reduce((sum, agent) => sum + agent.level, 0) / alive.length
    : 0;

  const lotRow = db
    .prepare('SELECT COUNT(*) AS c FROM shop_lots WHERE seller_id = -1')
    .get() as { c: number };
  const orderRow = db
    .prepare('SELECT COUNT(*) AS c FROM shop_buy_orders WHERE buyer_agent_id IS NOT NULL')
    .get() as { c: number };
  const resourceIds = gameData.items.items
    .filter((item) => item.tags.includes('resource'))
    .map((item) => item.id);
  let resourceLots = 0;
  let avgResourceLotPrice = 0;
  if (resourceIds.length > 0) {
    const placeholders = resourceIds.map(() => '?').join(',');
    const lotStats = db
      .prepare(
        `SELECT COUNT(*) AS c, AVG(price) AS avg
         FROM shop_lots
         WHERE seller_id = -1 AND item_id IN (${placeholders})`,
      )
      .get(...resourceIds) as { c: number; avg: number | null };
    resourceLots = lotStats.c;
    avgResourceLotPrice = lotStats.avg ?? 0;
  }
  const resourceItems = gameData.items.items.filter((item) => item.tags.includes('resource'));
  const avgResourceBasePrice = resourceItems.length > 0
    ? resourceItems.reduce((sum, item) => sum + item.price, 0) / resourceItems.length
    : 0;

  const activeBountyRow = db
    .prepare(
      `SELECT COUNT(*) AS c FROM agent_bounties
       WHERE status = 'active' AND expires_at > ?`,
    )
    .get(new Date(now).toISOString()) as { c: number };

  const heat = options.characterId
    ? getHostHeat(db, options.characterId, now)
    : { value: 0, stored: 0, outlaw: false };

  return {
    generatedAt: new Date(now).toISOString(),
    hour: shapeWindow(hour),
    day: shapeWindow(day),
    agents: {
      total: agents.length,
      alive: alive.length,
      dead: agents.length - alive.length,
      producers: counts.producer,
      miners: counts.miner,
      killers: counts.killer,
      advanced: alive.filter((agent) => agent.level >= 10).length,
      outlawKillers: outlawKillers.count,
      avgLevel: Number(avgLevel.toFixed(2)),
    },
    market: {
      agentLots: lotRow.c,
      agentOrders: orderRow.c,
      resourceLots,
      avgResourceLotPrice: Number(avgResourceLotPrice.toFixed(1)),
      avgResourceBasePrice: Number(avgResourceBasePrice.toFixed(1)),
    },
    bounties: {
      active: activeBountyRow.c,
    },
    heat: {
      character: Math.round(heat.value),
      stored: Math.round(heat.stored),
      outlaw: heat.outlaw,
    },
  };
}
