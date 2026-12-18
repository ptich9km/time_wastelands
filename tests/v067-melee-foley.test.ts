// v0.67: a mob bite is not a gunshot. The engine marks range-1 attacks with
// meta.melee so the client can play a swipe instead of a firearm sample.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { startBattle, processBattleAction } from '../server/game/battle/service';
import { runEnemyTurn } from '../server/game/battle/engine';
import { addItem, equipItem } from '../server/db/inventory-repo';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
});

afterEach(() => {
  db.close();
});

describe('v0.67 melee attack logging', () => {
  it('marks a pipe-rat bite with meta.melee', () => {
    const character = createCharacter(db, {
      name: 'Укушенный',
      startLocationId: 'zarya',
      items: gameData.items.items,
      newGame: true,
    });
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: ['pipe_rat'],
      lang: 'ru',
      maxMobs: 5,
    });
    if (!started.ok) throw new Error(started.error);
    const state = started.state;
    const player = state.participants.find((p) => p.kind === 'player')!;
    const mob = state.participants.find((p) => p.kind === 'mob')!;
    state.map.obstacles = [];
    player.hex = { q: mob.hex.q - 1, r: mob.hex.r };
    state.phase = 'enemy_turn';
    const after = runEnemyTurn({
      state,
      config: gameData.battleConfig,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      rng: () => 0.01,
      lang: 'ru',
    }).newState;
    const attack = after.log.find(
      (entry) =>
        entry.actor === mob.id && (entry.type === 'hit' || entry.type === 'crit'),
    );
    expect(attack, 'the rat should land at least one bite').toBeTruthy();
    expect(attack?.meta?.melee).toBe(true);
  });

  it('marks a missed pipe-rat bite with meta.melee too', () => {
    const character = createCharacter(db, {
      name: 'Свидетель',
      startLocationId: 'zarya',
      items: gameData.items.items,
      newGame: true,
    });
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: ['pipe_rat'],
      lang: 'ru',
      maxMobs: 5,
    });
    if (!started.ok) throw new Error(started.error);
    const state = started.state;
    const player = state.participants.find((p) => p.kind === 'player')!;
    const mob = state.participants.find((p) => p.kind === 'mob')!;
    state.map.obstacles = [];
    player.hex = { q: mob.hex.q - 1, r: mob.hex.r };
    state.phase = 'enemy_turn';
    const after = runEnemyTurn({
      state,
      config: gameData.battleConfig,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      rng: () => 0.999,
      lang: 'ru',
    }).newState;
    const miss = after.log.find(
      (entry) => entry.actor === mob.id && entry.type === 'miss',
    );
    expect(miss, 'a high roll should make the rat miss').toBeTruthy();
    expect(miss?.meta?.melee).toBe(true);
  });

  it('marks the player melee hit with meta.melee too', () => {
    const character = createCharacter(db, {
      name: 'Дубинщик',
      startLocationId: 'zarya',
      items: gameData.items.items,
      newGame: true,
    });
    const pipe = addItem(db, 'rusty_pipe', 1, null, [], true);
    equipItem(db, character, pipe.id, gameData);
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: ['pipe_rat'],
      lang: 'ru',
      maxMobs: 5,
    });
    if (!started.ok) throw new Error(started.error);
    const state = started.state;
    const player = state.participants.find((p) => p.kind === 'player')!;
    const mob = state.participants.find((p) => p.kind === 'mob')!;
    state.map.obstacles = [];
    player.hex = { q: mob.hex.q - 1, r: mob.hex.r };
    const result = processBattleAction({
      db,
      gameData,
      state,
      action: { type: 'shoot', targetId: mob.id, zone: 'torso' },
      lang: 'ru',
      rng: () => 0.01,
    });
    if (!result.ok) throw new Error(result.error);
    const hit = result.logEntries.find(
      (entry) =>
        entry.actor === player.id && (entry.type === 'hit' || entry.type === 'crit'),
    );
    expect(hit, 'the pipe should land').toBeTruthy();
    expect(hit?.meta?.melee).toBe(true);
  });
});
