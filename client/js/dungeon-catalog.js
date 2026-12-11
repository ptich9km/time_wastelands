// v0.2-C2b-fix: client view of GET /api/dungeons.
//
// The catalog is fetched once and kept in memory; the pure helpers below are
// used by the location, map, dungeon and result screens. No dungeon data is
// duplicated on the client any more — the server stays the only source.

import { getDungeons } from './api.js';

/**
 * @typedef {object} DungeonRoomSummary
 * @property {number} index
 * @property {string} type
 * @property {string} nameKey
 * @property {number} depth
 * @property {number[]} neighbors
 * @property {number} [number]
 * @property {number} [gridX]
 * @property {number} [gridY]
 */

/**
 * @typedef {object} DungeonActiveBoss
 * @property {number} roomIndex
 * @property {number} [roomNumber]
 * @property {string} nameKey
 * @property {string} [spawnedAt]
 */

/**
 * @typedef {object} DungeonSummary
 * @property {string} id
 * @property {string} nameKey
 * @property {string} descriptionKey
 * @property {string} [locationId]
 * @property {'dungeon' | 'mine'} [kind]
 * @property {number} minLevel
 * @property {number} roomsCount
 * @property {DungeonRoomSummary[]} [rooms]
 * @property {string} [bossNameKey]
 * @property {DungeonActiveBoss | null} [activeBoss]
 */

/** @type {DungeonSummary[] | null} */
let cache = null;
/** @type {Promise<DungeonSummary[]> | null} */
let pending = null;

/** @returns {Promise<DungeonSummary[]>} */
export async function loadDungeons() {
  if (cache) return cache;
  if (pending) return pending;
  const request = getDungeons()
    .then(({ status, data }) => {
      /** @type {DungeonSummary[]} */
      const list = status === 200 && Array.isArray(data?.dungeons) ? data.dungeons : [];
      cache = list;
      return list;
    })
    .catch(() => /** @type {DungeonSummary[]} */ ([]));
  pending = request;
  void request.finally(() => {
    pending = null;
  });
  return request;
}

// Test hook: drops the in-memory cache.
export function resetDungeonCatalog() {
  cache = null;
  pending = null;
}

/**
 * @param {DungeonSummary[] | null | undefined} catalog
 * @param {string | null | undefined} dungeonId
 * @returns {DungeonSummary | null}
 */
export function getDungeonDef(catalog, dungeonId) {
  return (catalog ?? []).find((dungeon) => dungeon.id === dungeonId) ?? null;
}

/**
 * @param {DungeonSummary[] | null | undefined} catalog
 * @param {string} locationId
 * @returns {DungeonSummary[]}
 */
export function dungeonsAt(catalog, locationId) {
  return (catalog ?? []).filter((dungeon) => dungeon.locationId === locationId);
}

// v0.2-C2b-fix: every dungeon of the location the character may enter, not
// just the first one.
/**
 * @param {DungeonSummary[] | null | undefined} catalog
 * @param {string} locationId
 * @param {number | null | undefined} level
 * @returns {DungeonSummary[]}
 */
export function availableDungeons(catalog, locationId, level) {
  return dungeonsAt(catalog, locationId).filter(
    (dungeon) => typeof level === 'number' && level >= dungeon.minLevel,
  );
}

// Name key for the result screen; null when the catalog does not know the id.
/**
 * @param {DungeonSummary[] | null | undefined} catalog
 * @param {string | null | undefined} dungeonId
 * @returns {string | null}
 */
export function dungeonNameKey(catalog, dungeonId) {
  return getDungeonDef(catalog, dungeonId)?.nameKey ?? null;
}
