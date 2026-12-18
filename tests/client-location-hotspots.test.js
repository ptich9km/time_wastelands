// v0.5-fix: clickable city landmarks must stay inside their frame and point
// at real i18n keys / shop ids.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { LOCATION_HOTSPOTS, NON_CITY_HOTSPOTS, hotspotsForLocation } from '../client/js/location-hotspots.js';

const ROOT = path.resolve(__dirname, '..');
const ru = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'i18n', 'ru.json'), 'utf8'));
const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'i18n', 'en.json'), 'utf8'));
const shops = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'shops.json'), 'utf8')).shops;
const npcs = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'npcs.json'), 'utf8')).npcs;
const dungeons = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'dungeons.json'), 'utf8')).dungeons;

describe('v0.5 city hotspot manifest', () => {
  it('covers all four generated city views', () => {
    expect(Object.keys(LOCATION_HOTSPOTS).sort()).toEqual([
      'caravan_stop',
      'pepel',
      'rusty_key',
      'zarya',
    ]);
  });

  it('keeps every zone inside the frame and uses real labels/targets', () => {
    for (const [locationId, spots] of Object.entries(LOCATION_HOTSPOTS)) {
      expect(spots.length, locationId).toBeGreaterThan(0);
      for (const spot of spots) {
        expect(spot.x, locationId).toBeGreaterThanOrEqual(0);
        expect(spot.y, locationId).toBeGreaterThanOrEqual(0);
        expect(spot.x + spot.w, locationId).toBeLessThanOrEqual(1);
        expect(spot.y + spot.h, locationId).toBeLessThanOrEqual(1);
        expect(ru[spot.labelKey], `${locationId}: ${spot.labelKey}`).toBeTruthy();
        expect(en[spot.labelKey], `${locationId}: ${spot.labelKey}`).toBeTruthy();
        if (spot.kind === 'shop') {
          expect(shops.some((shop) => shop.id === spot.target), spot.target).toBe(true);
        }
        if (spot.kind === 'npc') {
          expect(npcs.some((npc) => npc.id === spot.target), spot.target).toBe(true);
        }
      }
    }
  });
});


describe('v1.07 non-city dungeon hotspot manifest', () => {
  it('covers every non-city location that owns a dungeon', () => {
    const dungeonLocations = new Set(
      dungeons
        .filter((dungeon) => dungeon.locationId !== null)
        .map((dungeon) => dungeon.locationId),
    );
    for (const locationId of dungeonLocations) {
      expect(hotspotsForLocation(locationId).length, locationId).toBeGreaterThan(0);
      expect(NON_CITY_HOTSPOTS[locationId], locationId).toBeDefined();
    }
  });

  it('points every non-city hotspot at the real dungeon in that location', () => {
    for (const [locationId, spots] of Object.entries(NON_CITY_HOTSPOTS)) {
      for (const spot of spots) {
        expect(spot.kind).toBe('dungeon');
        expect(spot.x).toBeGreaterThanOrEqual(0);
        expect(spot.y).toBeGreaterThanOrEqual(0);
        expect(spot.x + spot.w).toBeLessThanOrEqual(1);
        expect(spot.y + spot.h).toBeLessThanOrEqual(1);
        const dungeon = dungeons.find((entry) => entry.id === spot.target);
        expect(dungeon, `${locationId}: ${spot.target}`).toBeDefined();
        expect(dungeon.locationId, `${locationId}: ${spot.target}`).toBe(locationId);
        expect(ru[spot.labelKey], spot.labelKey).toBeTruthy();
        expect(en[spot.labelKey], spot.labelKey).toBeTruthy();
      }
    }
  });

  it('leaves non-dungeon scenes without building hotspots', () => {
    expect(hotspotsForLocation('ash_road')).toEqual([]);
    expect(hotspotsForLocation('old_crossing')).toEqual([]);
    expect(hotspotsForLocation('pine_guard')).toEqual([]);
  });
});
