// v0.51: safe-zone sectors. The central free city cannot be captured and
// hostile battles cannot start inside it. The Arena is a training facility and
// is deliberately not covered by this check.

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

export function isSafeZoneLocation(
  gameData: GameData,
  locationId: string | null | undefined,
): boolean {
  if (!locationId) return false;
  const sectorId = gameData.sectors?.assignments[locationId];
  if (!sectorId) return false;
  return (gameData.sectors?.sectors ?? []).some(
    (sector) => sector.id === sectorId && sector.safeZone,
  );
}
