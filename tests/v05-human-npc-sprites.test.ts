// v0.5: human NPCs (bandits, faction patrols, location actors) are marked in
// the battle state so the client can draw the player sprite for them.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter } from '../server/db/character-repo';
import { buildBattleState } from '../server/game/battle/start';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { getPatrolMob } from '../server/game/entities/faction';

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

function participantFor(mobId: string) {
  const mob = gameData.mobs.mobs.find((entry) => entry.id === mobId);
  expect(mob, mobId).toBeTruthy();
  const character = getCharacter(db)!;
  const state = buildBattleState(
    db,
    gameData.world,
    character,
    [mob!],
    'ru',
    gameData.items.items,
    [],
    gameData.battleConfig,
  );
  return state.participants.find((p) => p.kind === 'mob');
}

describe('v0.5 human NPC battle sprites', () => {
  it('marks human mobs with isHuman', () => {
    expect(participantFor('rust_digger')?.isHuman).toBe(true);
    expect(participantFor('bandit_scout')?.isHuman).toBe(true);
  });

  it('does not mark animals or spore mutants as human', () => {
    expect(participantFor('pipe_rat')?.isHuman).toBeUndefined();
    expect(participantFor('spore_shooter')?.isHuman).toBeUndefined();
  });

  it('marks faction patrols as human', () => {
    const patrol = getPatrolMob('soviet_patrol');
    expect(patrol).toBeTruthy();
    const character = getCharacter(db)!;
    const state = buildBattleState(
      db,
      gameData.world,
      character,
      [patrol!],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    expect(state.participants.find((p) => p.kind === 'mob')?.isHuman).toBe(true);
  });
});
