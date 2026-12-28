// v1.92: ambient bot chatter for the local chat channel. EVE-like local is a
// presence window: names come and go, the room is mostly quiet, and bots
// contribute rare role lines, help calls addressed at a linked player and
// open aggression toward the player. Nothing here touches world_feed or the
// chat table — chatter is live-only, rendered client-side from i18n templates.

import type Database from 'better-sqlite3';
import { fanoutChat } from './chat-fanout';
import { isCharacterConnected } from '../../ws/player';

/** Per-tick emission counters (shared by arrival/departure and ambient). */
export interface BotChatterBudget {
  lines: number;
}

export function newBotChatterBudget(): BotChatterBudget {
  return { lines: 0 };
}

const MAX_LINES_PER_TICK = 5;
const MAX_TRANSIT_LINES_PER_TICK = 2;

/** Connected characters standing at a location (the only chat listeners). */
function connectedAt(
  db: Database.Database,
  locationId: string,
): Array<{ id: number; name: string }> {
  return db
    .prepare('SELECT id, name FROM characters WHERE location_id = ?')
    .all(locationId) as Array<{ id: number; name: string }>;
}

function hasListener(db: Database.Database, locationId: string): boolean {
  return connectedAt(db, locationId).some((row) => isCharacterConnected(row.id));
}

interface ChatterAgent {
  nameKey: string;
  archetype: string;
  role: string | null;
  locationId: string;
}

/**
 * A bot entered / left a location where a human is listening. These are the
 * EVE "pilot entered the system" lines: cheap, frequent, informational.
 */
export function emitBotTransitChat(
  db: Database.Database,
  agent: ChatterAgent,
  locationId: string,
  arriving: boolean,
  budget: BotChatterBudget,
): boolean {
  if (budget.lines >= MAX_LINES_PER_TICK) return false;
  if (budget.lines >= MAX_TRANSIT_LINES_PER_TICK) return false;
  if (!hasListener(db, locationId)) return false;
  budget.lines += 1;
  fanoutChat(db, {
    id: null,
    channel: 'local',
    locationId,
    fromCharacterId: null,
    fromNameKey: agent.nameKey,
    createdAt: new Date().toISOString(),
    bot: {
      template: arriving ? 'chat.bot.arrive' : 'chat.bot.leave',
      params: {},
    },
  });
  return true;
}

const IDLE_TEMPLATES: Record<string, string[]> = {
  trader: ['chat.bot.idle_trader'],
  veteran: ['chat.bot.idle_veteran'],
  guard: ['chat.bot.idle_veteran'],
  miner: ['chat.bot.idle_miner'],
  civilian: ['chat.bot.idle_civilian_1', 'chat.bot.idle_civilian_2'],
  raider: ['chat.bot.idle_raider'],
};

/**
 * One ambient line from a random bot standing where a human listens. Most
 * ticks produce nothing; a line is a background murmur, not a broadcast.
 */
export function emitAmbientBotChatter(
  db: Database.Database,
  aliveAgents: ChatterAgent[],
  rng: () => number,
  budget: BotChatterBudget,
): void {
  // Only bots standing where a human listens are candidates: picking from the
  // whole world made a line vanishingly rare (2 picks among 250 bots).
  const candidates = aliveAgents.filter((agent) =>
    hasListener(db, agent.locationId),
  );
  const attempts = 2;
  for (let i = 0; i < attempts && budget.lines < MAX_LINES_PER_TICK; i += 1) {
    const agent = candidates[Math.floor(rng() * candidates.length)];
    if (!agent) return;
    const locationId = agent.locationId;

    // A player in the room: the only valid link target for help calls and
    // threats. Without one, bots stay in the idle pool.
    const listeners = connectedAt(db, locationId).filter((row) =>
      isCharacterConnected(row.id),
    );
    if (listeners.length === 0) continue;
    const player = listeners[Math.floor(rng() * listeners.length)];

    const hostile = agent.role === 'raider' || agent.archetype === 'killer';
    let template: string;
    /** @type {Record<string, string | number>} */
    let params: Record<string, string | number> = {};
    let link: { characterId?: number; name?: string } | null = null;

    if (hostile && rng() < 0.5) {
      // Open aggression toward the player, with the player's name linked.
      template = 'chat.bot.threat';
      params = { player: player.name };
      link = { characterId: player.id, name: player.name };
    } else if (!hostile && rng() < 0.15) {
      // A cry for help that names (links) the player it is addressed to.
      template = 'chat.bot.help_call';
      params = { player: player.name };
      link = { characterId: player.id, name: player.name };
    } else {
      const pool = IDLE_TEMPLATES[agent.role ?? ''] ??
        IDLE_TEMPLATES[agent.archetype] ??
        IDLE_TEMPLATES.civilian;
      template = pool[Math.floor(rng() * pool.length)];
    }

    budget.lines += 1;
    fanoutChat(db, {
      id: null,
      channel: 'local',
      locationId,
      fromCharacterId: null,
      fromNameKey: agent.nameKey,
      createdAt: new Date().toISOString(),
      link,
      bot: { template, params },
    });
  }
}
