// Human preview fixture: one level-22 character with every item and a tier-8
// launcher equipped. The six `tester` characters stay level 10 (pinned by
// tests/v05-test-seed.test.ts); this second account exists so a person can see
// late-game weapons without grinding or editing the save by hand.
//
// Started by start-test.sh next to the normal test seed, or run directly:
//   npx tsx server/scripts/seed-preview-character.ts

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type Database from 'better-sqlite3';
import { openDb } from '../db';
import { loadGameData } from '../schemas/loader';
import { registerAccount } from '../auth/accounts';
import { updateCharacter } from '../db/character-repo';
import { createCharacter } from '../game/entities/character';
import { seedCharacterRows } from './seed-test-character';
import type { GameData } from '../schemas/loader';

export const PREVIEW_ACCOUNT_LOGIN = 'preview';
export const PREVIEW_ACCOUNT_PASSWORD = 'preview123';
export const PREVIEW_CHARACTER_NAME = 'Тест-Гранатомёты';

const PREVIEW_SPEC = {
  name: PREVIEW_CHARACTER_NAME,
  profession: 'mercenary',
  faction: 'soviet',
  location: 'zarya',
  weaponId: 'rpg32',
};

function accountIdForLogin(db: Database.Database): number | null {
  const row = db
    .prepare('SELECT id FROM accounts WHERE login = ?')
    .get(PREVIEW_ACCOUNT_LOGIN) as { id: number } | undefined;
  return row?.id ?? null;
}

export function seedPreviewCharacter(db: Database.Database, data: GameData): number {
  let accountId = accountIdForLogin(db);
  if (accountId === null) {
    const registered = registerAccount(db, PREVIEW_ACCOUNT_LOGIN, PREVIEW_ACCOUNT_PASSWORD);
    if (!registered.ok) throw new Error(`seed_preview_account: ${registered.error}`);
    accountId = registered.account.id;
  }

  const existing = db
    .prepare('SELECT id FROM characters WHERE account_id = ? AND name = ?')
    .get(accountId, PREVIEW_CHARACTER_NAME) as { id: number } | undefined;

  let characterId: number;
  if (existing) {
    characterId = existing.id;
  } else {
    const character = createCharacter(db, {
      name: PREVIEW_CHARACTER_NAME,
      accountId,
      startLocationId: PREVIEW_SPEC.location,
      items: data.items.items,
      newGame: true,
      gender: 'male',
    });
    characterId = character.id;
  }

  // Level 22 opens every gate in the current item table (tier 8 launchers need
  // level 22 and 12 STR); the stats are deliberately generous so the preview is
  // about art and numbers, not about a build.
  updateCharacter(db, {
    id: characterId,
    level: 22,
    xp: 0,
    str: 50,
    agi: 30,
    int: 40,
    end: 50,
    per: 20,
    intel: 10,
    hp_current: 800,
    hp_max: 800,
    ap_max: 150,
    money: 1_000_000,
    location_id: PREVIEW_SPEC.location,
    perk_points: 0,
    profession: PREVIEW_SPEC.profession,
  });
  seedCharacterRows(db, data, characterId, PREVIEW_SPEC);

  // `seedCharacterRows` also equips the best catalogue weapon, which can be a
  // high-tier gun instead of the launcher this preview exists for. Keep an
  // already-held launcher (the player may have switched to another one), but
  // put the tier-8 RPG-32 back when the hand is holding anything else.
  const equipped = db
    .prepare(
      "SELECT id, item_id FROM inventory WHERE character_id = ? AND equipped_slot = 'weapon'",
    )
    .get(characterId) as { id: number; item_id: string } | undefined;
  const equippedItem = equipped
    ? data.items.items.find((item) => item.id === equipped.item_id)
    : null;
  const holdsLauncher = equippedItem?.tags?.includes('launcher') === true;
  if (!holdsLauncher) {
    const rpg = db
      .prepare("SELECT id FROM inventory WHERE character_id = ? AND item_id = 'rpg32'")
      .get(characterId) as { id: number } | undefined;
    if (rpg) {
      db.prepare(
        "UPDATE inventory SET equipped_slot = NULL WHERE character_id = ? AND equipped_slot = 'weapon'",
      ).run(characterId);
      db.prepare("UPDATE inventory SET equipped_slot = 'weapon' WHERE id = ?").run(rpg.id);
    }
  }
  return characterId;
}

const isCli =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const dbPath = process.env.GAME_DB
    ? path.resolve(process.env.GAME_DB)
    : path.resolve('game.db');
  const db = openDb(dbPath);
  const data = loadGameData(path.resolve('data'));
  const id = seedPreviewCharacter(db, data);
  console.log(`Превью-персонаж: ${PREVIEW_CHARACTER_NAME} (id ${id})`);
  console.log(`Логин: ${PREVIEW_ACCOUNT_LOGIN} / ${PREVIEW_ACCOUNT_PASSWORD}`);
  db.close();
}
