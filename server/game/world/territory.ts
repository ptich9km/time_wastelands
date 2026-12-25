// v0.62: territory capture rewards. Taking a garrison used to flip a flag and
// nothing else; now the character gets a one-time trophy and a daily income
// while their faction still holds the place. If the strategic layer loses the
// location, the income stops without deleting the record, so recapturing it
// resumes the flow.

import type Database from 'better-sqlite3';
import type { Character } from '../entities/character';
import type { Location, WorldFile } from '../../schemas/world';
import { updateCharacter } from '../../db/character-repo';
import { effectiveControllerId } from './control';

/** One game day, shared with shop restock and heat decay. */
export const TERRITORY_DAY_MS = 15 * 60 * 1000;
/**
 * v1.82: how much longer than a game day the gap between two reads may grow
 * before it counts as an absence. The client asks `GET /api/character` once a
 * minute while the tab is visible, so a small slack only covers a throttled or
 * late poll. A bigger gap means nobody was watching, and unobserved time earns
 * nothing.
 */
export const TERRITORY_GRACE_MS = 5 * 60 * 1000;
/**
 * A read never settles more than this many game days. With the online-poll
 * requirement below this is normally one; the constant documents the ceiling
 * rather than acting as a catch-up allowance (the old 4-day cap paid every
 * absence and minted tags on each login).
 */
export const TERRITORY_MAX_CATCHUP = 1;

export interface TerritoryCapture {
  locationId: string;
  nameKey: string;
  danger: number;
  incomePerDay: number;
  capturedAt: string;
  active: boolean;
}

export interface TerritoryView {
  captures: TerritoryCapture[];
  totalPerDay: number;
  pending: number;
  /** Money actually paid by this read, 0 when nothing was due. */
  paid: number;
}

interface CaptureRow {
  location_id: string;
  captured_at: string;
  last_income_at: string;
}

/** A capture is worth more in dangerous ground; the daily income follows it. */
export function captureMoney(location: Location): number {
  return 50 + Math.round(location.dangerLevel * 4);
}

export function captureIncomePerDay(location: Location): number {
  return 10 + Math.round(location.dangerLevel * 2);
}

/** Earned-but-unclaimed amount, per character (v1.83 explicit collection). */
function pendingKey(characterId: number): string {
  return `territory_pending:${characterId}`;
}

/** Last collected amount, read once so the sheet can show what came in. */
function paidKey(characterId: number): string {
  return `territory_paid:${characterId}`;
}

export function pendingIncome(db: Database.Database, characterId: number): number {
  const row = db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get(pendingKey(characterId)) as { value: string } | undefined;
  const value = Number(row?.value ?? 0);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function recordCapture(
  db: Database.Database,
  characterId: number,
  location: Location,
  now = Date.now(),
): { money: number; incomePerDay: number; firstTime: boolean } {
  const nowIso = new Date(now).toISOString();
  const existing = db
    .prepare(
      'SELECT 1 AS found FROM character_captures WHERE character_id = ? AND location_id = ?',
    )
    .get(characterId, location.id) as { found: number } | undefined;
  db.prepare(
    `INSERT INTO character_captures (character_id, location_id, captured_at, last_income_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(character_id, location_id) DO UPDATE SET
       captured_at = excluded.captured_at,
       last_income_at = excluded.last_income_at`,
  ).run(characterId, location.id, nowIso, nowIso);
  return {
    money: existing ? 0 : captureMoney(location),
    incomePerDay: captureIncomePerDay(location),
    firstTime: !existing,
  };
}

function captureRows(db: Database.Database, characterId: number): CaptureRow[] {
  return db
    .prepare(
      'SELECT location_id, captured_at, last_income_at FROM character_captures WHERE character_id = ? ORDER BY location_id',
    )
    .all(characterId) as CaptureRow[];
}

export function territoryView(
  db: Database.Database,
  character: Character,
  world: WorldFile,
): TerritoryView {
  const factionId = character.faction_id ?? null;
  const captures: TerritoryCapture[] = [];
  let totalPerDay = 0;
  for (const row of captureRows(db, character.id)) {
    const location = world.locations.find((entry) => entry.id === row.location_id);
    if (!location) continue;
    const incomePerDay = captureIncomePerDay(location);
    const active =
      factionId !== null && effectiveControllerId(db, location) === factionId;
    if (active) totalPerDay += incomePerDay;
    captures.push({
      locationId: location.id,
      nameKey: location.nameKey,
      danger: location.dangerLevel,
      incomePerDay,
      capturedAt: row.captured_at,
      active,
    });
  }
  return {
    captures,
    totalPerDay,
    pending: pendingIncome(db, character.id),
    paid: 0,
  };
}

/**
 * Lazy income tick. Called from GET /api/character, which the client polls once
 * a minute while online, so absence simply stops the clock instead of turning
 * into an offline faucet.
 */
/**
 * Advance the watched-time clocks and move what was earned into the unclaimed
 * bucket (v1.83). Nothing is credited to the balance here: the player collects
 * it deliberately with `claimTerritoryIncome`, so income is a decision instead
 * of a background faucet the child cannot see.
 */
export function accrueTerritoryIncome(params: {
  db: Database.Database;
  character: Character;
  world: WorldFile;
  now?: number;
}): { view: TerritoryView; accrued: number; pending: number } {
  const { db, world } = params;
  const now = params.now ?? Date.now();
  const character = params.character;
  const factionId = character.faction_id ?? null;
  let accrued = 0;
  if (factionId) {
    for (const row of captureRows(db, character.id)) {
      const location = world.locations.find((entry) => entry.id === row.location_id);
      if (!location) continue;
      if (effectiveControllerId(db, location) !== factionId) continue;
      const last = Date.parse(row.last_income_at);
      if (!Number.isFinite(last)) continue;
      const elapsed = now - last;
      if (elapsed < TERRITORY_DAY_MS) continue;
      const mark = (until: number) =>
        db
          .prepare(
            'UPDATE character_captures SET last_income_at = ? WHERE character_id = ? AND location_id = ?',
          )
          .run(new Date(until).toISOString(), character.id, row.location_id);
      const days = Math.floor(elapsed / TERRITORY_DAY_MS);
      // Only watched time earns. A gap wider than one game day plus the poll
      // slack is an absence: the clock restarts and the missed days are gone.
      // Capping the paid days instead (the original shape, and my own first
      // 4-day-window fix) turned every tab switch into a payday — 45 minutes
      // away minted 210 tags on the next read.
      if (
        days > TERRITORY_MAX_CATCHUP
        || elapsed > TERRITORY_DAY_MS * TERRITORY_MAX_CATCHUP + TERRITORY_GRACE_MS
      ) {
        mark(now);
        continue;
      }
      const income = captureIncomePerDay(location) * days;
      if (income <= 0) continue;
      accrued += income;
      mark(last + days * TERRITORY_DAY_MS);
    }
  }
  if (accrued > 0) {
    db.prepare(
      'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)',
    ).run(pendingKey(character.id), String(pendingIncome(db, character.id) + accrued));
  }
  const view = territoryView(db, character, world);
  return { view: { ...view, paid: accrued }, accrued, pending: view.pending };
}

/**
 * Collect the unclaimed income into the balance. This is the only path that
 * turns captured ground into money, and it runs from an explicit button.
 */
export function claimTerritoryIncome(params: {
  db: Database.Database;
  character: Character;
  world: WorldFile;
  now?: number;
}): { character: Character; view: TerritoryView; collected: number } {
  const { db, world } = params;
  const character = params.character;
  accrueTerritoryIncome({ ...params, character });
  const pending = pendingIncome(db, character.id);
  if (pending <= 0) {
    return { character, view: territoryView(db, character, world), collected: 0 };
  }
  db.prepare('DELETE FROM meta WHERE key = ?').run(pendingKey(character.id));
  const next = updateCharacter(db, { id: character.id, money: character.money + pending });
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(
    paidKey(character.id),
    String(pending),
  );
  return { character: next, view: territoryView(db, next, world), collected: pending };
}

/** Last collected amount, read once by the client so it can show a notice. */
export function takeTerritoryNotice(
  db: Database.Database,
  characterId: number,
): number {
  const row = db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get(paidKey(characterId)) as { value: string } | undefined;
  if (!row) return 0;
  db.prepare('DELETE FROM meta WHERE key = ?').run(paidKey(characterId));
  const paid = Number(row.value);
  return Number.isFinite(paid) ? paid : 0;
}
