// v0.6-LANb: the AI game master is a context-aware selector over a curated
// event list. It does not invent prose; it picks an eligible directive and the
// client renders its localized name/description. A future LLM can replace the
// selector without changing the wire format.

import type { GmEvent, GmEventsFile } from '../../schemas/gm-events';
import type { Location } from '../../schemas/world';

export interface GmContext {
  partySize: number;
  locationType: Location['type'];
  dangerLevel: number;
  // Newest first. `event.cooldown` is how many recent picks must not repeat it.
  recentEventIds: string[];
  // v0.6-LAN: active shared battle context. Optional so older callers/tests
  // that only know the party/location still work.
  inBattle?: boolean;
  battleMode?: 'solo' | 'coop' | 'pvp';
  battleRound?: number;
  battlePlayers?: number;
  // v0.6: set when the current mine can receive a boss. `hasMineBoss` blocks a
  // second spawn until the first one is killed.
  mineDungeonId?: string;
  hasMineBoss?: boolean;
}

function battleEligible(event: GmEvent, ctx: GmContext): boolean {
  const inBattle = ctx.inBattle === true;
  if (event.battleContext === 'in_battle' && !inBattle) return false;
  if (event.battleContext === 'out_of_battle' && inBattle) return false;
  if (event.battleMode !== 'any' && ctx.battleMode !== event.battleMode) return false;
  if (event.minBattleRound > 1) {
    if (!inBattle || (ctx.battleRound ?? 1) < event.minBattleRound) return false;
  }
  return true;
}

function effectEligible(event: GmEvent, ctx: GmContext): boolean {
  // A boss event is only meaningful where a mine with a boss config exists and
  // that mine has no active boss. This is structural, so every fallback path
  // must respect it.
  if (event.effect === 'spawn_mine_boss') {
    if (!ctx.mineDungeonId || ctx.hasMineBoss) return false;
  }
  return true;
}

function eligible(event: GmEvent, ctx: GmContext, useFilters: boolean): boolean {
  if (ctx.partySize < event.minPartySize || ctx.partySize > event.maxPartySize) {
    return false;
  }
  if (!battleEligible(event, ctx)) return false;
  if (!effectEligible(event, ctx)) return false;
  if (!useFilters) return true;
  if (event.locationTypes.length > 0 && !event.locationTypes.includes(ctx.locationType)) {
    return false;
  }
  if (ctx.dangerLevel < event.minDanger || ctx.dangerLevel > event.maxDanger) {
    return false;
  }
  const recentIndex = ctx.recentEventIds.indexOf(event.id);
  if (recentIndex >= 0 && recentIndex < event.cooldown) return false;
  return true;
}

function weightedPick(events: GmEvent[], rng: () => number): GmEvent {
  const total = events.reduce((sum, event) => sum + event.weight, 0);
  let roll = rng() * total;
  for (const event of events) {
    roll -= event.weight;
    if (roll < 0) return event;
  }
  return events[events.length - 1];
}

/**
 * Pick one event for the current party. The fallback chain keeps a session
 * alive even when the location/danger filters reject every curated event.
 */
export function pickGmEvent(
  data: GmEventsFile,
  ctx: GmContext,
  rng: () => number = Math.random,
): GmEvent | null {
  if (data.events.length === 0) return null;
  const filtered = data.events.filter((event) => eligible(event, ctx, true));
  if (filtered.length > 0) return weightedPick(filtered, rng);

  const partyOnly = data.events.filter((event) => eligible(event, ctx, false));
  if (partyOnly.length > 0) return weightedPick(partyOnly, rng);

  return (
    data.events.find(
      (event) => battleEligible(event, ctx) && effectEligible(event, ctx),
    ) ?? null
  );
}
