// Local test fixtures for the MAIN game.db: one tester account and six
// characters named after the feature they exercise. Started by start-test.sh
// through SEED_TEST_CHARACTERS=1; a normal `start-game.sh` never seeds.
//
// Every character has the full item catalogue in the backpack, so testing a
// late-game branch never starts with "kill rats until it drops".

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type Database from 'better-sqlite3';
import type { GameData } from '../schemas/loader';
import { openDb } from '../db';
import { loadGameData } from '../schemas/loader';
import { registerAccount } from '../auth/accounts';
import {
  addItem,
  EQUIP_SLOTS,
  getInventory,
  type EquipSlot,
} from '../db/inventory-repo';
import { deleteCharacter, updateCharacter } from '../db/character-repo';
import { createCharacter } from '../game/entities/character';
import { initSkills, SKILL_TYPES } from '../game/entities/skills';
import { activeCharacterId, runWithCharacter } from '../db/context';
import { setMembership, setReputation } from '../db/faction-repo';
import { STANDING_MAX } from '../game/entities/standing';
import { ALL_FACTIONS } from '../game/entities/faction';
import type { ArmorItem, Item } from '../schemas/items';

export const TEST_ACCOUNT_LOGIN = 'tester';
export const TEST_ACCOUNT_PASSWORD = 'tester123';

const ALL_ROUNDS = 60;
const ALL_STACK = 50;

interface TestCharacterSpec {
  name: string;
  profession: string;
  faction: string | null;
  location: string;
  weaponId: string;
}

// Names are the navigation: each one tells the tester what to look at first.
export const TEST_CHARACTERS: TestCharacterSpec[] = [
  {
    name: 'Тест-Арсенал',
    profession: 'mercenary',
    faction: 'soviet',
    location: 'zarya',
    weaponId: 'ak47',
  },
  {
    name: 'Тест-Спецоружие',
    profession: 'stalker',
    faction: 'soviet',
    location: 'zarya',
    weaponId: 'flare_pistol',
  },
  {
    name: 'Тест-Крафт',
    profession: 'engineer',
    faction: null,
    location: 'zarya',
    weaponId: 'pipe_carbine',
  },
  {
    name: 'Тест-Торговля',
    profession: 'trader',
    faction: null,
    location: 'zarya',
    weaponId: 'ak74',
  },
  {
    name: 'Тест-Броня',
    profession: 'engineer',
    faction: 'soviet',
    location: 'zarya',
    weaponId: 'plasma_pistol',
  },
  {
    name: 'Тест-Фракции',
    profession: 'stalker',
    faction: 'usa',
    location: 'pepel',
    weaponId: 'm4a1',
  },
];

export interface SeededTestCharacter {
  name: string;
  characterId: number;
  created: boolean;
}

export interface SeedTestResult {
  accountId: number;
  login: string;
  password: string;
  characters: SeededTestCharacter[];
}

function accountIdForLogin(db: Database.Database): number | null {
  const row = db
    .prepare('SELECT id FROM accounts WHERE login = ?')
    .get(TEST_ACCOUNT_LOGIN) as { id: number } | undefined;
  return row?.id ?? null;
}

function bestArmorPerSlot(items: Item[], profession: string): Map<string, ArmorItem> {
  const best = new Map<string, ArmorItem>();
  for (const item of items) {
    if (item.type !== 'armor') continue;
    // Profession sets are carried but never auto-equipped on a different path.
    const required = item.requirements.profession;
    if (required !== undefined && required !== profession) continue;
    const slot = item.slot as EquipSlot;
    if (!EQUIP_SLOTS.includes(slot) || slot === 'weapon') continue;
    // `jacket` and `torso` are separate equip slots in the UI and DB, so both
    // can hold a piece at once. Never collapse them: that left the torso empty.
    const score = Object.values(item.armor).reduce((sum, value) => sum + value, 0);
    const current = best.get(slot);
    const currentScore = current
      ? Object.values(current.armor).reduce((sum, value) => sum + value, 0)
      : -1;
    if (score > currentScore) best.set(slot, item);
  }
  return best;
}

function seedInventory(
  db: Database.Database,
  items: Item[],
  equippedWeaponId: string,
  profession: string,
): void {
  const valid = new Set(items.map((item) => item.id));
  // Drop rows left over from removed content (the v0.43 tz_* cleanup); an old
  // save must not keep unknown item ids in the backpack.
  for (const row of getInventory(db)) {
    if (!valid.has(row.itemId)) {
      db.prepare('DELETE FROM inventory WHERE id = ?').run(row.id);
    }
  }
  const equippedArmor = bestArmorPerSlot(items, profession);
  // Test characters carry the whole catalogue. A normal 13-cell duffel would
  // block every new acquisition, so the seed uses the GM pack instead.
  if (items.some((item) => item.id === 'gm_backpack')) {
    db.prepare(
      "UPDATE inventory SET equipped_slot = NULL WHERE character_id = ? AND equipped_slot = 'backpack'",
    ).run(activeCharacterId(db));
  }
  const rows = getInventory(db);
  const byItemId = new Map(rows.map((row) => [row.itemId, row]));
  const equippedSlots = new Set(
    rows
      .map((row) => row.equippedSlot)
      .filter((slot): slot is EquipSlot => slot !== null),
  );

  for (const item of items) {
    let slot: EquipSlot | null = null;
    if (item.type === 'weapon' && item.id === equippedWeaponId) slot = 'weapon';
    if (item.type === 'armor') {
      const armorSlot = item.slot as EquipSlot;
      if (equippedArmor.get(armorSlot)?.id === item.id) slot = armorSlot;
    }
    if (item.type === 'backpack' && item.id === 'gm_backpack') slot = 'backpack';

    const existing = byItemId.get(item.id);
    if (existing) {
      // Repair the state left by the old seed, which collapsed jacket+torso
      // into one slot and never filled the torso. Do not override a choice the
      // tester already made: only fill an empty target slot.
      if (slot !== null && existing.equippedSlot === null && !equippedSlots.has(slot)) {
        db.prepare('UPDATE inventory SET equipped_slot = ? WHERE id = ?').run(
          slot,
          existing.id,
        );
        equippedSlots.add(slot);
      }
      continue;
    }

    // A save seeded with an older data set may already wear a different piece
    // in this slot (the "best" item changed after a rebalance). Inserting a
    // second row with the same equipped slot hits the unique index, so treat
    // an occupied slot as a tester choice and keep that piece equipped.


    // A save seeded with an older data set may already wear a different piece
    // in this slot (the "best" item changed after a rebalance). Inserting a
    // second row with the same equipped slot hits the unique index, so treat
    // an occupied slot as a tester choice and keep that piece equipped.
    if (slot !== null && equippedSlots.has(slot)) slot = null;

    const qty =
      item.type === 'ammo'
        ? ALL_ROUNDS
        : item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack' || item.type === 'throwable'
          ? 1
          : ALL_STACK;
    addItem(
      db,
      item.id,
      qty,
      slot,
      [],
      item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack',
    );
    if (slot !== null) equippedSlots.add(slot);
  }
}

export function seedCharacterRows(
  db: Database.Database,
  data: GameData,
  characterId: number,
  spec: TestCharacterSpec,
): void {
  runWithCharacter(characterId, () => {
    seedInventory(db, data.items.items, spec.weaponId, spec.profession);

    // All skills at maximum: every weapon branch, armor and medicine.
    initSkills(db);
    const setSkill = db.prepare(
      'UPDATE skills SET value = 100, uses = 0 WHERE character_id = ? AND skill_type = ?',
    );
    for (const skillType of SKILL_TYPES) setSkill.run(characterId, skillType);

    // Every perk is pre-taken; points stay at 0 so the perks screen shows a
    // complete tree rather than a half-finished build.
    const takePerk = db.prepare(
      'INSERT OR IGNORE INTO character_perks (character_id, perk_id) VALUES (?, ?)',
    );
    for (const perk of data.perks.perks) takePerk.run(characterId, perk.id);

    // Every recipe is known, including faction and advanced items.
    const learn = db.prepare(
      'INSERT OR IGNORE INTO recipes_known (character_id, recipe_id) VALUES (?, ?)',
    );
    for (const recipe of data.recipes.recipes) learn.run(characterId, recipe.id);

    // Reputation unlocks every faction shop; membership is per test character
    // so the quartermaster quests of all four factions are reachable. Set it
    // instead of adding, so repeated seed runs do not inflate the value.
    for (const faction of ALL_FACTIONS) setReputation(db, faction.id, STANDING_MAX);
    setMembership(db, spec.faction);
  });
}

function createTestCharacter(
  db: Database.Database,
  data: GameData,
  accountId: number,
  spec: TestCharacterSpec,
): number {
  const character = createCharacter(db, {
    name: spec.name,
    accountId,
    startLocationId: spec.location,
    items: data.items.items,
    newGame: true,
    gender: 'male',
  });

  // Level 10 table row plus extra headroom: testers should be able to try the
  // late-game weapons without first grinding the level curve.
  updateCharacter(db, {
    id: character.id,
    level: 10,
    xp: 0,
    str: 30,
    agi: 18,
    int: 30,
    end: 42,
    per: 12,
    intel: 6,
    hp_current: 400,
    hp_max: 400,
    ap_max: 150,
    money: 1_000_000,
    location_id: spec.location,
    perk_points: 0,
    profession: spec.profession,
  });

  seedCharacterRows(db, data, character.id, spec);
  return character.id;
}

/**
 * Creates the disposable tester account and its feature-named characters in
 * the main database. Safe to call again: existing characters are refreshed
 * with missing items/recipes/perks, never deleted.
 */
export function seedTestCharacters(
  db: Database.Database,
  data: GameData,
  options: { reset?: boolean } = {},
): SeedTestResult {
  let accountId = accountIdForLogin(db);
  if (accountId === null) {
    const registered = registerAccount(db, TEST_ACCOUNT_LOGIN, TEST_ACCOUNT_PASSWORD);
    if (!registered.ok) throw new Error(`seed_test_account: ${registered.error}`);
    accountId = registered.account.id;
  }

  const characters: SeededTestCharacter[] = [];
  for (const spec of TEST_CHARACTERS) {
    const existing = db
      .prepare('SELECT id FROM characters WHERE account_id = ? AND name = ?')
      .get(accountId, spec.name) as { id: number } | undefined;

    if (existing && options.reset) deleteCharacter(db, existing.id);
    if (existing && !options.reset) {
      // Refresh a test character created before new items/recipes were added.
      seedCharacterRows(db, data, existing.id, spec);
      characters.push({ name: spec.name, characterId: existing.id, created: false });
      continue;
    }

    const characterId = createTestCharacter(db, data, accountId, spec);
    characters.push({ name: spec.name, characterId, created: true });
  }

  return {
    accountId,
    login: TEST_ACCOUNT_LOGIN,
    password: TEST_ACCOUNT_PASSWORD,
    characters,
  };
}

/** Re-applies inventory/recipes/skills for one existing test character. */
export function refreshTestCharacter(
  db: Database.Database,
  data: GameData,
  characterId: number,
  spec: TestCharacterSpec,
): void {
  seedCharacterRows(db, data, characterId, spec);
}

// Direct CLI: can seed the main database even while the server is running
// (SQLite WAL handles the second writer).
const isCli =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const dbPath = process.env.GAME_DB
    ? path.resolve(process.env.GAME_DB)
    : path.resolve('game.db');
  const db = openDb(dbPath);
  const data = loadGameData(path.resolve('data'));
  const seeded = seedTestCharacters(db, data);
  const created = seeded.characters.filter((character) => character.created);
  console.log(
    `Тестовые персонажи: ${seeded.characters.map((c) => c.name).join(', ')}`,
  );
  console.log(`Логин: ${seeded.login} / ${seeded.password}; создано: ${created.length}`);
  db.close();
}
