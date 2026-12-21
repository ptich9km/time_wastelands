// Stage 5c: client-side hex math + LOS — a JS port of server/game/battle/hex.ts
// and los.ts (the client is framework-free JS and cannot import the TS modules).
// Keep in sync with the server implementation.

/**
 * @typedef {{ q: number, r: number }} Hex
 * @typedef {{ x: number, y: number, z: number }} Cube
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ hex: Hex, type?: string, blocksLos?: boolean, blocksMove?: boolean, blocksMelee?: boolean, blocksProjectile?: boolean }} Obstacle
 */

/**
 * @param {Hex} hex
 * @returns {string}
 */
export function hexKey(hex) {
  return `${hex.q},${hex.r}`;
}

/**
 * @param {Hex} a
 * @param {Hex} b
 * @returns {boolean}
 */
export function hexEquals(a, b) {
  return a.q === b.q && a.r === b.r;
}

/**
 * @param {Hex} hex
 * @returns {Cube}
 */
export function hexToCube(hex) {
  return { x: hex.q, y: -hex.q - hex.r, z: hex.r };
}

/**
 * @param {Cube} cube
 * @returns {Hex}
 */
export function cubeToHex(cube) {
  return { q: cube.x, r: cube.z };
}

/**
 * @param {Hex} a
 * @param {Hex} b
 * @returns {number}
 */
export function hexDistance(a, b) {
  const ac = hexToCube(a);
  const bc = hexToCube(b);
  return (Math.abs(ac.x - bc.x) + Math.abs(ac.y - bc.y) + Math.abs(ac.z - bc.z)) / 2;
}

/**
 * @param {Cube} cube
 * @returns {Cube}
 */
export function cubeRound(cube) {
  let rx = Math.round(cube.x);
  let ry = Math.round(cube.y);
  let rz = Math.round(cube.z);
  const dx = Math.abs(rx - cube.x);
  const dy = Math.abs(ry - cube.y);
  const dz = Math.abs(rz - cube.z);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  return { x: rx, y: ry, z: rz };
}

/**
 * @param {Hex} hex
 * @param {number} size
 * @returns {Point}
 */
export function hexToPixel(hex, size) {
  const SQRT3 = Math.sqrt(3);
  return {
    x: size * (SQRT3 * hex.q + (SQRT3 / 2) * hex.r),
    y: size * 1.5 * hex.r,
  };
}

/**
 * @param {Point} center
 * @param {number} size
 * @returns {Point[]}
 */
export function hexCorners(center, size) {
  /** @type {Point[]} */
  const corners = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    corners.push({
      x: center.x + size * Math.cos(angle),
      y: center.y + size * Math.sin(angle),
    });
  }
  return corners;
}

/**
 * @param {Hex} hex
 * @param {number} mapWidth
 * @param {number} mapHeight
 * @returns {boolean}
 */
export function inBounds(hex, mapWidth, mapHeight) {
  return hex.q >= 0 && hex.q < mapWidth && hex.r >= 0 && hex.r < mapHeight;
}

/** @type {Hex[]} */
const DIRECTIONS = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

/**
 * @param {Hex} hex
 * @returns {Hex[]}
 */
export function hexNeighbors(hex) {
  return DIRECTIONS.map((d) => ({ q: hex.q + d.q, r: hex.r + d.r }));
}

// v0.2-A2: client mirror of the server's getArmorAngle. The multipliers match
// data/config/battle.json armor.angleMult and drive the shot preview only.
/** @type {Record<'front' | 'side' | 'back', number>} */
export const ARMOR_ANGLE_MULT = { front: 1.0, side: 0.8, back: 0.6 };

/**
 * @param {{ attackerHex: Hex, targetHex: Hex, targetFacing: number }} params
 * @returns {'front' | 'side' | 'back'}
 */
export function getArmorAngle({ attackerHex, targetHex, targetFacing }) {
  if (hexEquals(attackerHex, targetHex)) return 'front';

  let attackDir = 0;
  const exact = hexNeighbors(targetHex).findIndex((n) => hexEquals(n, attackerHex));
  if (exact >= 0) {
    attackDir = exact;
  } else {
    const t = hexToPixel(targetHex, 1);
    const a = hexToPixel(attackerHex, 1);
    const deg = (Math.atan2(a.y - t.y, a.x - t.x) * 180) / Math.PI;
    attackDir = ((Math.round(-deg / 60) % 6) + 6) % 6;
  }

  const diff = ((attackDir - targetFacing) % 6 + 6) % 6;
  if (diff === 3) return 'back';
  if (diff === 2 || diff === 4) return 'side';
  return 'front';
}

// Stage 5d: the server's move action is single-step, while the highlight
// contains every hex reachable within the AP budget. This BFS inside the
// allowed set turns one click into a sequence of adjacent moves.
/**
 * @param {Hex} from
 * @param {Hex} to
 * @param {Set<string>} allowedKeys
 * @returns {Hex[] | null}
 */
export function buildPath(from, to, allowedKeys) {
  const targetKey = hexKey(to);
  if (!allowedKeys.has(targetKey)) return null;
  const startKey = hexKey(from);
  /** @type {Map<string, string | null>} */
  const prev = new Map([[startKey, null]]);
  /** @type {Hex[]} */
  const queue = [from];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    const currentKey = hexKey(current);
    if (currentKey === targetKey) {
      /** @type {Hex[]} */
      const path = [];
      let key = targetKey;
      while (key !== startKey) {
        const node = prev.get(key);
        if (!node) return null;
        const [q, r] = key.split(',').map(Number);
        path.unshift({ q, r });
        key = node;
      }
      return path;
    }
    for (const nb of hexNeighbors(current)) {
      const key = hexKey(nb);
      if (prev.has(key)) continue;
      if (!allowedKeys.has(key)) continue;
      prev.set(key, currentKey);
      queue.push(nb);
    }
  }
  return null;
}

/**
 * @param {Hex} from
 * @param {Hex} to
 * @returns {Hex[]}
 */
function lineHexes(from, to) {
  const n = hexDistance(from, to);
  if (n <= 1) return [];
  const EPS = 1e-6;
  const a = hexToCube(from);
  const b = hexToCube(to);
  /** @type {Hex[]} */
  const result = [];
  for (let i = 1; i < n; i++) {
    const t = (i + EPS) / n;
    result.push(
      cubeToHex(
        cubeRound({
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
        }),
      ),
    );
  }
  return result;
}

/**
 * @param {{ from: Hex, to: Hex, obstacles: Obstacle[], mapWidth: number, mapHeight: number }} params
 * @returns {boolean}
 */
export function hasLineOfSight({ from, to, obstacles, mapWidth, mapHeight }) {
  if (hexEquals(from, to)) return true;
  if (!inBounds(from, mapWidth, mapHeight) || !inBounds(to, mapWidth, mapHeight)) {
    return false;
  }
  const blocking = new Set(obstacles.filter((o) => o.blocksLos).map((o) => hexKey(o.hex)));
  for (const hex of lineHexes(from, to)) {
    if (!inBounds(hex, mapWidth, mapHeight)) return false;
    if (blocking.has(hexKey(hex))) return false;
  }
  return true;
}

const PROJECTILE_BLOCKING_TYPES = new Set([
  'wall',
  'small_building',
  'barricade',
  'holo_barrier',
]);

/**
 * @param {Obstacle} obstacle
 * @returns {boolean}
 */
export function obstacleBlocksProjectile(obstacle) {
  if (typeof obstacle.blocksProjectile === 'boolean') {
    return obstacle.blocksProjectile;
  }
  return PROJECTILE_BLOCKING_TYPES.has(obstacle.type ?? '');
}

/**
 * v1.70: path for rockets and thrown items. Low obstacles can be flown over;
 * walls, buildings, barricades and holographic barriers stop the projectile.
 * @param {{ from: Hex, to: Hex, obstacles: Obstacle[], mapWidth: number, mapHeight: number }} params
 * @returns {boolean}
 */
export function hasProjectilePath({ from, to, obstacles, mapWidth, mapHeight }) {
  if (hexEquals(from, to)) return true;
  if (!inBounds(from, mapWidth, mapHeight) || !inBounds(to, mapWidth, mapHeight)) {
    return false;
  }
  const blocking = new Set(
    obstacles.filter(obstacleBlocksProjectile).map((o) => hexKey(o.hex)),
  );
  for (const hex of lineHexes(from, to)) {
    if (!inBounds(hex, mapWidth, mapHeight)) return false;
    if (blocking.has(hexKey(hex))) return false;
  }
  return true;
}
