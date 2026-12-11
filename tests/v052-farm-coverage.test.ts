// v0.52: high-level farming coverage. Low levels intentionally have many
// overlapping mines; from level 11 the world must offer at least two distinct
// places (open zone, mine or dungeon) for every character level.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

type FarmPlace = {
  id: string;
  kind: 'mine' | 'dungeon' | 'surface';
  levelRange: [number, number];
};

function farmPlaces(): FarmPlace[] {
  const places: FarmPlace[] = [];
  const mineIds = new Set(
    gameData.world.locations.filter((l) => l.type === 'mine').map((l) => l.id),
  );
  for (const location of gameData.world.locations) {
    if (location.type === 'city') continue;
    const isMine = mineIds.has(location.id);
    if (!isMine && location.spawnTable.length === 0) continue;
    places.push({
      id: location.id,
      kind: isMine ? 'mine' : 'surface',
      levelRange: location.levelRange,
    });
  }
  for (const dungeon of gameData.dungeons.dungeons) {
    if (dungeon.kind === 'mine' || mineIds.has(dungeon.locationId)) continue;
    const host = gameData.world.locations.find((l) => l.id === dungeon.locationId);
    if (!host) continue;
    places.push({ id: dungeon.id, kind: 'dungeon', levelRange: host.levelRange });
  }
  return places;
}

describe('v0.52 farming coverage', () => {
  it('has at least two farming places per level from 11 to 25', () => {
    const places = farmPlaces();
    for (let level = 11; level <= 25; level += 1) {
      const matching = places.filter(
        (place) => place.levelRange[0] <= level && level <= place.levelRange[1],
      );
      expect(matching.length, `level ${level}: ${matching.map((p) => p.id).join(', ')}`)
        .toBeGreaterThanOrEqual(2);
    }
  });

  it('adds high-level dungeons with a boss room', () => {
    for (const id of ['dead_facility_bunker', 'sunken_vault', 'hell_gate_forge']) {
      const dungeon = gameData.dungeons.dungeons.find((entry) => entry.id === id);
      expect(dungeon, id).toBeDefined();
      expect(dungeon!.minLevel).toBeGreaterThanOrEqual(10);
      expect(dungeon!.rooms.at(-1)?.type).toBe('boss');
    }
  });

  it('keeps the neutral teleport enclave three hops from the hub', () => {
    const outpost = gameData.world.locations.find((l) => l.id === 'bone_yard_outpost');
    expect(outpost).toBeDefined();
    expect(gameData.sectors!.assignments.bone_yard_outpost).toBe('neutral');

    const distances = (from: string): Map<string, number> => {
      const map = new Map<string, number>([[from, 0]]);
      const queue = [from];
      while (queue.length > 0) {
        const current = queue.shift()!;
        const location = gameData.world.locations.find((l) => l.id === current)!;
        for (const connection of location.connections) {
          if (!map.has(connection.to)) {
            map.set(connection.to, map.get(current)! + 1);
            queue.push(connection.to);
          }
        }
      }
      return map;
    };
    expect(distances('ash_fields').get('bone_yard_outpost')).toBe(3);
    const fromZarya = distances('zarya').get('bone_yard_outpost')!;
    expect(fromZarya).toBeGreaterThanOrEqual(3);
    expect(fromZarya).toBeLessThanOrEqual(12);
  });
});
