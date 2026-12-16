// v0.93: illustrated world map art — runtime sprites, icon mapping, biome
// blobs and deterministic terrain stamp placement.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BIOME_BLOBS,
  BIOME_STAMPS,
  LOCATION_ICONS,
  LOCATION_ICON_KEYS,
  TERRAIN_STAMPS,
  TERRAIN_STAMP_NAMES,
  biomeAtPoint,
  buildTerrainDecor,
  locationArtKey,
  locationIconUrl,
} from '../client/js/map-art.js';

const ROOT = path.resolve(__dirname, '..');
const world = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/world.json'), 'utf8'));
const bounds = { minX: -179, minY: -179, maxX: 180, maxY: 180 };

/** Read PNG dimensions and colour type from the IHDR chunk. */
function pngInfo(file) {
  const buffer = fs.readFileSync(file);
  expect(buffer.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    colorType: buffer.readUInt8(25),
  };
}

describe('v0.93 map art atlases', () => {
  it('ships 32 transparent runtime sprites at 192x192', () => {
    expect(TERRAIN_STAMP_NAMES).toHaveLength(16);
    expect(LOCATION_ICON_KEYS).toHaveLength(16);
    for (const url of [...Object.values(TERRAIN_STAMPS), ...Object.values(LOCATION_ICONS)]) {
      expect(url).toMatch(/^\/assets\/map\/(terrain|locations)\/[\w_]+\.png$/);
      const file = path.join(ROOT, 'client', url);
      expect(fs.existsSync(file), file).toBe(true);
      const info = pngInfo(file);
      expect(info, file).toEqual({ width: 192, height: 192, colorType: 6 });
      expect(fs.statSync(file).size, file).toBeGreaterThan(2000);
    }
  });

  it('ships the seamless 512x512 relief overlay', () => {
    const file = path.join(ROOT, 'client/assets/textures/map/relief_shade.png');
    expect(pngInfo(file)).toEqual({ width: 512, height: 512, colorType: 2 });
  });

  it('maps every real location to an existing location icon', () => {
    expect(locationArtKey({ id: 'zarya', type: 'city' })).toBe('city_neutral');
    expect(locationArtKey({ id: 'soviet_base', type: 'city' })).toBe('city_soviet');
    expect(locationArtKey({ id: 'pepel', type: 'city' })).toBe('city_usa');
    expect(locationArtKey({ id: 'rusty_key', type: 'city' })).toBe('city_europe');
    expect(locationArtKey({ id: 'caravan_stop', type: 'camp' })).toBe('caravan_stop');
    // An unknown city falls back to the neutral icon by controller.
    expect(
      locationArtKey({ id: 'new_city', type: 'city', controllingFaction: 'china' }),
    ).toBe('city_china');
    expect(locationArtKey({ id: 'new_city', type: 'city' })).toBe('city_neutral');
    expect(locationArtKey({ id: 'some_mine', type: 'mine' })).toMatch(/^mine_/);
    expect(locationArtKey({ id: 'ash_road', type: 'road' })).toBe('road_post');

    for (const loc of world.locations) {
      const key = locationArtKey(loc);
      expect(LOCATION_ICON_KEYS, `${loc.id} -> ${key}`).toContain(key);
      const file = path.join(ROOT, 'client', locationIconUrl(loc));
      expect(fs.existsSync(file), file).toBe(true);
    }
    // Every icon except the reserve/fallback China city look is used by the
    // shipped world data (city_china is covered by the faction fallback above).
    const used = new Set(world.locations.map((loc) => locationArtKey(loc)));
    for (const key of LOCATION_ICON_KEYS) {
      if (key === 'city_china') continue;
      expect(used.has(key), `unused icon ${key}`).toBe(true);
    }
  });

  it('paints organic biome blobs and maps points to them', () => {
    expect(Object.keys(BIOME_BLOBS).sort()).toEqual(['ash', 'desert', 'grass']);
    expect(biomeAtPoint(-120, -120)).toBe('grass');
    expect(biomeAtPoint(150, -110)).toBe('ash');
    expect(biomeAtPoint(160, 120)).toBe('desert');
    expect(biomeAtPoint(0, 0)).toBe('dirt');
    for (const biome of Object.keys(BIOME_STAMPS)) {
      for (const name of BIOME_STAMPS[biome]) {
        expect(TERRAIN_STAMP_NAMES).toContain(name);
      }
    }
  });

  it('groups terrain into dense forests, mountain ranges and groves', () => {
    const decor = buildTerrainDecor(world.locations, bounds);
    expect(decor.length).toBeGreaterThan(300);
    // Every stamp type is present, and mountains/forests appear as clusters
    // rather than lone scattered icons.
    const counts = {};
    for (const stamp of decor) counts[stamp.name] = (counts[stamp.name] ?? 0) + 1;
    for (const name of TERRAIN_STAMP_NAMES) {
      expect(counts[name] ?? 0, `missing ${name}`).toBeGreaterThan(0);
    }
    expect(counts.mountains).toBeGreaterThan(12);
    expect(counts.pine_forest).toBeGreaterThan(15);
    expect(counts.dead_trees).toBeGreaterThan(8);
    let clustered = 0;
    for (const stamp of decor) {
      if (decor.some((other) => other !== stamp && Math.hypot(stamp.x - other.x, stamp.y - other.y) < 16)) {
        clustered += 1;
      }
    }
    expect(clustered / decor.length).toBeGreaterThan(0.9);
  });

  it('scatters terrain deterministically away from locations and roads', () => {
    const first = buildTerrainDecor(world.locations, bounds);
    const second = buildTerrainDecor(world.locations, bounds);
    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThan(300);
    const roadSegments = [];
    const byId = new Map(world.locations.map((loc) => [loc.id, loc]));
    const seen = new Set();
    for (const loc of world.locations) {
      for (const conn of loc.connections ?? []) {
        const target = byId.get(conn.to);
        if (!target) continue;
        const key = [loc.id, target.id].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        roadSegments.push([loc.coords.x, loc.coords.y, target.coords.x, target.coords.y]);
      }
    }
    const segmentDistance = (px, py, [ax, ay, bx, by]) => {
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
      return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
    };
    for (const stamp of first) {
      expect(TERRAIN_STAMP_NAMES).toContain(stamp.name);
      expect(stamp.url).toBe(TERRAIN_STAMPS[stamp.name]);
      expect(stamp.x).toBeGreaterThan(bounds.minX);
      expect(stamp.x).toBeLessThan(bounds.maxX);
      expect(stamp.y).toBeGreaterThan(bounds.minY);
      expect(stamp.y).toBeLessThan(bounds.maxY);
      for (const loc of world.locations) {
        const distance = Math.hypot(loc.coords.x - stamp.x, loc.coords.y - stamp.y);
        expect(distance, `${stamp.name} near ${loc.id}`).toBeGreaterThanOrEqual(12.9);
      }
      for (const segment of roadSegments) {
        expect(segmentDistance(stamp.x, stamp.y, segment)).toBeGreaterThanOrEqual(2.35);
      }
    }
  });
});
