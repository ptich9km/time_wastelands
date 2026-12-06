// v0.21: the Arena stays 16×8, field battles use the wider map with cover
// clusters and a guaranteed path from the player to every mob.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { buildBattleState, FIELD_MAP_SIZE } from '../server/game/battle/start';
import { startBattle } from '../server/game/battle/service';
import { hexNeighbors } from '../server/game/battle/hex';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
setI18n(loadI18n(path.join(ROOT, 'data')));

function key(hex: { q: number; r: number }) {
  return `${hex.q},${hex.r}`;
}

describe('v0.21 battlefield size', () => {
  let db: ReturnType<typeof openDb>;

  beforeEach(() => {
    db = openDb(':memory:');
    createCharacter(db, {
      name: 'Картограф',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
  });

  afterEach(() => db.close());

  it('startBattle uses the field map unless the Arena passes the small one', () => {
    const character = getCharacter(db)!;
    const result = startBattle({
      db,
      gameData,
      character,
      mobIds: ['pipe_rat'],
      lang: 'ru',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.map.width).toBe(FIELD_MAP_SIZE.width);
    expect(result.state.map.height).toBe(FIELD_MAP_SIZE.height);
  });

  it('builds clustered cover without blocking the player from mobs', () => {
    const mobs = Array(5).fill(
      gameData.mobs.mobs.find((mob) => mob.id === 'pipe_rat')!,
    );
    const state = buildBattleState(
      db,
      gameData.world,
      getCharacter(db)!,
      mobs,
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
      undefined,
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { width: FIELD_MAP_SIZE.width, height: FIELD_MAP_SIZE.height },
    );
    expect(state.map.width).toBe(32);
    expect(state.map.height).toBe(16);
    expect(state.map.obstacles.length).toBeGreaterThan(10);
    for (const obstacle of state.map.obstacles) {
      expect(obstacle.hex.q).toBeGreaterThanOrEqual(0);
      expect(obstacle.hex.q).toBeLessThan(state.map.width);
      expect(obstacle.hex.r).toBeGreaterThanOrEqual(0);
      expect(obstacle.hex.r).toBeLessThan(state.map.height);
    }
    const spawns = state.participants.map((p) => p.hex);
    const occupied = new Set(state.map.obstacles.map((o) => key(o.hex)));
    for (const spawn of spawns) {
      expect(occupied.has(key(spawn))).toBe(false);
      for (const neighbor of hexNeighbors(spawn)) {
        expect(occupied.has(key(neighbor))).toBe(false);
      }
    }

    const blocked = new Set(
      state.map.obstacles.filter((o) => o.blocksMove).map((o) => key(o.hex)),
    );
    const seen = new Set([key(spawns[0])]);
    const queue = [spawns[0]];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const neighbor of hexNeighbors(current)) {
        if (
          neighbor.q < 0 ||
          neighbor.r < 0 ||
          neighbor.q >= state.map.width ||
          neighbor.r >= state.map.height
        ) {
          continue;
        }
        const nextKey = key(neighbor);
        if (seen.has(nextKey) || blocked.has(nextKey)) continue;
        seen.add(nextKey);
        queue.push(neighbor);
      }
    }
    for (const spawn of spawns) {
      expect(seen.has(key(spawn))).toBe(true);
    }
  });
});
