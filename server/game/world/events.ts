// v0.6-LAN3: deterministic location events. One event window rotates every
// `windowMinutes`; the pick is seeded by location id + window so every client
// and the server agree without a background job.

import type { Location } from '../../schemas/world';
import type { WorldEvent, WorldEventsFile } from '../../schemas/world_events';

export interface ActiveWorldEvent {
  event: WorldEvent;
  windowStart: number;
  windowEnd: number;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weightedPick(events: WorldEvent[], rng: () => number): WorldEvent {
  const total = events.reduce((sum, event) => sum + event.weight, 0);
  let roll = rng() * total;
  for (const event of events) {
    roll -= event.weight;
    if (roll < 0) return event;
  }
  return events[events.length - 1];
}

export function getWorldEvent(
  data: WorldEventsFile | undefined,
  location: Location | undefined,
  now = Date.now(),
): ActiveWorldEvent | null {
  if (!data || !location || data.events.length === 0) return null;
  const windowMs = data.windowMinutes * 60_000;
  const slot = Math.floor(now / windowMs);
  const rng = mulberry32((hashString(location.id) ^ Math.imul(slot, 2654435761)) >>> 0);
  const candidates = data.events.filter(
    (event) =>
      (event.locationTypes.length === 0 ||
        event.locationTypes.includes(location.type)) &&
      location.dangerLevel >= event.minDanger &&
      location.dangerLevel <= event.maxDanger,
  );
  const pool = candidates.length > 0 ? candidates : data.events;
  return {
    event: weightedPick(pool, rng),
    windowStart: slot * windowMs,
    windowEnd: (slot + 1) * windowMs,
  };
}
