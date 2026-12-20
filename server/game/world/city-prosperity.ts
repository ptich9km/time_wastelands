// v0.89: city prosperity tied to the existing strategic emulation.
//
// The strategic layer already owns faction supplies/morale and location
// unrest/garrison; this module turns them into a per-city prosperity/crime
// state that has real consequences:
//   * a character can settle in one favourite city;
//   * selling resources there and fighting crime raise contribution and
//     prosperity (home city gets a 1.5x contribution bonus);
//   * prosperity unlocks extra crafting materials on the city shop shelves;
//   * the player's last 7 game-day contribution is stored for the graph.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Location } from '../../schemas/world';
import type { Item } from '../../schemas/items';
import {
  getFactionStrategy,
  getLocationStrategy,
  saveLocationStrategy,
} from '../../db/strategy-repo';
import { effectiveControllerId } from './control';
import { activeCharacterId } from '../../db/context';
import type { Shop } from '../../schemas/shops';
import {
  getShopState,
  setShopStock,
  upsertShopState,
  type ShopStateRow,
} from '../../db/shop-repo';

/** Minimal data slice needed by the city engine (full GameData is assignable). */
export interface CityData {
  world: GameData['world'];
  items: GameData['items'];
}

export const CITY_PERIOD_MS = 15 * 60 * 1000;
export const CITY_HISTORY_PERIODS = 7;
export const CITY_HOME_BONUS = 1.5;

export type ProsperityGood = {
  itemId: string;
  minProsperity: number;
  baseStock: number;
};

/** Crafting materials that appear on shop shelves as the city grows. */
export const CITY_PROSPERITY_GOODS: ProsperityGood[] = [
  { itemId: 'resin', minProsperity: 55, baseStock: 2 },
  { itemId: 'coal', minProsperity: 55, baseStock: 2 },
  { itemId: 'steel_ingot', minProsperity: 70, baseStock: 2 },
  { itemId: 'leather_medium', minProsperity: 70, baseStock: 1 },
  { itemId: 'heavy_alloy', minProsperity: 85, baseStock: 1 },
  { itemId: 'leather_heavy', minProsperity: 85, baseStock: 1 },
];

export interface CityProsperityRow {
  locationId: string;
  prosperity: number;
  crime: number;
  updatedAt: string;
}

export interface CityContributionResult {
  cityId: string;
  points: number;
  home: boolean;
  prosperity: number;
  crime: number;
  homeCityId: string | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function isCityLocation(gameData: CityData, locationId: string): boolean {
  const location = gameData.world.locations.find((entry) => entry.id === locationId);
  return location?.type === 'city';
}

function getCityRow(db: Database.Database, locationId: string): CityProsperityRow | null {
  const row = db
    .prepare('SELECT location_id, prosperity, crime, updated_at FROM city_prosperity WHERE location_id = ?')
    .get(locationId) as
    | { location_id: string; prosperity: number; crime: number; updated_at: string }
    | undefined;
  if (!row) return null;
  return {
    locationId: row.location_id,
    prosperity: row.prosperity,
    crime: row.crime,
    updatedAt: row.updated_at,
  };
}

function saveCityRow(db: Database.Database, state: CityProsperityRow): void {
  db.prepare(
    `INSERT INTO city_prosperity (location_id, prosperity, crime, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(location_id) DO UPDATE SET
       prosperity = excluded.prosperity,
       crime = excluded.crime,
       updated_at = excluded.updated_at`,
  ).run(state.locationId, clamp(state.prosperity, 0, 100), clamp(state.crime, 0, 100), state.updatedAt);
}

function metaGet(db: Database.Database, key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

function metaSet(db: Database.Database, key: string, value: string): void {
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, value);
}

/**
 * Baseline prosperity comes from the already existing strategic emulation:
 * faction supplies and morale raise it, location unrest lowers it.
 */
export function cityBaseline(
  db: Database.Database,
  _gameData: CityData,
  location: Location,
): { prosperity: number; crimeTarget: number } {
  const strategy = getLocationStrategy(db, location.id);
  const controllerId = strategy?.controllerId ?? location.controllingFaction ?? null;
  const faction = controllerId ? getFactionStrategy(db, controllerId) : null;
  const supplies = faction?.supplies ?? 60;
  const morale = faction?.morale ?? 50;
  const unrest = strategy?.unrest ?? 0;
  let prosperity =
    45 +
    Math.floor(supplies / 10) +
    Math.floor(morale / 10) -
    Math.floor(unrest / 2);
  if (location.freeCity) prosperity += 5;
  prosperity = clamp(prosperity, 5, 95);
  const crimeTarget = clamp(
    22 + Math.floor(unrest / 2) + Math.floor((location.dangerLevel ?? 0) / 4) -
      Math.floor((prosperity - 45) / 4),
    0,
    100,
  );
  return { prosperity, crimeTarget };
}

function recordCityHistory(
  db: Database.Database,
  cityId: string,
  period: number,
  prosperity: number,
  crime: number,
): void {
  db.prepare(
    `INSERT INTO city_history (location_id, period, prosperity, crime)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(location_id, period) DO UPDATE SET
       prosperity = excluded.prosperity,
       crime = excluded.crime`,
  ).run(cityId, period, clamp(prosperity, 0, 100), clamp(crime, 0, 100));
}

function tickCity(
  db: Database.Database,
  gameData: CityData,
  location: Location,
  state: CityProsperityRow,
  now: number,
): void {
  const key = `city_prosperity_tick:${location.id}`;
  const last = Number(metaGet(db, key) ?? 0);
  if (Number.isFinite(last) && last > 0 && now - last < CITY_PERIOD_MS) return;
  const elapsed = Number.isFinite(last) && last > 0 ? now - last : CITY_PERIOD_MS;
  const steps = Math.max(1, Math.min(24, Math.floor(elapsed / CITY_PERIOD_MS)));
  const { prosperity: baseline, crimeTarget } = cityBaseline(db, gameData, location);
  for (let i = 0; i < steps; i += 1) {
    if (state.prosperity < baseline) state.prosperity += 1;
    else if (state.prosperity > baseline) state.prosperity -= 1;
    const target = clamp(
      crimeTarget - Math.floor((state.prosperity - baseline) / 8),
      0,
      100,
    );
    if (state.crime < target) state.crime += 1;
    else if (state.crime > target) state.crime -= 1;
    const tickTime = now - (steps - i - 1) * CITY_PERIOD_MS;
    recordCityHistory(
      db,
      location.id,
      Math.floor(tickTime / CITY_PERIOD_MS),
      state.prosperity,
      state.crime,
    );
  }
  state.updatedAt = new Date(now).toISOString();
  saveCityRow(db, state);
  recordCityHistory(
    db,
    location.id,
    Math.floor(now / CITY_PERIOD_MS),
    state.prosperity,
    state.crime,
  );
  metaSet(db, key, String(now));
}

/** Lazily seeds and ticks one city; returns null for non-city locations. */
export function ensureCityState(
  db: Database.Database,
  gameData: CityData,
  locationId: string,
  now = Date.now(),
): CityProsperityRow | null {
  const location = gameData.world.locations.find((entry) => entry.id === locationId);
  if (!location || location.type !== 'city') return null;
  let state = getCityRow(db, locationId);
  if (!state) {
    const baseline = cityBaseline(db, gameData, location);
    state = {
      locationId,
      prosperity: baseline.prosperity,
      crime: baseline.crimeTarget,
      updatedAt: new Date(now).toISOString(),
    };
    saveCityRow(db, state);
    metaSet(db, `city_prosperity_tick:${locationId}`, String(now));
    recordCityHistory(
      db,
      locationId,
      Math.floor(now / CITY_PERIOD_MS),
      state.prosperity,
      state.crime,
    );
    return state;
  }
  tickCity(db, gameData, location, state, now);
  return state;
}

export function getHomeCityId(db: Database.Database, characterId = activeCharacterId(db)): string | null {
  if (!characterId) return null;
  const row = db
    .prepare('SELECT location_id FROM character_home_city WHERE character_id = ?')
    .get(characterId) as { location_id: string } | undefined;
  return row?.location_id ?? null;
}

export function setHomeCity(
  db: Database.Database,
  gameData: CityData,
  locationId: string,
  characterId = activeCharacterId(db),
): { ok: true } | { ok: false; error: 'not_city' | 'not_found' } {
  const location = gameData.world.locations.find((entry) => entry.id === locationId);
  if (!location) return { ok: false, error: 'not_found' };
  if (location.type !== 'city') return { ok: false, error: 'not_city' };
  if (!characterId) return { ok: false, error: 'not_found' };
  db.prepare(
    `INSERT INTO character_home_city (character_id, location_id, chosen_at)
     VALUES (?, ?, ?)
     ON CONFLICT(character_id) DO UPDATE SET
       location_id = excluded.location_id,
       chosen_at = excluded.chosen_at`,
  ).run(characterId, locationId, new Date().toISOString());
  return { ok: true };
}

function getContributionRow(
  db: Database.Database,
  characterId: number,
  cityId: string,
): { points: number; soldValue: number; crimeWins: number } {
  const row = db
    .prepare(
      `SELECT points, sold_value, crime_wins FROM character_city_contribution
       WHERE character_id = ? AND location_id = ?`,
    )
    .get(characterId, cityId) as
    | { points: number; sold_value: number; crime_wins: number }
    | undefined;
  return {
    points: row?.points ?? 0,
    soldValue: row?.sold_value ?? 0,
    crimeWins: row?.crime_wins ?? 0,
  };
}

function addContribution(
  db: Database.Database,
  characterId: number,
  cityId: string,
  period: number,
  delta: { points: number; soldValue?: number; crimeWins?: number },
  now: number,
): void {
  const stamps = new Date(now).toISOString();
  db.prepare(
    `INSERT INTO character_city_contribution
       (character_id, location_id, points, sold_value, crime_wins, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(character_id, location_id) DO UPDATE SET
       points = points + excluded.points,
       sold_value = sold_value + excluded.sold_value,
       crime_wins = crime_wins + excluded.crime_wins,
       updated_at = excluded.updated_at`,
  ).run(
    characterId,
    cityId,
    Math.max(0, delta.points),
    Math.max(0, delta.soldValue ?? 0),
    Math.max(0, delta.crimeWins ?? 0),
    stamps,
  );
  db.prepare(
    `INSERT INTO character_city_history
       (character_id, location_id, period, points, sold_value, crime_wins)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(character_id, location_id, period) DO UPDATE SET
       points = points + excluded.points,
       sold_value = sold_value + excluded.sold_value,
       crime_wins = crime_wins + excluded.crime_wins`,
  ).run(
    characterId,
    cityId,
    period,
    Math.max(0, delta.points),
    Math.max(0, delta.soldValue ?? 0),
    Math.max(0, delta.crimeWins ?? 0),
  );
}

function addProsperity(
  db: Database.Database,
  cityId: string,
  deltaProsperity: number,
  deltaCrime: number,
  now: number,
): CityProsperityRow | null {
  const row = getCityRow(db, cityId);
  if (!row) return null;
  row.prosperity = clamp(row.prosperity + deltaProsperity, 0, 100);
  row.crime = clamp(row.crime + deltaCrime, 0, 100);
  row.updatedAt = new Date(now).toISOString();
  saveCityRow(db, row);
  recordCityHistory(db, cityId, Math.floor(now / CITY_PERIOD_MS), row.prosperity, row.crime);
  return row;
}

/**
 * Selling in a city shop raises the city's prosperity and the character's
 * contribution; resource sales count more than gear dumping and the home city
 * gives a 1.5x bonus.
 */
export function recordCitySale(
  db: Database.Database,
  gameData: CityData,
  locationId: string,
  item: Item,
  totalPrice: number,
  now = Date.now(),
): CityContributionResult | null {
  const location = gameData.world.locations.find((entry) => entry.id === locationId);
  if (!location || location.type !== 'city') return null;
  const characterId = activeCharacterId(db);
  if (!characterId) return null;
  const state = ensureCityState(db, gameData, locationId, now);
  if (!state) return null;
  const homeCityId = getHomeCityId(db, characterId);
  const home = homeCityId === locationId;
  const isResource =
    item.tags.includes('resource') ||
    item.tags.includes('crafting') ||
    item.tags.includes('junk');
  const base = Math.max(1, Math.floor(totalPrice / (isResource ? 5 : 20)));
  const points = Math.max(1, Math.round(base * (home ? CITY_HOME_BONUS : 1)));
  const gain = clamp(Math.round(points / 4), 1, 5);
  const updated = addProsperity(db, locationId, gain, 0, now) ?? state;
  addContribution(
    db,
    characterId,
    locationId,
    Math.floor(now / CITY_PERIOD_MS),
    { points, soldValue: totalPrice },
    now,
  );
  return {
    cityId: locationId,
    points,
    home,
    prosperity: updated.prosperity,
    crime: updated.crime,
    homeCityId,
  };
}

/**
 * Victory in a city crime battle (a corsair actor or the city patrol route).
 * Lowers crime and unrest, adds contribution/prosperity; the home city bonus
 * applies too.
 */
export function recordCityCrimeDefense(
  db: Database.Database,
  gameData: CityData,
  cityId: string,
  basePoints = 15,
  now = Date.now(),
): CityContributionResult | null {
  const location = gameData.world.locations.find((entry) => entry.id === cityId);
  if (!location || location.type !== 'city') return null;
  const characterId = activeCharacterId(db);
  if (!characterId) return null;
  const state = ensureCityState(db, gameData, cityId, now);
  if (!state) return null;
  const homeCityId = getHomeCityId(db, characterId);
  const home = homeCityId === cityId;
  const points = Math.max(1, Math.round(basePoints * (home ? CITY_HOME_BONUS : 1)));
  const crimeDrop = clamp(4 + Math.floor(points / 5), 4, 12);
  const prosperityGain = clamp(Math.round(points / 6), 1, 4);
  const updated = addProsperity(db, cityId, prosperityGain, -crimeDrop, now) ?? state;
  addContribution(
    db,
    characterId,
    cityId,
    Math.floor(now / CITY_PERIOD_MS),
    { points, crimeWins: 1 },
    now,
  );
  // Tie the fight back to the existing strategic unrest value.
  const strategy = getLocationStrategy(db, cityId);
  if (strategy) {
    saveLocationStrategy(db, {
      ...strategy,
      unrest: Math.max(0, strategy.unrest - 3),
      updatedAt: new Date(now).toISOString(),
    });
  }
  return {
    cityId,
    points,
    home,
    prosperity: updated.prosperity,
    crime: updated.crime,
    homeCityId,
  };
}

export interface CityHistoryPoint {
  period: number;
  date: string;
  points: number;
  soldValue: number;
  crimeWins: number;
  prosperity: number;
  crime: number;
  current: boolean;
}

export interface CityProsperityView {
  locationId: string;
  prosperity: number;
  crime: number;
  baseline: number;
  homeCity: boolean;
  homeCityId: string | null;
  contribution: { points: number; soldValue: number; crimeWins: number };
  history: CityHistoryPoint[];
  unlocked: Array<{ itemId: string; nameKey: string; iconImage?: string; minProsperity: number }>;
  nextUnlock: { itemId: string; nameKey: string; minProsperity: number } | null;
  canPatrol: boolean;
}

export function getCityProsperityView(
  db: Database.Database,
  gameData: CityData,
  location: Location,
  now = Date.now(),
): CityProsperityView | null {
  if (location.type !== 'city') return null;
  const state = ensureCityState(db, gameData, location.id, now);
  if (!state) return null;
  const characterId = activeCharacterId(db);
  const homeCityId = characterId ? getHomeCityId(db, characterId) : null;
  const currentPeriod = Math.floor(now / CITY_PERIOD_MS);
  const contribution = characterId
    ? getContributionRow(db, characterId, location.id)
    : { points: 0, soldValue: 0, crimeWins: 0 };
  const periods: number[] = [];
  for (let i = CITY_HISTORY_PERIODS - 1; i >= 0; i -= 1) {
    periods.push(currentPeriod - i);
  }
  const history: CityHistoryPoint[] = periods.map((period) => {
    const cityRow = db
      .prepare(
        'SELECT prosperity, crime FROM city_history WHERE location_id = ? AND period = ?',
      )
      .get(location.id, period) as { prosperity: number; crime: number } | undefined;
    const charRow =
      characterId !== undefined && characterId > 0
        ? (db
            .prepare(
              `SELECT points, sold_value, crime_wins FROM character_city_history
               WHERE character_id = ? AND location_id = ? AND period = ?`,
            )
            .get(characterId, location.id, period) as
            | { points: number; sold_value: number; crime_wins: number }
            | undefined)
        : undefined;
    const isCurrent = period === currentPeriod;
    return {
      period,
      date: new Date(period * CITY_PERIOD_MS).toISOString(),
      points: charRow?.points ?? 0,
      soldValue: charRow?.sold_value ?? 0,
      crimeWins: charRow?.crime_wins ?? 0,
      prosperity: isCurrent ? state.prosperity : (cityRow?.prosperity ?? state.prosperity),
      crime: isCurrent ? state.crime : (cityRow?.crime ?? state.crime),
      current: isCurrent,
    };
  });
  const itemById = new Map(gameData.items.items.map((item) => [item.id, item]));
  const unlocked = CITY_PROSPERITY_GOODS.filter(
    (good) => state.prosperity >= good.minProsperity,
  ).map((good) => {
    const item = itemById.get(good.itemId);
    return {
      itemId: good.itemId,
      nameKey: item?.nameKey ?? `item.${good.itemId}.name`,
      ...(item?.iconImage ? { iconImage: item.iconImage } : {}),
      minProsperity: good.minProsperity,
    };
  });
  const next = CITY_PROSPERITY_GOODS.find(
    (good) => state.prosperity < good.minProsperity,
  );
  const nextItem = next ? itemById.get(next.itemId) : undefined;
  return {
    locationId: location.id,
    prosperity: state.prosperity,
    crime: state.crime,
    baseline: cityBaseline(db, gameData, location).prosperity,
    homeCity: homeCityId === location.id,
    homeCityId,
    contribution,
    history,
    unlocked,
    nextUnlock: next
      ? {
          itemId: next.itemId,
          nameKey: nextItem?.nameKey ?? `item.${next.itemId}.name`,
          minProsperity: next.minProsperity,
        }
      : null,
    canPatrol: state.crime > 0,
  };
}

/**
 * Adds/removes the prosperity-gated crafting materials in a city shop and
 * refills them on the normal restock window. Existing base stock rows are not
 * changed here, so prosperity never breaks the pinned base quantities.
 */
export function applyCityProsperityStock(
  db: Database.Database,
  gameData: CityData,
  shop: Shop,
  now = Date.now(),
  restocked = false,
): ShopStateRow[] {
  const location = gameData.world.locations.find((entry) => entry.id === shop.locationId);
  if (!location || location.type !== 'city') return getShopState(db, shop.id);
  const state = ensureCityState(db, gameData, location.id, now);
  if (!state) return getShopState(db, shop.id);
  const states = getShopState(db, shop.id);
  const byItem = new Map(states.map((row) => [row.itemId, row]));
  const baseIds = new Set(shop.stock.map((entry) => entry.itemId));
  const stamp = new Date(now).toISOString();
  // v1.51: basic resource quantities on the shelf scale with city prosperity.
  // A rich city stocks up to ~1.5x the base batch; a poor one about half.
  if (restocked) {
    const factor = 0.5 + state.prosperity / 100;
    for (const entry of shop.stock) {
      const item = gameData.items.items.find((row) => row.id === entry.itemId);
      if (!item) continue;
      const tags = item.tags ?? [];
      if (!tags.includes('resource') && !tags.includes('ingredient')) continue;
      const row = byItem.get(entry.itemId);
      if (!row) continue;
      const qty = Math.max(1, Math.round(entry.baseQty * factor));
      setShopStock(db, shop.id, entry.itemId, row.playerStock + qty, row.playerStock);
    }
  }
  for (const good of CITY_PROSPERITY_GOODS) {
    if (baseIds.has(good.itemId)) continue;
    const unlocked = state.prosperity >= good.minProsperity;
    const row = byItem.get(good.itemId);
    if (unlocked) {
      if (!row) {
        upsertShopState(db, shop.id, good.itemId, {
          stock: good.baseStock,
          inflation: 0,
          trend: 0,
          restockedAt: stamp,
        });
      } else if (restocked) {
        setShopStock(
          db,
          shop.id,
          good.itemId,
          row.playerStock + good.baseStock,
          row.playerStock,
        );
      }
    } else if (row) {
      // Prosperity dropped below the threshold: hide the NPC supply but never
      // delete what players themselves sold to this shop.
      setShopStock(db, shop.id, good.itemId, row.playerStock, row.playerStock);
    }
  }
  return getShopState(db, shop.id);
}

/** Minimal city summary embedded in the shop reply. */
export function shopCitySummary(
  db: Database.Database,
  gameData: CityData,
  shop: Shop,
  now = Date.now(),
) {
  const location = gameData.world.locations.find((entry) => entry.id === shop.locationId);
  if (!location || location.type !== 'city') return null;
  const view = getCityProsperityView(db, gameData, location, now);
  if (!view) return null;
  return {
    locationId: view.locationId,
    nameKey: location.nameKey,
    prosperity: view.prosperity,
    crime: view.crime,
    homeCity: view.homeCity,
    homeCityId: view.homeCityId,
    contribution: view.contribution,
    unlocked: view.unlocked.map((entry) => entry.itemId),
  };
}


/**
 * Quests and contracts given/finished in a city also feed its prosperity.
 * The home city gets the same 1.5x contribution bonus as trade.
 */
export function recordCityCivicContribution(
  db: Database.Database,
  gameData: CityData,
  locationId: string,
  basePoints: number,
  now = Date.now(),
): CityContributionResult | null {
  const location = gameData.world.locations.find((entry) => entry.id === locationId);
  if (!location || location.type !== 'city') return null;
  const characterId = activeCharacterId(db);
  if (!characterId) return null;
  const state = ensureCityState(db, gameData, locationId, now);
  if (!state) return null;
  const homeCityId = getHomeCityId(db, characterId);
  const home = homeCityId === locationId;
  const points = Math.max(1, Math.round(Math.max(1, basePoints) * (home ? CITY_HOME_BONUS : 1)));
  const gain = clamp(Math.round(points / 4), 1, 5);
  const updated = addProsperity(db, locationId, gain, -1, now) ?? state;
  addContribution(
    db,
    characterId,
    locationId,
    Math.floor(now / CITY_PERIOD_MS),
    { points },
    now,
  );
  return {
    cityId: locationId,
    points,
    home,
    prosperity: updated.prosperity,
    crime: updated.crime,
    homeCityId,
  };
}

/**
 * Negative player actions: killing a faction's patrols or assaulting its
 * garrisons damages the prosperity of every city that faction controls.
 */
export function recordCityHostileAction(
  db: Database.Database,
  gameData: CityData,
  factionId: string | null,
  prosperityLoss: number,
  crimeGain: number,
  now = Date.now(),
): CityContributionResult[] {
  if (!factionId || factionId === 'neutral') return [];
  const cities = gameData.world.locations.filter(
    (location) =>
      location.type === 'city' && effectiveControllerId(db, location) === factionId,
  );
  const results: CityContributionResult[] = [];
  for (const city of cities) {
    const state = ensureCityState(db, gameData, city.id, now);
    if (!state) continue;
    const updated =
      addProsperity(db, city.id, -Math.max(1, prosperityLoss), Math.max(0, crimeGain), now) ??
      state;
    results.push({
      cityId: city.id,
      points: -Math.max(1, prosperityLoss),
      home: getHomeCityId(db) === city.id,
      prosperity: updated.prosperity,
      crime: updated.crime,
      homeCityId: getHomeCityId(db),
    });
  }
  return results;
}

/**
 * Losing a resource site/mine (or the city itself) to a capture hurts the
 * previous controller's cities. `previousFactionId` is the controller that
 * owned the location before the assault.
 */
export function recordCityResourceLoss(
  db: Database.Database,
  gameData: CityData,
  locationId: string,
  previousFactionId: string | null,
  now = Date.now(),
): CityContributionResult[] {
  const location = gameData.world.locations.find((entry) => entry.id === locationId);
  if (!location) return [];
  const loss = location.type === 'city' ? 8 : location.type === 'mine' ? 5 : 3;
  const results = recordCityHostileAction(
    db,
    gameData,
    previousFactionId,
    loss,
    location.type === 'city' ? 6 : 3,
    now,
  );
  if (location.type === 'city') {
    const state = ensureCityState(db, gameData, locationId, now);
    if (state) {
      const updated = addProsperity(db, locationId, -loss, 6, now) ?? state;
      results.push({
        cityId: locationId,
        points: -loss,
        home: getHomeCityId(db) === locationId,
        prosperity: updated.prosperity,
        crime: updated.crime,
        homeCityId: getHomeCityId(db),
      });
    }
  }
  return results;
}

/**
 * Buying out a city's supplies starves the market: once the NPC stock of all
 * resource/consumable goods is gone, prosperity drops and crime rises. The
 * penalty is applied at most once per city per game day.
 */
export function recordCityShopDepletion(
  db: Database.Database,
  gameData: CityData,
  shop: Shop,
  now = Date.now(),
): CityContributionResult | null {
  const location = gameData.world.locations.find((entry) => entry.id === shop.locationId);
  if (!location || location.type !== 'city') return null;
  const itemById = new Map(gameData.items.items.map((item) => [item.id, item]));
  const states = getShopState(db, shop.id);
  const supplyRows: Array<{ state: ShopStateRow; baseQty: number; isResource: boolean }> = [];
  for (const entry of shop.stock) {
    const item = itemById.get(entry.itemId);
    if (!item) continue;
    if (item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack') continue;
    const state = states.find((row) => row.itemId === entry.itemId);
    if (!state) continue;
    supplyRows.push({
      state,
      baseQty: entry.baseQty,
      isResource: item.tags.includes('resource') || item.tags.includes('crafting'),
    });
  }
  if (supplyRows.length === 0) return null;
  const npcLeft = (row: ShopStateRow) => Math.max(0, row.stock - row.playerStock);
  const resourceRows = supplyRows.filter((row) => row.isResource);
  const baseResources = resourceRows.reduce((sum, row) => sum + row.baseQty, 0);
  const leftResources = resourceRows.reduce((sum, row) => sum + npcLeft(row.state), 0);
  const baseAll = supplyRows.reduce((sum, row) => sum + row.baseQty, 0);
  const leftAll = supplyRows.reduce((sum, row) => sum + npcLeft(row.state), 0);
  const resourcesGone = baseResources > 0 && leftResources <= 0;
  const suppliesGone = baseAll > 0 && leftAll <= Math.max(1, Math.floor(baseAll * 0.1));
  if (!resourcesGone && !suppliesGone) return null;
  const period = Math.floor(now / CITY_PERIOD_MS);
  const key = `city_shop_depleted:${location.id}:${period}`;
  if (metaGet(db, key)) return null;
  metaSet(db, key, '1');
  const state = ensureCityState(db, gameData, location.id, now);
  if (!state) return null;
  const updated = addProsperity(db, location.id, -7, 5, now) ?? state;
  const characters = db.prepare('SELECT character_id FROM character_home_city WHERE location_id = ?').all(location.id) as Array<{ character_id: number }>;
  for (const row of characters) {
    addContribution(
      db,
      row.character_id,
      location.id,
      period,
      { points: 0 },
      now,
    );
  }
  return {
    cityId: location.id,
    points: -7,
    home: getHomeCityId(db) === location.id,
    prosperity: updated.prosperity,
    crime: updated.crime,
    homeCityId: getHomeCityId(db),
  };
}

/** Home-city resource sales pay 10% more (capped by the no-arbitrage rule). */
export function homeCitySellBonus(
  db: Database.Database,
  locationId: string,
  item: Item,
): number {
  if (!item.tags.includes('resource') && !item.tags.includes('crafting') && !item.tags.includes('junk')) {
    return 1;
  }
  return getHomeCityId(db) === locationId ? 1.1 : 1;
}

/** City types and controller info for the map/location payload. */
export function listCityProsperity(
  db: Database.Database,
  gameData: CityData,
  now = Date.now(),
): Array<{ locationId: string; prosperity: number; crime: number; controllerId: string | null }> {
  const results: Array<{ locationId: string; prosperity: number; crime: number; controllerId: string | null }> = [];
  for (const location of gameData.world.locations) {
    if (location.type !== 'city') continue;
    const state = ensureCityState(db, gameData, location.id, now);
    if (!state) continue;
    results.push({
      locationId: location.id,
      prosperity: state.prosperity,
      crime: state.crime,
      controllerId: effectiveControllerId(db, location),
    });
  }
  return results;
}

export function cityStrategySummary(
  db: Database.Database,
  gameData: CityData,
  locationId: string,
  now = Date.now(),
): { prosperity: number; crime: number; baseline: number; controllingFaction: string | null } | null {
  const location = gameData.world.locations.find((entry) => entry.id === locationId);
  if (!location || location.type !== 'city') return null;
  const state = ensureCityState(db, gameData, locationId, now);
  if (!state) return null;
  return {
    prosperity: state.prosperity,
    crime: state.crime,
    baseline: cityBaseline(db, gameData, location).prosperity,
    controllingFaction: effectiveControllerId(db, location),
  };
}


export interface CityDailyReport {
  cityId: string;
  nameKey: string;
  prosperity: number;
  crime: number;
  periodPoints: number;
  periodCrimeWins: number;
  messageKey: 'ui.city.report.valued' | 'ui.city.report.idle';
  unlocked: Array<{ itemId: string; nameKey: string; iconImage?: string }>;
  nextUnlock: { itemId: string; nameKey: string; minProsperity: number } | null;
  homeCity: boolean;
}

/**
 * Once per city per game day the mayor sends a short report. Only a settled
 * home city (or the city with the player's latest contribution) gets one; the
 * message is acknowledged by reading it so a reload does not spam it.
 */
export function takeCityDailyReport(
  db: Database.Database,
  gameData: CityData,
  now = Date.now(),
): CityDailyReport | null {
  const characterId = activeCharacterId(db);
  if (!characterId) return null;
  let cityId = getHomeCityId(db, characterId);
  if (!cityId) {
    const row = db
      .prepare(
        `SELECT location_id FROM character_city_contribution
         WHERE character_id = ? ORDER BY updated_at DESC LIMIT 1`,
      )
      .get(characterId) as { location_id: string } | undefined;
    cityId = row?.location_id ?? null;
  }
  if (!cityId) return null;
  const location = gameData.world.locations.find(
    (entry) => entry.id === cityId && entry.type === 'city',
  );
  if (!location) return null;
  const period = Math.floor(now / CITY_PERIOD_MS);
  const key = `city_report:${characterId}:${cityId}:${period}`;
  if (metaGet(db, key)) return null;
  const view = getCityProsperityView(db, gameData, location, now);
  if (!view) return null;
  const periodRow = db
    .prepare(
      `SELECT points, crime_wins FROM character_city_history
       WHERE character_id = ? AND location_id = ? AND period = ?`,
    )
    .get(characterId, cityId, period) as
    | { points: number; crime_wins: number }
    | undefined;
  const periodPoints = periodRow?.points ?? 0;
  const periodCrimeWins = periodRow?.crime_wins ?? 0;
  // Nothing happened in a non-home city: no need for a report.
  const hasHistory = db
    .prepare(
      `SELECT 1 AS x FROM character_city_history
       WHERE character_id = ? AND location_id = ? AND period >= ? LIMIT 1`,
    )
    .get(characterId, cityId, period - 1);
  if (!view.homeCity && !hasHistory) return null;
  metaSet(db, key, '1');
  return {
    cityId,
    nameKey: location.nameKey,
    prosperity: view.prosperity,
    crime: view.crime,
    periodPoints,
    periodCrimeWins,
    messageKey:
      periodPoints > 0 || periodCrimeWins > 0
        ? 'ui.city.report.valued'
        : 'ui.city.report.idle',
    unlocked: view.unlocked,
    nextUnlock: view.nextUnlock,
    homeCity: view.homeCity,
  };
}
