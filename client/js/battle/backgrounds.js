// Generated battle backgrounds that exist in the repo. Keeping this list
// explicit avoids 404 noise for locations whose art has not been generated yet;
// add a filename here when the image lands in client/assets/battle-bg/.
export const BATTLE_BACKGROUNDS = new Set([
  'ash_fields',
  'ash_road',
  'bone_yard',
  'caravan_stop',
  'coal_pit',
  'dead_forest',
  'deep_mine',
  'deep_mine_dungeon',
  'hunter_camp',
  'institute_9',
  'institute_9_dungeon',
  'institute_9_lab',
  'mine_entrance',
  'old_crossing',
  'old_hospital',
  'pepel',
  'pine_forest',
  'pine_forest_cave',
  'pine_guard',
  'quiet_domes',
  'quiet_domes_ruins',
  'rotten_hollow',
  'rusty_factory',
  'rusty_key',
  'south_road',
  'soviet_base',
  'waste_edge',
  'waste_edge_pit',
  'zarya',
]);

// v0.5-fix: a few locations have a dedicated interactive view. These files
// live in client/assets/location-bg and are never used as battle terrain.
export const LOCATION_BACKGROUNDS = new Set(['zarya', 'ash_road']);

export function locationBackgroundUrl(locationId) {
  if (LOCATION_BACKGROUNDS.has(locationId)) {
    return `/assets/location-bg/${locationId}.png`;
  }
  return battleBackgroundUrl(locationId);
}

export function battleBackgroundUrl(locationId, dungeonId) {
  // Dungeon ids already end in _dungeon/_ruins/_pit; do not add a second prefix.
  const key = dungeonId || locationId;
  return key && BATTLE_BACKGROUNDS.has(key) ? `/assets/battle-bg/${key}.png` : null;
}
