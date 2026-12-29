// v0.5-fix: clickable zones over the generated city views. Coordinates are
// fractions of the 2048x816 frame. Only landmarks explicitly reserved in the
// generation prompt are listed; all other services stay in the action panel.

/**
 * @typedef {object} LocationHotspot
 * @property {string} kind
 * @property {string | null} target
 * @property {number} x
 * @property {number} y
 * @property {number} w
 * @property {number} h
 * @property {string} labelKey
 */

/** @type {Record<string, LocationHotspot[]>} */
export const LOCATION_HOTSPOTS = {
  zarya: [
    { kind: 'npc', target: 'koval', x: 0.02, y: 0.26, w: 0.18, h: 0.42, labelKey: 'npc.koval.name' },
    { kind: 'npc', target: 'vera', x: 0.29, y: 0.20, w: 0.20, h: 0.38, labelKey: 'npc.vera.name' },
    { kind: 'shop', target: 'zarya_shop', x: 0.53, y: 0.27, w: 0.22, h: 0.36, labelKey: 'ui.location.button.shop' },
    { kind: 'craft', target: null, x: 0.78, y: 0.28, w: 0.20, h: 0.40, labelKey: 'ui.craft.button.workshop' },
    { kind: 'rest', target: null, x: 0.00, y: 0.68, w: 0.18, h: 0.24, labelKey: 'ui.location.button.rest' },
  ],
  pepel: [
    { kind: 'npc', target: 'molchun', x: 0.02, y: 0.34, w: 0.20, h: 0.40, labelKey: 'npc.molchun.name' },
    { kind: 'shop', target: 'pepel_shop', x: 0.61, y: 0.34, w: 0.20, h: 0.34, labelKey: 'ui.location.button.shop' },
    { kind: 'craft', target: null, x: 0.82, y: 0.44, w: 0.17, h: 0.34, labelKey: 'ui.craft.button.open' },
    { kind: 'rest', target: null, x: 0.22, y: 0.34, w: 0.17, h: 0.24, labelKey: 'ui.location.button.rest' },
  ],
  rusty_key: [
    { kind: 'rest', target: null, x: 0.01, y: 0.28, w: 0.14, h: 0.30, labelKey: 'ui.location.button.rest' },
    { kind: 'shop', target: 'rusty_key_shop', x: 0.49, y: 0.20, w: 0.26, h: 0.35, labelKey: 'ui.location.button.shop' },
    { kind: 'craft', target: null, x: 0.77, y: 0.25, w: 0.19, h: 0.40, labelKey: 'ui.craft.button.open' },
  ],
  caravan_stop: [
    // v1.96.1: Dragon Port techno-city backdrop. The trade awnings sit
    // left-of-center, the glowing barracks doorway is on the right wall.
    { kind: 'shop', target: 'caravan_shop', x: 0.06, y: 0.50, w: 0.36, h: 0.42, labelKey: 'ui.location.button.shop' },
    { kind: 'rest', target: null, x: 0.70, y: 0.58, w: 0.14, h: 0.34, labelKey: 'ui.location.button.rest' },
  ],
};

// v1.07: non-city dungeon portals reserved in the location background prompts
// (art_extraction/06-battle-art-prompts.md, section 12C). Each portal opens the
// dungeon that lives in that location; the rest of the scene keeps its travel
// arrows and POI props.
/** @type {Record<string, LocationHotspot[]>} */
export const NON_CITY_HOTSPOTS = {
  mine_entrance: [
    { kind: 'dungeon', target: 'deep_mine_dungeon', x: 0.40, y: 0.28, w: 0.22, h: 0.40, labelKey: 'dungeon.deep_mine.name' },
  ],
  rotten_hollow: [
    { kind: 'dungeon', target: 'institute_9_dungeon', x: 0.38, y: 0.30, w: 0.24, h: 0.40, labelKey: 'dungeon.institute_9.name' },
  ],
  quiet_domes: [
    { kind: 'dungeon', target: 'quiet_domes_ruins', x: 0.40, y: 0.32, w: 0.22, h: 0.38, labelKey: 'dungeon.quiet_domes.name' },
  ],
  pine_forest: [
    { kind: 'dungeon', target: 'pine_forest_cave', x: 0.40, y: 0.34, w: 0.20, h: 0.36, labelKey: 'dungeon.pine_cave.name' },
  ],
  institute_9: [
    { kind: 'dungeon', target: 'institute_9_lab', x: 0.40, y: 0.30, w: 0.22, h: 0.40, labelKey: 'dungeon.institute_lab.name' },
  ],
  waste_edge: [
    { kind: 'dungeon', target: 'waste_edge_pit', x: 0.38, y: 0.36, w: 0.24, h: 0.42, labelKey: 'dungeon.waste_pit.name' },
  ],
  coal_pit: [
    { kind: 'dungeon', target: 'coal_pit_mine', x: 0.40, y: 0.30, w: 0.24, h: 0.42, labelKey: 'dungeon.coal_mine.name' },
  ],
  dead_facility: [
    { kind: 'dungeon', target: 'dead_facility_bunker', x: 0.40, y: 0.28, w: 0.22, h: 0.42, labelKey: 'dungeon.dead_facility_bunker.name' },
  ],
  sunken_city: [
    { kind: 'dungeon', target: 'sunken_vault', x: 0.40, y: 0.28, w: 0.22, h: 0.42, labelKey: 'dungeon.sunken_vault.name' },
  ],
  hell_gate: [
    { kind: 'dungeon', target: 'hell_gate_forge', x: 0.40, y: 0.28, w: 0.22, h: 0.42, labelKey: 'dungeon.hell_gate_forge.name' },
  ],
};

/**
 * @param {string} locationId
 * @returns {LocationHotspot[]}
 */
export function hotspotsForLocation(locationId) {
  return LOCATION_HOTSPOTS[locationId] ?? NON_CITY_HOTSPOTS[locationId] ?? [];
}
