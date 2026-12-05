// v0.11: deterministic TimeZero-style mine generator.
//
// Every generated mine is a 10x10 graph of exactly 100 cells. The graph starts
// as a seeded spanning tree (so every cell is reachable) and then gets a few
// extra corridors for loops. The same catalog entry always produces the same
// layout, room numbers and mob packs.

import type { Dungeon, DungeonRoom } from '../../schemas/dungeons';
import type { MineCatalogEntry } from '../../schemas/mines';

const WIDTH = 10;
const HEIGHT = 10;
const CELLS = WIDTH * HEIGHT;

export function generatedDungeonId(entry: MineCatalogEntry): string {
  return entry.existingDungeonId ?? `mine_${entry.id}`;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function indexOf(x: number, y: number): number {
  return y * WIDTH + x;
}

function buildGraph(entry: MineCatalogEntry): Set<number>[] {
  const rng = mulberry32(hashString(`mine:${entry.id}`));
  const connected: Set<number>[] = Array.from({ length: CELLS }, () => new Set<number>());
  const carved = new Set<string>();
  const visited = new Set<number>([0]);
  const stack = [0];

  const edgeKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const addEdge = (a: number, b: number) => {
    const key = edgeKey(a, b);
    if (carved.has(key)) return;
    carved.add(key);
    connected[a].add(b);
    connected[b].add(a);
  };

  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const x = current % WIDTH;
    const y = Math.floor(current / WIDTH);
    const candidates: number[] = [];
    if (x > 0) candidates.push(indexOf(x - 1, y));
    if (x < WIDTH - 1) candidates.push(indexOf(x + 1, y));
    if (y > 0) candidates.push(indexOf(x, y - 1));
    if (y < HEIGHT - 1) candidates.push(indexOf(x, y + 1));
    const unvisited = candidates.filter((next) => !visited.has(next));
    if (unvisited.length === 0) {
      stack.pop();
      continue;
    }
    const next = unvisited[Math.floor(rng() * unvisited.length)];
    addEdge(current, next);
    visited.add(next);
    stack.push(next);
  }

  // Deliberate loops make the mine feel like corridors, not a perfect maze.
  // The spanning tree already guarantees reachability, so adding edges is safe.
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const a = indexOf(x, y);
      if (x < WIDTH - 1 && rng() < 0.18) addEdge(a, indexOf(x + 1, y));
      if (y < HEIGHT - 1 && rng() < 0.18) addEdge(a, indexOf(x, y + 1));
    }
  }

  return connected;
}

function depthsFromEntrance(neighbors: Set<number>[]): number[] {
  const depths = new Array<number>(CELLS).fill(-1);
  depths[0] = 0;
  const queue = [0];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighbors[current]) {
      if (depths[next] >= 0) continue;
      depths[next] = depths[current] + 1;
      queue.push(next);
    }
  }
  return depths;
}

function packSizeFor(entry: MineCatalogEntry, depth: number): number {
  const base = entry.dangerBand === 'high' ? 2 : entry.dangerBand === 'medium' ? 1 : 1;
  return Math.min(8, base + Math.ceil(depth / 2));
}

function mineTuning(entry: MineCatalogEntry) {
  switch (entry.dangerBand) {
    case 'high':
      return { levelPerDepth: 0.7, hpPerLevel: 0.16, damagePerLevel: 0.14, statPerLevel: 0.55 };
    case 'medium':
      return { levelPerDepth: 0.5, hpPerLevel: 0.14, damagePerLevel: 0.12, statPerLevel: 0.45 };
    default:
      return { levelPerDepth: 0.35, hpPerLevel: 0.12, damagePerLevel: 0.1, statPerLevel: 0.4 };
  }
}

/** Returns only generated dungeons; existingDungeonId entries are left alone. */
export function generateMineDungeons(catalog: MineCatalogEntry[]): Dungeon[] {
  return catalog
    .filter((entry) => entry.existingDungeonId === undefined)
    .map((entry, mineIndex) => {
      const dungeonId = generatedDungeonId(entry);
      const neighbors = buildGraph(entry);
      const depths = depthsFromEntrance(neighbors);
      const baseNumber = 1000 + mineIndex * 100;
      const rooms: DungeonRoom[] = [];

      for (let index = 0; index < CELLS; index += 1) {
        const x = index % WIDTH;
        const y = Math.floor(index / WIDTH);
        const depth = Math.min(40, Math.max(0, depths[index]));
        const isEntrance = index === 0;
        rooms.push({
          type: isEntrance ? 'safe' : 'combat',
          mobIds: isEntrance ? [] : [...entry.mobIds],
          nameKey: isEntrance
            ? `dungeon.${dungeonId}.entrance`
            : `dungeon.${dungeonId}.cell`,
          depth,
          neighbors: [...neighbors[index]].sort((a, b) => a - b),
          ...(isEntrance ? {} : { packSize: packSizeFor(entry, depth) }),
          number: baseNumber + index,
          gridX: x,
          gridY: y,
        });
      }

      const tuning = mineTuning(entry);
      const guaranteedLoot = [
        { itemId: 'stimpack', qty: 2 },
        { itemId: 'army_tag', qty: 15 + entry.minLevel * 3 },
        ...entry.lootItemIds.map((itemId) => ({ itemId, qty: 1 })),
      ];

      return {
        id: dungeonId,
        nameKey: `dungeon.${dungeonId}.name`,
        descriptionKey: `dungeon.${dungeonId}.desc`,
        locationId: entry.locationId,
        minLevel: entry.minLevel,
        kind: 'mine',
        mine: {
          ...tuning,
          maxMobs: 8,
          crateChance: entry.dangerBand === 'high' ? 0.5 : 0.35,
          crateLoot: [
            { itemId: 'scrap_metal', weight: 35, minQty: 1, maxQty: 3 },
            { itemId: 'polymer', weight: 25, minQty: 1, maxQty: 2 },
            { itemId: 'sulfur', weight: 20, minQty: 1, maxQty: 2 },
            { itemId: 'wood', weight: 15, minQty: 1, maxQty: 3 },
            { itemId: 'spore_sample', weight: 5, minQty: 1, maxQty: 1 },
          ],
          boss: {
            mobIds: [...entry.bossMobIds],
            packSize: 1,
            minDepth: 2,
            nameKey: `dungeon.${dungeonId}.boss`,
            guaranteedLoot,
          },
        },
        rooms,
      };
    });
}
