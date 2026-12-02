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
}

function eligible(event: GmEvent, ctx: GmContext, useFilters: boolean): boolean {
  if (ctx.partySize < event.minPartySize || ctx.partySize > event.maxPartySize) {
    return false;
  }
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

  return data.events[0];
}
