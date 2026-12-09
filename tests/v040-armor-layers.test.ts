// v0.40: armor layers add up.
//
// The paper doll used to show the best piece per hit zone (coat under vest →
// torso 14), because `armorTotals` and the engine both took a max. TimeZero
// sums protection across the worn pieces, so a drifter coat (torso 11) plus a
// drifter vest (torso 14) is 25 — and the engine has to agree with the sheet.

import { describe, expect, it } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { addItem, equipItem } from '../server/db/inventory-repo';
import { buildPlayerParticipant } from '../server/game/battle/start';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const ITEMS = gameData.items.items;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: ITEMS,
  });
  return db;
}

function equip(db: Database.Database, itemId: string) {
  const row = addItem(db, itemId, 1, null, [], true);
  const result = equipItem(db, getCharacter(db)!, row.id, gameData);
  expect(result.ok, `${itemId}: ${JSON.stringify(result)}`).toBe(true);
  return row;
}

describe('v0.40 armor layers', () => {
  it('sums the torso of a coat and a vest (11 + 14 = 25)', () => {
    const db = makeDb();
    equip(db, 'drifter_coat');
    equip(db, 'drifter_vest');
    const participant = buildPlayerParticipant(
      db,
      getCharacter(db)!,
      ITEMS,
      { id: 'player', side: 'player', hex: { q: 1, r: 1 }, config: gameData.battleConfig },
      gameData.armorSets,
    );
    expect(participant.equipment.armorValue).toEqual({
      head: 0,
      torso: 25,
      arms: 10,
      legs: 6,
    });
    // Both pieces are remembered as contributors for the wear pass.
    expect(participant.equipment.armorInventoryIdsByZone?.torso).toHaveLength(2);
    expect(participant.equipment.armorInventoryIdsByZone?.legs).toHaveLength(1);
  });

  it('keeps the best piece as the slot icon and wear anchor', () => {
    const db = makeDb();
    equip(db, 'drifter_coat');
    equip(db, 'drifter_vest');
    const participant = buildPlayerParticipant(
      db,
      getCharacter(db)!,
      ITEMS,
      { id: 'player', side: 'player', hex: { q: 1, r: 1 }, config: gameData.battleConfig },
      gameData.armorSets,
    );
    expect(participant.equipment.armor.torso).toBe('drifter_vest');
  });

  it('sums a full medium set to more than its best piece', () => {
    const db = makeDb();
    for (const id of ['drifter_cap', 'drifter_vest', 'drifter_coat', 'drifter_trousers', 'drifter_boots']) {
      equip(db, id);
    }
    const participant = buildPlayerParticipant(
      db,
      getCharacter(db)!,
      ITEMS,
      { id: 'player', side: 'player', hex: { q: 1, r: 1 }, config: gameData.battleConfig },
      gameData.armorSets,
    );
    // head 8, torso 14 + 11, arms 6 + 4, legs 6 + 6 + 2.
    expect(participant.equipment.armorValue).toEqual({
      head: 8,
      torso: 25,
      arms: 10,
      legs: 14,
    });
  });
});
