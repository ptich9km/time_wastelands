// v0.51: sector summaries for the map/UI. A sector's level range is derived
// from its member locations; it is never stored twice in the data files.

import type { GameData } from '../../schemas/loader';
import type { Sector } from '../../schemas/sectors';

export type SectorSummary = Sector & { levelRange: [number, number] };

export function sectorSummaries(gameData: GameData): SectorSummary[] {
  const locationById = new Map(
    gameData.world.locations.map((location) => [location.id, location]),
  );
  const ranges = new Map<string, [number, number]>();
  for (const [locationId, sectorId] of Object.entries(
    gameData.sectors?.assignments ?? {},
  )) {
    const location = locationById.get(locationId);
    if (!location) continue;
    const current = ranges.get(sectorId);
    const [min, max] = location.levelRange;
    ranges.set(sectorId, [
      current ? Math.min(current[0], min) : min,
      current ? Math.max(current[1], max) : max,
    ]);
  }
  return (gameData.sectors?.sectors ?? []).map((sector) => ({
    ...sector,
    levelRange: ranges.get(sector.id) ?? [1, 1],
  }));
}
