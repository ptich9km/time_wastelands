// v1.99.2: death respawns the player in the settled home city ("Settle Here"),
// not in the world start city. Without a settled city the old fallback holds.

import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { buildBattleState } from '../server/game/battle/start';
import { syncAfterBattle } from '../server/game/battle/sync';
import { setHomeCity } from '../server/game/world/city-prosperity';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
const cfg = gameData.battleConfig;
const HOME_CITY = 'rusty_key'; // any city that is not the start one

beforeAll(() => {
  setI18n(loadI18n(path.join(ROOT, 'data')));
});

function makeDb() {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Смертник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  return db;
}

function defeatLocation(db: ReturnType<typeof makeDb>): string {
  const character = getCharacter(db)!;
  const state = buildBattleState(
    db,
    gameData.world,
    character,
    [gameData.mobs.mobs.find((m) => m.id === 'pipe_rat')!],
    'ru',
    gameData.items.items,
    [false],
    cfg,
  );
  syncAfterBattle({
    db,
    state: { ...state, status: 'defeat' as const, phase: 'finished' as const },
    items: gameData.items.items,
    mobs: gameData.mobs.mobs,
    config: cfg,
    levelTable: gameData.levelTable,
    world: gameData.world,
    lang: 'ru',
    rng: () => 0.5,
  });
  return getCharacter(db)!.location_id;
}

describe('death respawn', () => {
  it('respawns in the settled home city', () => {
    const db = makeDb();
    setHomeCity(db, gameData as never, HOME_CITY, 1);
    expect(defeatLocation(db)).toBe(HOME_CITY);
  });

  it('without a settled city falls back to the world start', () => {
    const db = makeDb();
    expect(defeatLocation(db)).toBe(gameData.world.startLocationId);
  });
});
