// v1.00 world layout: every city is a 1-3 hub, faction capitals sit in the
// corners, teleport pads/landings are 1-3 steps away, and every regional tree
// grows from 3-6 near the capital through 7-12 branches to a unique 12-22+ zone.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const LOCATIONS = gameData.world.locations;
const byId = new Map(LOCATIONS.map((loc) => [loc.id, loc]));

function distances(fromId: string): Map<string, number> {
  const result = new Map<string, number>([[fromId, 0]]);
  const queue = [fromId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const connection of byId.get(current)?.connections ?? []) {
      if (result.has(connection.to)) continue;
      result.set(connection.to, (result.get(current) ?? 0) + 1);
      queue.push(connection.to);
    }
  }
  return result;
}

const CAPITALS: Record<string, string> = {
  soviet: 'soviet_base',
  usa: 'pepel',
  europe: 'rusty_key',
  china: 'caravan_stop',
};

describe('v1.00 world layout', () => {
  it('makes every city a 1-3 hub and places faction capitals at the map edges', () => {
    for (const city of LOCATIONS.filter((loc) => loc.type === 'city')) {
      expect(city.levelRange, city.id).toEqual([1, 3]);
    }
    for (const capId of Object.values(CAPITALS)) {
      const cap = byId.get(capId)!;
      expect(Math.max(Math.abs(cap.coords.x), Math.abs(cap.coords.y)), capId).toBeGreaterThanOrEqual(150);
    }
  });

  it('keeps the neutral start, teleport pad and faction landings in their rings', () => {
    const start = byId.get(gameData.world.startLocationId)!;
    expect(start.id).toBe('zarya');
    expect(start.levelRange).toEqual([1, 3]);
    const fromStart = distances(start.id);
    const pad = byId.get('ash_fields')!;
    expect(pad.levelRange).toEqual([1, 3]);
    expect(fromStart.get(pad.id)).toBe(3);

    for (const faction of Object.values(gameData.teleports!.routes.map((r) => r.factionId))) {
      const guard = faction;
      expect(guard).toBeTruthy();
    }
    for (const factionId of Object.keys(CAPITALS)) {
      const routes = gameData.teleports!.routes.filter((route) => route.factionId === factionId);
      expect(routes, factionId).toHaveLength(2);
      const landingIds = new Set(routes.map((route) => (route.from === 'ash_fields' ? route.to : route.from)));
      expect(landingIds.size, factionId).toBe(1);
      const landingId = [...landingIds][0]!;
      const landing = byId.get(landingId)!;
      expect(landing.type, landingId).not.toBe('city');
      expect(landing.levelRange, landingId).toEqual([3, 6]);
      const hops = distances(CAPITALS[factionId]).get(landingId);
      expect(hops, `${factionId} landing`).toBeGreaterThanOrEqual(1);
      expect(hops, `${factionId} landing`).toBeLessThanOrEqual(3);
    }
  });

  it('gives each faction tree 3-6 entries, 7-12 branches and a unique 12-22+ zone', () => {
    const fromStart = distances('zarya');
    for (const [factionId, capId] of Object.entries(CAPITALS)) {
      const fromCap = distances(capId);
      const own = LOCATIONS.filter(
        (loc) => gameData.sectors!.assignments[loc.id] === factionId,
      );
      expect(own.length, factionId).toBeGreaterThanOrEqual(8);
      const near = own.filter((loc) => {
        const hops = fromCap.get(loc.id);
        return hops !== undefined && hops >= 1 && hops <= 3 &&
          loc.levelRange[0] >= 3 && loc.levelRange[1] <= 6;
      });
      expect(near.length, `${factionId} near 3-6`).toBeGreaterThanOrEqual(3);
      const mid = own.filter(
        (loc) => loc.levelRange[0] <= 10 && loc.levelRange[1] >= 7 && loc.levelRange[1] <= 12,
      );
      expect(mid.length, `${factionId} 7-12 branch`).toBeGreaterThanOrEqual(1);
      const high = own.filter(
        (loc) => loc.levelRange[0] >= 12 && loc.levelRange[1] >= 22,
      );
      expect(high.length, `${factionId} high zone`).toBeGreaterThanOrEqual(1);
      for (const zone of high) {
        expect(zone.levelRange[0], zone.id).toBeLessThanOrEqual(22);
      }
    }
    // High zones are unique per tree and the graph stays connected.
    const highs = LOCATIONS.filter((loc) => loc.levelRange[0] >= 12 && loc.type !== 'mine');
    const highIds = highs.map((loc) => loc.id);
    expect(new Set(highIds).size).toBe(highIds.length);
    expect(highIds.length).toBeGreaterThanOrEqual(4);
    expect(fromStart.size).toBe(LOCATIONS.length);
  });

  it('builds every regional tree and the whole world without cycles', () => {
    const pairs = new Set<string>();
    for (const loc of LOCATIONS) {
      for (const connection of loc.connections) {
        pairs.add([loc.id, connection.to].sort().join('|'));
      }
    }
    expect(pairs.size).toBe(LOCATIONS.length - 1);

    for (const sectorId of ['soviet', 'usa', 'europe', 'china']) {
      const ids = new Set(
        LOCATIONS.filter((loc) => gameData.sectors!.assignments[loc.id] === sectorId)
          .map((loc) => loc.id),
      );
      const internal = new Set<string>();
      for (const loc of LOCATIONS) {
        if (!ids.has(loc.id)) continue;
        for (const connection of loc.connections) {
          if (ids.has(connection.to)) {
            internal.add([loc.id, connection.to].sort().join('|'));
          }
        }
      }
      expect(internal.size, sectorId).toBe(ids.size - 1);
      const root = CAPITALS[sectorId]!;
      const seen = new Set([root]);
      const queue = [root];
      while (queue.length > 0) {
        const current = queue.shift()!;
        for (const connection of byId.get(current)!.connections) {
          if (!ids.has(connection.to) || seen.has(connection.to)) continue;
          seen.add(connection.to);
          queue.push(connection.to);
        }
      }
      expect(seen.size, `${sectorId} tree connectivity`).toBe(ids.size);
    }
  });
});
