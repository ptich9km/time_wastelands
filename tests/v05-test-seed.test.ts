// The test fixtures must stay reproducible: one account, six feature-named
// level-10 characters, every item/recipe/perk and maxed skills.

import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { getCharacter } from '../server/db/character-repo';
import { getInventory } from '../server/db/inventory-repo';
import {
  seedTestCharacters,
  TEST_CHARACTERS,
} from '../server/scripts/seed-test-character';

const ROOT = path.resolve(__dirname, '..');
const data = loadGameData(path.join(ROOT, 'data'));

describe('test-world seed', () => {
  it('creates six feature characters with all content and is idempotent', () => {
    const db = openDb(':memory:');
    const first = seedTestCharacters(db, data);
    expect(first.login).toBe('tester');
    expect(first.password).toBe('tester123');
    expect(first.characters.map((c) => c.name)).toEqual(
      TEST_CHARACTERS.map((c) => c.name),
    );
    expect(first.characters.every((c) => c.created)).toBe(true);

    for (const seeded of first.characters) {
      const character = getCharacter(db, seeded.characterId)!;
      expect(character).toMatchObject({
        name: seeded.name,
        level: 10,
        hp_max: 400,
        ap_max: 150,
        money: 1_000_000,
        perk_points: 0,
      });

      const inventory = getInventory(db);
      const itemIds = new Set(inventory.map((row) => row.itemId));
      expect(itemIds.size).toBe(data.items.items.length);
      expect(inventory.some((row) => row.equippedSlot === 'weapon')).toBe(true);
      // `torso` and `jacket` are distinct slots; the old seed collapsed them
      // and left the torso visually empty.
      expect(inventory.some((row) => row.equippedSlot === 'torso')).toBe(true);
      expect(inventory.some((row) => row.equippedSlot === 'jacket')).toBe(true);

      const skills = db
        .prepare('SELECT value FROM skills WHERE character_id = ?')
        .all(seeded.characterId) as Array<{ value: number }>;
      expect(skills).toHaveLength(7);
      expect(skills.every((row) => row.value === 100)).toBe(true);

      const perks = db
        .prepare('SELECT COUNT(*) AS c FROM character_perks WHERE character_id = ?')
        .get(seeded.characterId) as { c: number };
      expect(perks.c).toBe(data.perks.perks.length);
      const recipes = db
        .prepare('SELECT COUNT(*) AS c FROM recipes_known WHERE character_id = ?')
        .get(seeded.characterId) as { c: number };
      expect(recipes.c).toBe(data.recipes.recipes.length);
      const reputation = db
        .prepare(
          'SELECT COUNT(*) AS c, MIN(value) AS min FROM character_reputation WHERE character_id = ?',
        )
        .get(seeded.characterId) as { c: number; min: number };
      expect(reputation).toEqual({ c: 8, min: 100 });
    }

    const second = seedTestCharacters(db, data);
    expect(second.characters.map((c) => c.created)).toEqual(Array(6).fill(false));
    expect(second.characters.map((c) => c.characterId)).toEqual(
      first.characters.map((c) => c.characterId),
    );
    // Reseeding must not accumulate reputation (it used to add 100 each run).
    const reseeded = db
      .prepare(
        'SELECT MIN(value) AS min, MAX(value) AS max FROM character_reputation WHERE character_id = ?',
      )
      .get(first.characters[0].characterId) as { min: number; max: number };
    expect(reseeded).toEqual({ min: 100, max: 100 });
    db.close();
  });

  it('reseeds a save that already wears gear the current data no longer picks', () => {
    // A save seeded by an older data set can wear an armour piece that is no
    // longer the "best" one for its slot. The seed used to insert the new best
    // piece with the same equipped slot and crash on the unique index.
    const db = openDb(':memory:');
    const created = seedTestCharacters(db, data);
    const characterId = created.characters[0].characterId;

    const headRows = db
      .prepare(
        "SELECT id, item_id AS itemId FROM inventory WHERE character_id = ? AND equipped_slot = 'head'",
      )
      .all(characterId) as Array<{ id: number; itemId: string }>;
    expect(headRows).toHaveLength(1);
    // Move the head slot onto another head armour item and drop the best one, so
    // the next seed has to re-insert it while the slot is taken.
    const otherHeadIds = data.items.items
      .filter(
        (item) => item.type === 'armor' && item.slot === 'head' && item.id !== headRows[0].itemId,
      )
      .map((item) => item.id);
    expect(otherHeadIds.length).toBeGreaterThan(0);
    const spare = db
      .prepare(
        `SELECT id FROM inventory WHERE character_id = ? AND item_id IN (${otherHeadIds
          .map(() => '?')
          .join(',')}) LIMIT 1`,
      )
      .get(characterId, ...otherHeadIds) as { id: number };
    db.prepare('DELETE FROM inventory WHERE id = ?').run(headRows[0].id);
    db.prepare("UPDATE inventory SET equipped_slot = 'head' WHERE id = ?").run(spare.id);

    expect(() => seedTestCharacters(db, data)).not.toThrow();
    const stillOne = db
      .prepare(
        "SELECT COUNT(*) AS c FROM inventory WHERE character_id = ? AND equipped_slot = 'head'",
      )
      .get(characterId) as { c: number };
    expect(stillOne.c).toBe(1);
    db.close();
  });
});
