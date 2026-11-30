// v0.5: the player battle participant carries the character gender so the
// client can pick the male or female animation atlas.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter } from '../server/db/character-repo';
import { buildBattleState } from '../server/game/battle/start';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
});

afterEach(() => {
  db.close();
});

function playerGender(): string | undefined {
  const character = getCharacter(db)!;
  const state = buildBattleState(
    db,
    gameData.world,
    character,
    [gameData.mobs.mobs[0]],
    'ru',
    gameData.items.items,
    [],
    gameData.battleConfig,
  );
  return state.participants.find((p) => p.kind === 'player')?.gender;
}

describe('v0.5 player battle sprite gender', () => {
  it('defaults to male when the character is male', () => {
    expect(playerGender()).toBe('male');
  });

  it('passes female through to the battle participant', () => {
    db.prepare("UPDATE characters SET gender = 'female' WHERE id = 1").run();
    expect(playerGender()).toBe('female');
  });
});
