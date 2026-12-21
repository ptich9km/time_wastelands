// v0.3: the client hex module is a manual port of the server one. These tests
// pin parity for every pure function that exists on both sides, so a change in
// server/game/battle/hex.ts or los.ts cannot silently desync the battle map.

import { describe, it, expect } from 'vitest';
import * as client from '../client/js/battle/hex.js';
import * as serverHex from '../server/game/battle/hex';
import * as serverLos from '../server/game/battle/los';
import { getArmorAngle as serverArmorAngle } from '../server/game/battle/formulas';

const HEXES = [];
for (let q = -5; q <= 5; q++) {
  for (let r = -5; r <= 5; r++) HEXES.push({ q, r });
}

function obstacle(q, r, over = {}) {
  return {
    hex: { q, r },
    blocksMove: false,
    blocksLos: true,
    blocksMelee: false,
    ...over,
  };
}

describe('hex math parity', () => {
  it('cube conversion, distance, key and equality match', () => {
    for (const a of HEXES) {
      expect(client.hexToCube(a)).toEqual(serverHex.hexToCube(a));
      expect(client.cubeToHex(client.hexToCube(a))).toEqual(a);
      expect(client.hexKey(a)).toBe(serverHex.hexKey(a));
      for (const b of HEXES) {
        expect(client.hexDistance(a, b)).toBe(serverHex.hexDistance(a, b));
        expect(client.hexEquals(a, b)).toBe(serverHex.hexEquals(a, b));
      }
    }
  });

  it('neighbor order matches', () => {
    for (const a of HEXES) {
      expect(client.hexNeighbors(a)).toEqual(serverHex.hexNeighbors(a));
    }
  });

  it('pixel projection and corners match', () => {
    for (const a of HEXES) {
      expect(client.hexToPixel(a, 32)).toEqual(serverHex.hexToPixel(a, 32));
      expect(client.hexCorners(client.hexToPixel(a, 32), 32)).toEqual(
        serverHex.hexCorners(serverHex.hexToPixel(a, 32), 32),
      );
    }
  });

  it('cube rounding matches on fractional cubes', () => {
    for (let x = -3; x <= 3; x += 0.25) {
      for (let y = -3; y <= 3; y += 0.25) {
        const z = -x - y;
        const cube = { x, y, z };
        expect(client.cubeRound(cube)).toEqual(serverHex.cubeRound(cube));
      }
    }
  });

  it('inBounds matches for several map sizes', () => {
    for (const [w, h] of [[1, 1], [5, 4], [10, 8]]) {
      for (const a of HEXES) {
        expect(client.inBounds(a, w, h)).toBe(serverLos.inBounds(a, w, h));
      }
    }
  });
});

describe('line of sight parity', () => {
  const maps = [
    { width: 7, height: 7, obstacles: [] },
    {
      width: 7,
      height: 7,
      obstacles: Array.from({ length: 7 }, (_, r) => obstacle(3, r)),
    },
    {
      width: 7,
      height: 7,
      obstacles: HEXES.filter(
        (h) => h.q >= 0 && h.q < 7 && h.r >= 0 && h.r < 7 && (h.q + h.r) % 2 === 0,
      ).map((h) => obstacle(h.q, h.r)),
    },
    {
      width: 7,
      height: 7,
      obstacles: [obstacle(2, 2), obstacle(2, 3), obstacle(3, 2), obstacle(3, 3)],
    },
  ];

  it('hasLineOfSight matches for every pair on several obstacle maps', () => {
    for (const map of maps) {
      const area = [];
      for (let q = 0; q < map.width; q++) {
        for (let r = 0; r < map.height; r++) area.push({ q, r });
      }
      for (const from of area) {
        for (const to of area) {
          const params = {
            from,
            to,
            obstacles: map.obstacles,
            mapWidth: map.width,
            mapHeight: map.height,
          };
          expect(client.hasLineOfSight(params)).toBe(serverLos.hasLineOfSight(params));
        }
      }
    }
  });

  it('hasProjectilePath (v1.70) matches for every pair over mixed cover', () => {
    const projectileMaps = [
      {
        width: 7,
        height: 7,
        obstacles: [
          { ...obstacle(3, 1), type: 'rock', blocksProjectile: false },
          { ...obstacle(3, 2), type: 'crate', blocksProjectile: false },
          { ...obstacle(3, 3), type: 'barricade', blocksProjectile: true },
          { ...obstacle(3, 4), type: 'wall', blocksProjectile: true },
          { ...obstacle(3, 5), type: 'holo_barrier', blocksProjectile: true },
        ],
      },
      ...maps,
    ];
    for (const map of projectileMaps) {
      for (let q = 0; q < map.width; q++) {
        for (let r = 0; r < map.height; r++) {
          const from = { q: 1, r };
          const to = { q: 5, r: (r + 1) % map.height };
          const params = {
            from,
            to,
            obstacles: map.obstacles,
            mapWidth: map.width,
            mapHeight: map.height,
          };
          expect(client.hasProjectilePath(params)).toBe(
            serverLos.hasProjectilePath(params),
          );
        }
      }
    }
  });
});

describe('armor angle parity', () => {
  it('adjacent and distant attacks match for every facing', () => {
    const area = [];
    for (let q = -3; q <= 3; q++) {
      for (let r = -3; r <= 3; r++) area.push({ q, r });
    }
    for (const attackerHex of area) {
      for (const targetHex of area) {
        for (let facing = 0; facing < 6; facing++) {
          const params = { attackerHex, targetHex, targetFacing: facing };
          expect(client.getArmorAngle(params)).toBe(serverArmorAngle(params));
        }
      }
    }
  });
});

describe('client-only movement path helper', () => {
  it('builds an adjacent path inside the allowed set', () => {
    const allowed = new Set(['0,0', '1,0', '2,0', '2,1']);
    const path = client.buildPath({ q: 0, r: 0 }, { q: 2, r: 1 }, allowed);
    expect(path).toEqual([
      { q: 1, r: 0 },
      { q: 2, r: 0 },
      { q: 2, r: 1 },
    ]);
    let prev = { q: 0, r: 0 };
    for (const step of path) {
      expect(client.hexDistance(prev, step)).toBe(1);
      prev = step;
    }
  });

  it('returns null when the target is not reachable within the allowed set', () => {
    const allowed = new Set(['0,0', '1,0']);
    expect(client.buildPath({ q: 0, r: 0 }, { q: 2, r: 0 }, allowed)).toBeNull();
  });
});
