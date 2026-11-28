// v0.2-C2b-fix: client view of GET /api/dungeons.
//
// The catalog is fetched once and kept in memory; the pure helpers below are
// used by the location, map, dungeon and result screens. No dungeon data is
// duplicated on the client any more — the server stays the only source.

import { getDungeons } from './api.js';

let cache = null;
let pending = null;

export async function loadDungeons() {
  if (cache) return cache;
  if (!pending) {
    pending = getDungeons()
      .then(({ status, data }) => {
        cache = status === 200 && Array.isArray(data?.dungeons) ? data.dungeons : [];
        return cache;
      })
      .catch(() => [])
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

// Test hook: drops the in-memory cache.
export function resetDungeonCatalog() {
  cache = null;
  pending = null;
}

export function getDungeonDef(catalog, dungeonId) {
  return (catalog ?? []).find((dungeon) => dungeon.id === dungeonId) ?? null;
}

export function dungeonsAt(catalog, locationId) {
  return (catalog ?? []).filter((dungeon) => dungeon.locationId === locationId);
}

// v0.2-C2b-fix: every dungeon of the location the character may enter, not
// just the first one.
export function availableDungeons(catalog, locationId, level) {
  return dungeonsAt(catalog, locationId).filter(
    (dungeon) => typeof level === 'number' && level >= dungeon.minLevel,
  );
}

// Name key for the result screen; null when the catalog does not know the id.
export function dungeonNameKey(catalog, dungeonId) {
  return getDungeonDef(catalog, dungeonId)?.nameKey ?? null;
}
