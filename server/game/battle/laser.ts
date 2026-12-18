// v1.07: robot laser geometry. A lethal beam is telegraphed as a line of
// hexes; the player has one turn to step out of the line or break LOS.

import {
  cubeRound,
  hexDistance,
  hexKey,
  hexNeighbors,
  hexToCube,
  type HexCoord,
} from './hex';
import { inBounds } from './los';
import type { Obstacle } from './state';

export interface LaserPathParams {
  from: HexCoord;
  to: HexCoord;
  range: number;
  width: number;
  pierce: boolean;
  obstacles: Obstacle[];
  mapWidth: number;
  mapHeight: number;
}

export interface LaserPath {
  /** Central beam line, starting one hex in front of the robot. */
  axis: HexCoord[];
  /** Every affected hex (axis plus width expansion); excludes the shooter. */
  path: HexCoord[];
}

function sameHex(a: HexCoord, b: HexCoord): boolean {
  return a.q === b.q && a.r === b.r;
}

/**
 * Builds the beam line from `from` toward `to`. A non-piercing beam stops at
 * the target hex; a piercing beam continues along the same cube direction up
 * to `range`. Blocking-LOS obstacles stop the line early (the client therefore
 * never show a beam passing through a wall), and hexes outside the map are cut.
 */
export function buildLaserPath(params: LaserPathParams): LaserPath {
  const { from, to, range, width, pierce, obstacles, mapWidth, mapHeight } = params;
  const distance = hexDistance(from, to);
  if (distance <= 0) return { axis: [], path: [] };
  const maxSteps = pierce ? range : Math.min(range, distance);
  const start = hexToCube(from);
  const target = hexToCube(to);
  const vx = (target.x - start.x) / distance;
  const vy = (target.y - start.y) / distance;
  const vz = (target.z - start.z) / distance;
  const blocking = new Set(
    obstacles.filter((obstacle) => obstacle.blocksLos).map((obstacle) => hexKey(obstacle.hex)),
  );
  const axis: HexCoord[] = [];
  for (let step = 1; step <= maxSteps; step += 1) {
    const point = cubeRound({
      x: start.x + vx * step,
      y: start.y + vy * step,
      z: start.z + vz * step,
    });
    const hex: HexCoord = { q: point.x, r: point.z };
    if (!inBounds(hex, mapWidth, mapHeight)) break;
    if (sameHex(hex, from)) continue;
    if (axis.length > 0 && sameHex(axis[axis.length - 1], hex)) continue;
    if (blocking.has(hexKey(hex))) break;
    axis.push(hex);
  }
  const affected = new Map<string, HexCoord>();
  for (const hex of axis) affected.set(hexKey(hex), hex);
  let frontier = [...axis];
  for (let ring = 0; ring < width; ring += 1) {
    const nextFrontier: HexCoord[] = [];
    for (const hex of frontier) {
      for (const neighbor of hexNeighbors(hex)) {
        const key = hexKey(neighbor);
        if (affected.has(key)) continue;
        if (sameHex(neighbor, from)) continue;
        if (!inBounds(neighbor, mapWidth, mapHeight)) continue;
        if (blocking.has(key)) continue;
        affected.set(key, neighbor);
        nextFrontier.push(neighbor);
      }
    }
    frontier = nextFrontier;
  }
  // Preserve deterministic order: axis first, then the width expansion by key.
  const path = [...axis];
  const axisKeys = new Set(axis.map(hexKey));
  for (const key of [...affected.keys()].sort()) {
    if (!axisKeys.has(key)) path.push(affected.get(key)!);
  }
  return { axis, path };
}

/** Orange Pi mark: the next laser deals extra damage to a marked target. */
export const LASER_MARK_MULT = 1.25;
