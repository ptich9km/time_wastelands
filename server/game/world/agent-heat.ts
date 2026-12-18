// v1.19: host heat ("разогрев") — a persistent pressure meter that rises from
// hostile actions and decays over time. It feeds ambush odds, pack size and
// guild bounty contracts.

import type Database from 'better-sqlite3';

export const HOST_HEAT_MAX = 100;
export const HOST_HEAT_DECAY_PER_HOUR = 10;
export const BOUNTY_HEAT_THRESHOLD = 50;

const KEY_PREFIX = 'agent_host_heat:';

export interface HostHeatState {
  /** Effective heat 0..100 used by the simulation. */
  value: number;
  /** Decayed stored heat without temporary modifiers. */
  stored: number;
  outlaw: boolean;
  decayPerHour: number;
}

function heatKey(characterId: number): string {
  return `${KEY_PREFIX}${characterId}`;
}

function readRaw(
  db: Database.Database,
  characterId: number,
): { value: number; updatedAt: number } {
  const row = db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get(heatKey(characterId)) as { value: string } | undefined;
  if (!row) return { value: 0, updatedAt: 0 };
  try {
    const parsed = JSON.parse(row.value) as { value?: unknown; updatedAt?: unknown };
    const value = typeof parsed.value === 'number' && Number.isFinite(parsed.value)
      ? Math.max(0, Math.min(HOST_HEAT_MAX, parsed.value))
      : 0;
    const updatedAt = typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
      ? parsed.updatedAt
      : 0;
    return { value, updatedAt };
  } catch {
    const legacy = Number(row.value);
    return {
      value: Number.isFinite(legacy) ? Math.max(0, Math.min(HOST_HEAT_MAX, legacy)) : 0,
      updatedAt: 0,
    };
  }
}

function writeRaw(db: Database.Database, characterId: number, value: number, now: number): void {
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(
    heatKey(characterId),
    JSON.stringify({ value: Math.max(0, Math.min(HOST_HEAT_MAX, value)), updatedAt: now }),
  );
}

function decayedStored(
  raw: { value: number; updatedAt: number },
  now: number,
): number {
  if (raw.value <= 0) return 0;
  if (!raw.updatedAt || now <= raw.updatedAt) return raw.value;
  const elapsedHours = (now - raw.updatedAt) / (60 * 60 * 1000);
  return Math.max(0, raw.value - elapsedHours * HOST_HEAT_DECAY_PER_HOUR);
}

function isOutlaw(db: Database.Database, characterId: number, now: number): boolean {
  const row = db
    .prepare('SELECT outlaw_until FROM characters WHERE id = ?')
    .get(characterId) as { outlaw_until: string | null } | undefined;
  if (!row?.outlaw_until) return false;
  const until = Date.parse(row.outlaw_until);
  return Number.isFinite(until) && until > now;
}

/** Reads the effective heat with lazy decay; does not write on read. */
export function getHostHeat(
  db: Database.Database,
  characterId: number,
  now: number = Date.now(),
): HostHeatState {
  const raw = readRaw(db, characterId);
  const stored = decayedStored(raw, now);
  const outlaw = isOutlaw(db, characterId, now);
  return {
    value: Math.min(HOST_HEAT_MAX, Math.max(0, stored + (outlaw ? 20 : 0))),
    stored,
    outlaw,
    decayPerHour: HOST_HEAT_DECAY_PER_HOUR,
  };
}

/** Adds (or subtracts) raw heat, persisting the decayed baseline. */
export function addHostHeat(
  db: Database.Database,
  characterId: number,
  delta: number,
  now: number = Date.now(),
): HostHeatState {
  const raw = readRaw(db, characterId);
  const stored = decayedStored(raw, now) + delta;
  writeRaw(db, characterId, stored, now);
  return getHostHeat(db, characterId, now);
}

export function setHostHeat(
  db: Database.Database,
  characterId: number,
  value: number,
  now: number = Date.now(),
): HostHeatState {
  writeRaw(db, characterId, value, now);
  return getHostHeat(db, characterId, now);
}

/** 1.0 at 0 heat up to 2.0 at 100 heat. */
export function heatAmbushMultiplier(heat: number): number {
  return 1 + Math.max(0, Math.min(HOST_HEAT_MAX, heat)) / HOST_HEAT_MAX;
}

/** Extra pack members allowed by heat: 0 below 40, 1 at 40-79, 2 at 80+. */
export function heatPackBonus(heat: number): number {
  return Math.min(2, Math.floor(Math.max(0, heat) / 40));
}
