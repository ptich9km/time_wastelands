// v0.51: character deletion must remove every character-scoped row. The POI
// table has no foreign key, so it relies on the explicit CHILD_TABLES list.

import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { openDb } from '../server/db';
import { deleteCharacter } from '../server/db/character-repo';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

describe('v0.51 character cleanup', () => {
  it('removes location POIs together with the character', () => {
    const db = openDb(':memory:');
    createCharacter(db, {
      name: 'Тест',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    const id = getCharacter(db)!.id;
    db.prepare(
      `INSERT INTO location_pois (character_id, location_id, kind, site_key, created_at)
       VALUES (?, 'zarya', 'cache', 'cleanup-test', ?)`,
    ).run(id, new Date().toISOString());

    const count = () =>
      (db.prepare('SELECT COUNT(*) AS c FROM location_pois WHERE character_id = ?').get(id) as {
        c: number;
      }).c;
    expect(count()).toBe(1);

    deleteCharacter(db, id);
    expect(count()).toBe(0);
    db.close();
  });
});
