// v0.21: procedural points of interest on ordinary locations. The first read
// of a location materializes a small local set per character; searching one
// either pays loot or starts an ambush. The outcome is hidden until the search.

import type Database from 'better-sqlite3';
import type { Character } from '../entities/character';
import type { Location } from '../../schemas/world';
import { rollEventPackSize } from './pack-size';

export type PoiKind = 'cache' | 'ambush';
export type PoiStatus = 'active' | 'searched';

export interface LocationPoi {
  id: number;
  characterId: number;
  locationId: string;
  kind: PoiKind;
  siteKey: string;
  loot: Array<{ itemId: string; qty: number }>;
  mobIds: string[];
  packSize: number;
  status: PoiStatus;
  createdAt: string;
  resolvedAt: string | null;
}

interface PoiRow {
  id: number;
  character_id: number;
  location_id: string;
  kind: PoiKind;
  site_key: string;
  loot_json: string;
  mob_ids_json: string;
  pack_size: number;
  status: PoiStatus;
  created_at: string;
  resolved_at: string | null;
}

const POI_REFRESH_MS = 10 * 60 * 1000;
const CACHE_ITEMS = ['scrap_metal', 'polymer', 'wood', 'sulfur', 'chemicals'];

// POI fiction must match the terrain: a road should not hide a collapsed
// mine drift, and a mine should not offer a roadside car wreck.
const SITE_POOLS: Record<string, string[]> = {
  road: ['abandoned', 'road_wreck', 'road_cache', 'tire_pile', 'tracks'],
  mine: ['mine_collapse', 'mine_cart', 'mine_cache', 'mine_gas', 'mine_tracks'],
  ruins: ['ruin', 'anomaly', 'trash_dump', 'tracks'],
  waste: ['abandoned', 'anomaly', 'trash_dump', 'tracks'],
  camp: ['abandoned', 'tracks', 'trash_dump'],
};
const DEFAULT_SITES = ['abandoned', 'anomaly', 'tracks', 'ruin'];

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function rowToPoi(row: PoiRow): LocationPoi {
  return {
    id: row.id,
    characterId: row.character_id,
    locationId: row.location_id,
    kind: row.kind,
    siteKey: row.site_key,
    loot: parseJson(row.loot_json, []),
    mobIds: parseJson(row.mob_ids_json, []),
    packSize: Math.max(1, row.pack_size),
    status: row.status,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

function listPois(
  db: Database.Database,
  characterId: number,
  locationId: string,
): LocationPoi[] {
  const rows = db
    .prepare(
      `SELECT * FROM location_pois
       WHERE character_id = ? AND location_id = ?
       ORDER BY id ASC`,
    )
    .all(characterId, locationId) as PoiRow[];
  return rows.map(rowToPoi);
}

function refreshAllowed(
  db: Database.Database,
  characterId: number,
  locationId: string,
  now: number,
): boolean {
  const row = db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get(`poi_at:${characterId}:${locationId}`) as { value: string } | undefined;
  if (!row) return true;
  const last = Number(row.value);
  return !Number.isFinite(last) || now - last >= POI_REFRESH_MS;
}

function markRefreshed(
  db: Database.Database,
  characterId: number,
  locationId: string,
  now: number,
): void {
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(
    `poi_at:${characterId}:${locationId}`,
    String(now),
  );
}

function desiredCount(location: Location): number {
  return Math.min(
    3,
    1 + (location.dangerLevel >= 20 ? 1 : 0) + (location.dangerLevel >= 45 ? 1 : 0),
  );
}

function weightedMob(table: Location['spawnTable'], rng: () => number): string | null {
  if (table.length === 0) return null;
  const total = table.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = rng() * total;
  for (const entry of table) {
    roll -= entry.weight;
    if (roll < 0) return entry.mobId;
  }
  return table[table.length - 1]?.mobId ?? null;
}

function rollCache(danger: number, level: number, rng: () => number) {
  const count = 1 + (rng() < 0.45 ? 1 : 0) + (danger >= 40 && rng() < 0.3 ? 1 : 0);
  const loot: Array<{ itemId: string; qty: number }> = [];
  for (let i = 0; i < count; i += 1) {
    const itemId = CACHE_ITEMS[Math.floor(rng() * CACHE_ITEMS.length)] ?? CACHE_ITEMS[0];
    loot.push({ itemId, qty: 1 + Math.floor(rng() * 2) });
  }
  if (rng() < 0.45) loot.push({ itemId: 'ammo_light', qty: 1 });
  if (rng() < 0.3) loot.push({ itemId: 'medkit', qty: 1 });
  if (danger >= 20 || level >= 4) {
    loot.push({ itemId: 'army_tag', qty: 1 + Math.floor(rng() * 3) });
  }
  return loot;
}

function rollAmbush(location: Location, rng: () => number) {
  // v1.89: weighted random 1-16 (1-3 common, 16 rare) instead of 1-3 by
  // danger. `danger` only shifts which mobs can be picked below.
  const count = rollEventPackSize(rng);
  const mobIds: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const mobId = weightedMob(location.spawnTable, rng);
    if (mobId) mobIds.push(mobId);
  }
  return mobIds;
}

function insertPoi(
  db: Database.Database,
  characterId: number,
  location: Location,
  kind: PoiKind,
  siteKey: string,
  loot: Array<{ itemId: string; qty: number }>,
  mobIds: string[],
  now: string,
): void {
  db.prepare(
    `INSERT INTO location_pois
       (character_id, location_id, kind, site_key, loot_json, mob_ids_json,
        pack_size, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
  ).run(
    characterId,
    location.id,
    kind,
    siteKey,
    JSON.stringify(loot),
    JSON.stringify(mobIds),
    Math.max(1, mobIds.length),
    now,
  );
}

/**
 * Returns the character's local POIs, creating a fresh set if the previous one
 * has been fully searched and the refresh window passed. Cities have none.
 */
export function ensureLocationPois(params: {
  db: Database.Database;
  character: Character;
  location: Location;
  now?: number;
  rng?: () => number;
}): LocationPoi[] {
  const { db, character, location } = params;
  if (location.type === 'city') return [];
  const now = params.now ?? Date.now();
  const rng = params.rng ?? Math.random;
  const existing = listPois(db, character.id, location.id);
  const pool = SITE_POOLS[location.type] ?? DEFAULT_SITES;
  const nowIso = new Date(now).toISOString();
  // Old saves may contain a POI whose site no longer fits this terrain (for
  // example a collapsed ruin generated on a road). Retire it and materialize a
  // valid replacement without waiting for the normal 10-minute refresh.
  let repaired = false;
  for (const poi of existing) {
    if (poi.status === 'active' && !pool.includes(poi.siteKey)) {
      db.prepare(
        "UPDATE location_pois SET status = 'searched', resolved_at = ? WHERE id = ?",
      ).run(nowIso, poi.id);
      poi.status = 'searched';
      poi.resolvedAt = nowIso;
      repaired = true;
    }
  }
  const active = existing.filter(
    (poi) => poi.status === 'active' && pool.includes(poi.siteKey),
  );
  const count = desiredCount(location);
  if (active.length >= count) return active;
  // A searched point is replaced 10 minutes after the search, even when other
  // points are still untouched. The timestamp is touched by markPoiSearched().
  if (!refreshAllowed(db, character.id, location.id, now) && !repaired) return active;

  const danger = location.dangerLevel;
  const missing = count - active.length;
  for (let i = 0; i < missing; i += 1) {
    const siteKey = pool[Math.floor(rng() * pool.length)] ?? pool[0];
    const ambushChance = 0.35 + Math.min(0.25, danger / 300);
    const ambushMobs = rollAmbush(location, rng);
    const wantAmbush = rng() < ambushChance && ambushMobs.length > 0;
    if (wantAmbush) {
      insertPoi(db, character.id, location, 'ambush', siteKey, [], ambushMobs, nowIso);
    } else {
      insertPoi(
        db,
        character.id,
        location,
        'cache',
        siteKey,
        rollCache(danger, character.level, rng),
        [],
        nowIso,
      );
    }
  }
  markRefreshed(db, character.id, location.id, now);
  return listPois(db, character.id, location.id).filter(
    (poi) => poi.status === 'active' && pool.includes(poi.siteKey),
  );
}

/**
 * v0.61: a cache handed out by an interlude (for example the wounded stalker's
 * hideout). It reuses a valid site key for the terrain so the regular POI
 * refresh does not retire it as "wrong terrain".
 */
export function grantCachePoi(params: {
  db: Database.Database;
  character: Character;
  location: Location;
  loot: Array<{ itemId: string; qty: number }>;
  now?: number;
}): void {
  const { db, character, location } = params;
  if (location.type === 'city') return;
  const pool = SITE_POOLS[location.type] ?? DEFAULT_SITES;
  insertPoi(
    db,
    character.id,
    location,
    'cache',
    pool[0],
    params.loot,
    [],
    new Date(params.now ?? Date.now()).toISOString(),
  );
}

export function getPoi(
  db: Database.Database,
  id: number,
  characterId: number,
): LocationPoi | null {
  const row = db
    .prepare('SELECT * FROM location_pois WHERE id = ? AND character_id = ?')
    .get(id, characterId) as PoiRow | undefined;
  return row ? rowToPoi(row) : null;
}

export function markPoiSearched(
  db: Database.Database,
  id: number,
  characterId: number,
  now = Date.now(),
  locationId?: string,
): boolean {
  const result = db
    .prepare(
      `UPDATE location_pois
       SET status = 'searched', resolved_at = ?
       WHERE id = ? AND character_id = ? AND status = 'active'`,
    )
    .run(new Date(now).toISOString(), id, characterId);
  if (result.changes > 0 && locationId) {
    markRefreshed(db, characterId, locationId, now);
  }
  return result.changes > 0;
}
