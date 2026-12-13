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
/** How many missed days a single read may pay (offline catch-up cap). */
export const TERRITORY_MAX_CATCHUP = 4;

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
  return { captures, totalPerDay, pending: 0, paid: 0 };
}

/**
 * Lazy income tick. Called from GET /api/character, which the client polls once
 * a minute while online, so absence simply stops the clock instead of turning
 * into an offline faucet.
 */
export function collectTerritoryIncome(params: {
  db: Database.Database;
  character: Character;
  world: WorldFile;
  now?: number;
}): { character: Character; view: TerritoryView; paid: number } {
  const { db, world } = params;
  const now = params.now ?? Date.now();
  const character = params.character;
  const factionId = character.faction_id ?? null;
  let paid = 0;
  if (factionId) {
    for (const row of captureRows(db, character.id)) {
      const location = world.locations.find((entry) => entry.id === row.location_id);
      if (!location) continue;
      if (effectiveControllerId(db, location) !== factionId) continue;
      const last = Date.parse(row.last_income_at);
      if (!Number.isFinite(last)) continue;
      const elapsed = now - last;
      if (elapsed < TERRITORY_DAY_MS) continue;
      const days = Math.min(
        TERRITORY_MAX_CATCHUP,
        Math.floor(elapsed / TERRITORY_DAY_MS),
      );
      const income = captureIncomePerDay(location) * days;
      if (income <= 0) continue;
      paid += income;
      db.prepare(
        'UPDATE character_captures SET last_income_at = ? WHERE character_id = ? AND location_id = ?',
      ).run(
        new Date(last + days * TERRITORY_DAY_MS).toISOString(),
        character.id,
        row.location_id,
      );
    }
  }
  let next = character;
  if (paid > 0) {
    next = updateCharacter(db, {
      id: character.id,
      money: character.money + paid,
    });
    db.prepare(
      "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)",
    ).run(`territory_paid:${character.id}`, String(paid));
  }
  const view = territoryView(db, next, world);
  return { character: next, view: { ...view, paid }, paid };
}

/** Last paid amount, read once by the client so it can show a notice. */
export function takeTerritoryNotice(
  db: Database.Database,
  characterId: number,
): number {
  const row = db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get(`territory_paid:${characterId}`) as { value: string } | undefined;
  if (!row) return 0;
  db.prepare('DELETE FROM meta WHERE key = ?').run(`territory_paid:${characterId}`);
  const paid = Number(row.value);
  return Number.isFinite(paid) ? paid : 0;
}
