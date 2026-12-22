// v0.51: safe-zone sectors. The central free city cannot be captured and
// hostile battles cannot start inside it. The Arena is a training facility and
// is deliberately not covered by this check.
//
// v1.72: every city is a safe zone. A town has its own peace as long as nobody
// declares a siege: the player cannot start a fight against residents (or be
// jumped by one) inside a town, but the Arena, the enlistment office, the
// interludes and the city siege are all still allowed. A siege is the explicit
// exception, not the rule, so `isSafeZoneLocation` keeps reporting the zone and
// the siege route opts out of the check on purpose.

import type { GameData } from '../../schemas/loader';

/** Location ids that belong to a sector with `safeZone: true`. */
export function safeZoneLocationIds(gameData: GameData): Set<string> {
  const safeSectors = new Set(
    (gameData.sectors?.sectors ?? [])
      .filter((sector) => sector.safeZone)
      .map((sector) => sector.id),
  );
  const ids = new Set<string>();
  for (const [locationId, sectorId] of Object.entries(
    gameData.sectors?.assignments ?? {},
  )) {
    if (safeSectors.has(sectorId)) ids.add(locationId);
  }
  return ids;
}

/**
 * v1.72: the civil peace of a town. It covers the arena/interlude suit too,
 * but does NOT remove a city from the strategic capture pool: a faction can
 * still besiege a capital, and the player can siege it as well. Keep this
 * helper separate from `safeZoneLocationIds` so faction strategy keeps
 * working while battle routes refuse unwarranted fights in a town.
 */
export function isCivilianPeaceLocation(
  gameData: GameData,
  locationId: string | null | undefined,
): boolean {
  if (!locationId) return false;
  const location = gameData.world.locations.find((entry) => entry.id === locationId);
  return location?.type === 'city';
}

export function isSafeZoneLocation(
  gameData: GameData,
  locationId: string | null | undefined,
): boolean {
  if (isCivilianPeaceLocation(gameData, locationId)) return true;
  if (!locationId) return false;
  const sectorId = gameData.sectors?.assignments[locationId];
  if (!sectorId) return false;
  return (gameData.sectors?.sectors ?? []).some(
    (sector) => sector.id === sectorId && sector.safeZone,
  );
}
