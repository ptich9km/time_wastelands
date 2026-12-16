// v0.93: illustrated world-map art. Terrain stamps and location icons live as
// transparent PNGs extracted from Qwen atlases (`scripts/cut-map-art.py`); the
// placement is deterministic so the same map always looks the same and tests
// can reason about it.

/** @typedef {object} TerrainStamp
 * @property {string} name
 * @property {string} url
 * @property {number} size - base footprint in world units
 */

/** @typedef {object} TerrainDecor
 * @property {string} name
 * @property {string} url
 * @property {number} x
 * @property {number} y
 * @property {number} size
 * @property {number} flip
 */

/** @typedef {{ minX: number, minY: number, maxX: number, maxY: number }} MapBounds */
/** @typedef {{ id: string, type?: string, coords: { x: number, y: number }, connections?: Array<{ to: string }> }} TerrainLocation */

/** Base footprint in world units for each terrain stamp. */
/** @type {Record<string, number>} */
export const TERRAIN_STAMP_SIZE = {
  mountains: 23,
  pine_forest: 17,
  dead_trees: 15,
  hills: 16,
  rocks: 13,
  crater: 14,
  dunes: 17,
  desert_scrub: 11,
  ash_mound: 14,
  mesa: 18,
  rubble: 11,
  grass_flowers: 10,
  oak_tree: 15,
  bushes: 11,
  reed_pool: 13,
  burnt_stumps: 11,
};

/** @type {string[]} */
export const TERRAIN_STAMP_NAMES = Object.keys(TERRAIN_STAMP_SIZE);

/** @type {Record<string, string>} */
export const TERRAIN_STAMPS = Object.fromEntries(
  TERRAIN_STAMP_NAMES.map((name) => [name, `/assets/map/terrain/${name}.png`]),
);

/** Terrain stamp pools per biome. Repeating a name raises its chance. */
/** @type {Record<string, string[]>} */
export const BIOME_STAMPS = {
  grass: [
    'pine_forest',
    'pine_forest',
    'oak_tree',
    'oak_tree',
    'bushes',
    'bushes',
    'grass_flowers',
    'grass_flowers',
    'hills',
    'reed_pool',
  ],
  dirt: [
    'oak_tree',
    'bushes',
    'bushes',
    'grass_flowers',
    'hills',
    'hills',
    'rocks',
    'rubble',
    'mesa',
  ],
  desert: [
    'dunes',
    'dunes',
    'desert_scrub',
    'desert_scrub',
    'mesa',
    'mesa',
    'rocks',
    'rubble',
  ],
  ash: [
    'dead_trees',
    'dead_trees',
    'burnt_stumps',
    'burnt_stumps',
    'ash_mound',
    'crater',
    'rubble',
    'rocks',
  ],
};

// Soft biome patches in world coordinates (ellipses [cx, cy, rx, ry]).
// The map paints these as blurred masks over the dirt base so the ground
// blends organically instead of showing hard 12x12 cell borders; terrain
// stamp placement reads the same blobs.
/** @type {Record<string, Array<[number, number, number, number]>>} */
export const BIOME_BLOBS = {
  grass: [
    [-120, -120, 95, 80],
    [-65, -150, 75, 60],
    [-150, -45, 70, 80],
    [-35, -70, 60, 50],
  ],
  ash: [
    [150, -110, 75, 85],
    [90, -135, 70, 65],
    [125, -40, 55, 45],
    [45, -160, 45, 35],
  ],
  desert: [
    [160, 120, 70, 75],
    [155, 25, 55, 55],
    [60, 165, 85, 60],
    [-150, 150, 80, 60],
    [-90, 170, 60, 35],
  ],
};

/**
 * @param {number} x
 * @param {number} y
 * @returns {string}
 */
export function biomeAtPoint(x, y) {
  for (const biome of ['grass', 'ash', 'desert']) {
    for (const [cx, cy, rx, ry] of BIOME_BLOBS[biome]) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) return biome;
    }
  }
  return 'dirt';
}

/** @type {string[]} */
export const LOCATION_ICON_KEYS = [
  'city_neutral',
  'city_soviet',
  'city_usa',
  'city_europe',
  'city_china',
  'caravan_stop',
  'mine_headframe',
  'mine_pit',
  'mine_cave',
  'ruins_factory',
  'ruins_house',
  'camp_tents',
  'waste_barrels',
  'shack',
  'ruins_arch',
  'road_post',
];

/** @type {Record<string, string>} */
export const LOCATION_ICONS = Object.fromEntries(
  LOCATION_ICON_KEYS.map((key) => [key, `/assets/map/locations/${key}.png`]),
);

/** Icons that are fixed per location id rather than picked by type/seed. */
/** @type {Record<string, string>} */
export const LOCATION_ICON_OVERRIDES = {
  zarya: 'city_neutral',
  soviet_base: 'city_soviet',
  pepel: 'city_usa',
  rusty_key: 'city_europe',
  caravan_stop: 'caravan_stop',
  pine_guard: 'camp_tents',
  hunter_camp: 'camp_tents',
  pine_forest: 'camp_tents',
  sunken_city: 'ruins_arch',
};

/** @type {Record<string, string[]>} */
const TYPE_ICONS = {
  city: ['city_neutral'],
  camp: ['camp_tents'],
  mine: ['mine_headframe', 'mine_pit', 'mine_cave'],
  ruins: ['ruins_factory', 'ruins_house', 'ruins_arch'],
  waste: ['waste_barrels', 'shack', 'ruins_arch', 'camp_tents'],
  road: ['road_post'],
};

/** @type {Record<string, string>} */
const FACTION_CITY_ICONS = {
  soviet: 'city_soviet',
  usa: 'city_usa',
  europe: 'city_europe',
  china: 'city_china',
};

/**
 * Deterministic string hash (FNV-1a 32-bit) used for variant picks and the
 * terrain scatter seed. Kept local so the module stays dependency-free.
 * @param {string} text
 * @returns {number}
 */
export function hashText(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * @param {number} seed
 * @returns {() => number}
 */
function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pick the icon key for a map location. Cities use their faction art; mines,
 * ruins and wasteland spots rotate through their variants by id hash.
 * @param {object} loc
 * @param {string} [loc.id]
 * @param {string} [loc.type]
 * @param {string | null} [loc.activeControllerId]
 * @param {string | null} [loc.controllingFaction]
 * @returns {string}
 */
export function locationArtKey(loc) {
  const id = loc.id ?? '';
  const fixed = LOCATION_ICON_OVERRIDES[id];
  if (fixed) return fixed;
  const type = loc.type ?? 'waste';
  if (type === 'city') {
    const controller = loc.activeControllerId ?? loc.controllingFaction ?? null;
    return (controller && FACTION_CITY_ICONS[controller]) || 'city_neutral';
  }
  const pool = TYPE_ICONS[type] ?? TYPE_ICONS.waste;
  const index = hashText(id) % pool.length;
  return pool[index];
}

/**
 * @param {object} loc
 * @returns {string}
 */
export function locationIconUrl(loc) {
  return LOCATION_ICONS[locationArtKey(loc)] ?? LOCATION_ICONS.road_post;
}

/**
 * Squared distance from a point to a segment.
 * @param {number} px
 * @param {number} py
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {number}
 */
function pointSegmentDistanceSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return (px - ax) ** 2 + (py - ay) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return (px - cx) ** 2 + (py - cy) ** 2;
}

/**
 * Deterministic scatter of terrain stamps over the map. Stamps are composed
 * into natural features (forests of several trees, mountain ranges, hill
 * groups, dunes, ash groves, ponds) on a jittered 8x8 grid; every individual
 * stamp still clears locations and road corridors so icons stay readable.
 * @param {TerrainLocation[]} locations
 * @param {MapBounds} bounds
 * @param {(x: number, y: number) => string} [biomeAt]
 * @returns {TerrainDecor[]}
 */
export function buildTerrainDecor(locations, bounds, biomeAt = biomeAtPoint) {
  const byId = new Map(locations.map((loc) => [loc.id, loc]));
  /** @type {Array<[number, number, number, number]>} */
  const segments = [];
  const seen = new Set();
  for (const loc of locations) {
    for (const conn of loc.connections ?? []) {
      const target = byId.get(conn.to);
      if (!target) continue;
      const key = [loc.id, target.id].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      segments.push([loc.coords.x, loc.coords.y, target.coords.x, target.coords.y]);
    }
  }

  const spanX = bounds.maxX - bounds.minX;
  const spanY = bounds.maxY - bounds.minY;
  const grid = 9;
  const cellW = spanX / grid;
  const cellH = spanY / grid;
  const rng = mulberry32(0x7a4c1f3d);
  const locationClearanceSq = 13 * 13;
  const roadClearanceSq = 2.4 * 2.4;
  const margin = 4;
  /** @type {TerrainDecor[]} */
  const decor = [];

  /** @param {number} x @param {number} y */
  const canPlace = (x, y) => {
    if (
      x < bounds.minX + margin ||
      x > bounds.maxX - margin ||
      y < bounds.minY + margin ||
      y > bounds.maxY - margin
    ) {
      return false;
    }
    for (const loc of locations) {
      const dx = loc.coords.x - x;
      const dy = loc.coords.y - y;
      if (dx * dx + dy * dy < locationClearanceSq) return false;
    }
    for (const seg of segments) {
      if (pointSegmentDistanceSq(x, y, seg[0], seg[1], seg[2], seg[3]) < roadClearanceSq) {
        return false;
      }
    }
    return true;
  };

  /** @param {number} min @param {number} max @returns {number} */
  const rand = (min, max) => min + rng() * (max - min);
  /** @param {number} p @returns {boolean} */
  const chance = (p) => rng() < p;
  /** @param {string[]} list @returns {string} */
  const pickOne = (list) => list[Math.floor(rng() * list.length)];

  /**
   * Place a stamp if its spot is free. Returns false when blocked.
   * @param {string} name
   * @param {number} x
   * @param {number} y
   * @param {number} scale
   * @param {number} [flip]
   */
  const stamp = (name, x, y, scale = 1, flip) => {
    if (!canPlace(x, y)) return false;
    const base = TERRAIN_STAMP_SIZE[name] ?? 13;
    decor.push({
      name,
      url: TERRAIN_STAMPS[name],
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      size: Math.round(base * scale * 10) / 10,
      flip: flip ?? (rng() < 0.5 ? -1 : 1),
    });
    return true;
  };

  /**
   * @param {number} cx
   * @param {number} cy
   * @param {string} name
   * @param {number} angle
   * @param {number} distance
   * @param {number} scale
   */
  const around = (cx, cy, name, angle, distance, scale) =>
    stamp(name, cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, scale);

  /** Scatter satellites around a feature centre on a jittered ring. */
  /**
   * @param {number} cx
   * @param {number} cy
   * @param {string[]} pool
   * @param {number} count
   * @param {number} minR
   * @param {number} maxR
   * @param {[number, number]} scaleRange
   */
  const scatter = (cx, cy, pool, count, minR, maxR, scaleRange) => {
    const start = rng() * Math.PI * 2;
    for (let i = 0; i < count; i += 1) {
      const angle = start + (i * Math.PI * 2) / count + rand(-0.45, 0.45);
      const distance = rand(minR, maxR);
      around(cx, cy, pickOne(pool), angle, distance, rand(scaleRange[0], scaleRange[1]));
    }
  };

  /** A grove: one central tree stamp with satellite trees and undergrowth. */
  /**
   * @param {number} cx
   * @param {number} cy
   * @param {string} primary
   * @param {string[]} mix
   * @param {number[]} countRange
   * @param {string[]} under
   */
  const grove = (cx, cy, primary, mix, countRange, under) => {
    stamp(primary, cx, cy, rand(0.95, 1.12));
    const count = Math.floor(rand(countRange[0], countRange[1] + 1));
    const pool = [...mix, primary, primary];
    scatter(cx, cy, pool, count, 6.5, 13.5, [0.68, 0.98]);
    if (under.length > 0 && count > 0) {
      scatter(cx, cy, under, Math.floor(rand(1, 3.2)), 8, 15.5, [0.74, 1]);
    }
  };

  /** Mountain range: peaks in a bent line with rock/foothill satellites. */
  /** @param {number} cx @param {number} cy */
  const mountainRange = (cx, cy) => {
    const peaks = Math.floor(rand(3, 6));
    const heading = rng() * Math.PI * 2;
    const step = rand(7.5, 10.5);
    const bend = rand(-0.32, 0.32);
    let first = true;
    for (let i = 0; i < peaks; i += 1) {
      const t = i - (peaks - 1) / 2;
      const along = t * step;
      const across = bend * t * t * step * 0.55 + Math.sin(t * 1.3) * rand(0, 2.2);
      const px = cx + Math.cos(heading) * along - Math.sin(heading) * across;
      const py = cy + Math.sin(heading) * along + Math.cos(heading) * across;
      if (stamp('mountains', px, py, first ? rand(1.05, 1.2) : rand(0.78, 1.05))) first = false;
    }
    const baseAngle = rng() * Math.PI * 2;
    for (let i = 0; i < peaks - 1; i += 1) {
      around(
        cx,
        cy,
        pickOne(['hills', 'rocks', 'bushes', 'pine_forest']),
        baseAngle + (i * Math.PI) / Math.max(2, peaks - 1) + rand(-0.4, 0.4),
        rand(10, 19),
        rand(0.62, 0.86),
      );
    }
  };

  /** Hills with trees or shrubs around the slopes. */
  /**
   * @param {number} cx
   * @param {number} cy
   * @param {string[]} surround
   * @param {number[]} countRange
   */
  const hills = (cx, cy, surround, countRange) => {
    stamp('hills', cx, cy, rand(0.95, 1.15));
    const extra = chance(0.55) ? 1 : 0;
    if (extra > 0) {
      around(cx, cy, 'hills', rng() * Math.PI * 2, rand(9, 13), rand(0.7, 0.92));
    }
    const count = Math.floor(rand(countRange[0], countRange[1] + 1));
    scatter(cx, cy, surround, count, 9, 16, [0.68, 0.98]);
  };

  /** Rock outcrop with vegetation or rubble around it. */
  /**
   * @param {number} cx
   * @param {number} cy
   * @param {string} main
   * @param {string[]} surround
   * @param {number[]} countRange
   */
  const outcrop = (cx, cy, main, surround, countRange) => {
    stamp(main, cx, cy, rand(0.95, 1.15));
    const count = Math.floor(rand(countRange[0], countRange[1] + 1));
    scatter(cx, cy, ['rocks', ...surround], count, 8.5, 15, [0.68, 0.98]);
    if (chance(0.65)) {
      around(cx, cy, 'rubble', rng() * Math.PI * 2, rand(9, 14), rand(0.7, 0.92));
    }
  };

  /** Small muddy pond ringed by reeds and bushes. */
  /** @param {number} cx @param {number} cy @param {string[]} verge */
  const pond = (cx, cy, verge) => {
    stamp('reed_pool', cx, cy, rand(0.95, 1.12));
    scatter(cx, cy, [...verge, 'bushes', 'grass_flowers'], Math.floor(rand(3, 6)), 8.5, 14.5, [0.72, 1]);
  };

  /** Dune sea: several overlapping dune ridges with sparse scrub. */
  /** @param {number} cx @param {number} cy */
  const duneField = (cx, cy) => {
    const heading = rng() * Math.PI * 2;
    const count = Math.floor(rand(3, 5));
    for (let i = 0; i < count; i += 1) {
      const t = i - (count - 1) / 2;
      stamp(
        'dunes',
        cx + Math.cos(heading) * t * rand(8, 11) - Math.sin(heading) * rand(-3, 3),
        cy + Math.sin(heading) * t * rand(8, 11) + Math.cos(heading) * rand(-3, 3),
        rand(0.78, 1.1),
      );
    }
    scatter(cx, cy, ['desert_scrub', 'desert_scrub', 'rocks', 'grass_flowers'], Math.floor(rand(1, 4)), 10, 16, [0.7, 0.95]);
  };

  /** Ash grove: dead trees, stumps and an ash mound or crater. */
  /** @param {number} cx @param {number} cy */
  const ashGrove = (cx, cy) => {
    const mood = rng();
    if (mood < 0.3) {
      stamp('crater', cx, cy, rand(0.95, 1.15));
      scatter(cx, cy, ['dead_trees', 'burnt_stumps', 'rubble', 'rocks'], Math.floor(rand(3, 6)), 10, 17, [0.68, 0.96]);
      return;
    }
    stamp(chance(0.35) ? 'ash_mound' : 'dead_trees', cx, cy, rand(0.95, 1.15));
    scatter(
      cx,
      cy,
      ['dead_trees', 'dead_trees', 'burnt_stumps', 'burnt_stumps', 'ash_mound', 'rocks'],
      Math.floor(rand(3, 7)),
      7,
      15,
      [0.68, 0.98],
    );
    scatter(cx, cy, ['rubble', 'ash_mound'], Math.floor(rand(0, 3)), 10, 16, [0.7, 0.92]);
  };

  /** @type {Record<string, Array<() => void>>} */
  const BIOME_FEATURES = {
    grass: [
      () => grove(currentX, currentY, 'pine_forest', ['pine_forest', 'oak_tree', 'bushes'], [4, 6], ['bushes', 'grass_flowers']),
      () => mountainRange(currentX, currentY),
      () => mountainRange(currentX, currentY),
      () => grove(currentX, currentY, 'oak_tree', ['oak_tree', 'bushes', 'oak_tree'], [3, 5], ['bushes', 'grass_flowers']),
      () => grove(currentX, currentY, 'pine_forest', ['oak_tree', 'pine_forest', 'bushes'], [3, 5], ['bushes']),
      () => hills(currentX, currentY, ['oak_tree', 'pine_forest', 'bushes', 'oak_tree'], [2, 4]),
      () => pond(currentX, currentY, ['oak_tree']),
      () => outcrop(currentX, currentY, 'rocks', ['oak_tree', 'bushes', 'pine_forest'], [1, 3]),
      () => grove(currentX, currentY, 'pine_forest', ['oak_tree', 'pine_forest', 'bushes'], [4, 6], ['bushes', 'grass_flowers']),
      () => grove(currentX, currentY, 'oak_tree', ['bushes', 'oak_tree', 'pine_forest'], [3, 5], ['bushes']),
    ],
    dirt: [
      () => mountainRange(currentX, currentY),
      () => mountainRange(currentX, currentY),
      () => grove(currentX, currentY, 'oak_tree', ['bushes', 'oak_tree', 'bushes'], [2, 4], ['bushes', 'grass_flowers']),
      () => grove(currentX, currentY, 'bushes', ['bushes', 'oak_tree', 'grass_flowers'], [3, 5], ['grass_flowers']),
      () => grove(currentX, currentY, 'oak_tree', ['pine_forest', 'oak_tree', 'bushes'], [3, 5], ['bushes']),
      () => hills(currentX, currentY, ['oak_tree', 'bushes', 'bushes', 'pine_forest'], [3, 5]),
      () => hills(currentX, currentY, ['bushes', 'rocks', 'desert_scrub'], [2, 4]),
      () => outcrop(currentX, currentY, 'rocks', ['bushes', 'oak_tree', 'dead_trees'], [2, 4]),
    ],
    desert: [
      () => duneField(currentX, currentY),
      () => duneField(currentX, currentY),
      () => grove(currentX, currentY, 'desert_scrub', ['desert_scrub', 'rocks', 'desert_scrub'], [2, 4], ['desert_scrub']),
      () => outcrop(currentX, currentY, 'mesa', ['desert_scrub', 'rocks', 'dunes'], [2, 4]),
      () => outcrop(currentX, currentY, 'rocks', ['desert_scrub', 'rubble', 'desert_scrub'], [2, 4]),
      () => pond(currentX, currentY, ['desert_scrub']),
    ],
    ash: [
      () => ashGrove(currentX, currentY),
      () => ashGrove(currentX, currentY),
      () => ashGrove(currentX, currentY),
      () => grove(currentX, currentY, 'dead_trees', ['dead_trees', 'burnt_stumps', 'ash_mound'], [3, 5], ['rubble']),
      () => outcrop(currentX, currentY, 'rocks', ['dead_trees', 'burnt_stumps', 'rubble'], [2, 4]),
    ],
  };

  // `currentX`/`currentY` feed the feature closures without threading
  // coordinates through every helper.
  let currentX = 0;
  let currentY = 0;

  // Shuffled bags keep every biome varied: mountains, forests, hills, ponds
  // and outcrops all appear instead of trusting independent random picks.
  /** @type {Record<string, Array<() => void>>} */
  const bags = {};
  /** @param {string} biome */
  const nextFeature = (biome) => {
    let bag = bags[biome];
    if (!bag || bag.length === 0) {
      bag = [...(BIOME_FEATURES[biome] ?? BIOME_FEATURES.dirt)];
      for (let i = bag.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      bags[biome] = bag;
    }
    return bag.pop();
  };

  for (let row = 0; row < grid; row += 1) {
    for (let col = 0; col < grid; col += 1) {
      // Try a few jittered centres per cell so a feature blocked by a road or
      // location does not leave an empty hole in the field.
      let placedCenter = false;
      for (let attempt = 0; attempt < 3 && !placedCenter; attempt += 1) {
        const x = bounds.minX + (col + 0.1 + rng() * 0.8) * cellW;
        const y = bounds.minY + (row + 0.1 + rng() * 0.8) * cellH;
        if (!canPlace(x, y)) continue;
        placedCenter = true;
        currentX = x;
        currentY = y;
        const biome = biomeAt(x, y);
        const builder = nextFeature(biome);
        if (builder) builder();
      }
      // Filler: a small bush/flower/rock accent in most cells.
      if (chance(0.6)) {
        const fx = bounds.minX + (col + 0.05 + rng() * 0.9) * cellW;
        const fy = bounds.minY + (row + 0.05 + rng() * 0.9) * cellH;
        const biome = biomeAt(fx, fy);
        const fillerPool =
          biome === 'desert'
            ? ['desert_scrub', 'rocks', 'rubble', 'grass_flowers']
            : biome === 'ash'
              ? ['rubble', 'burnt_stumps', 'rubble']
              : ['bushes', 'grass_flowers', 'bushes', 'rocks'];
        const name = pickOne(fillerPool);
        const base = TERRAIN_STAMP_SIZE[name] ?? 13;
        // Fillers are small and may sit closer to roads than main features.
        if (canPlace(fx, fy)) {
          decor.push({
            name,
            url: TERRAIN_STAMPS[name],
            x: Math.round(fx * 100) / 100,
            y: Math.round(fy * 100) / 100,
            size: Math.round(base * rand(0.6, 0.82) * 10) / 10,
            flip: rng() < 0.5 ? -1 : 1,
          });
        }
      }
    }
  }
  decor.sort((a, b) => a.y - b.y);
  return decor;
}
