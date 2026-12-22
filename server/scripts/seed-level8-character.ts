// v1.72: a ready level-8 tester for the roles/siege/launcher update.
//
// Unlike `seed-test-character.ts` (level 10 with god stats and million tags),
// this seed builds a legal level-8 build so the new rules (ambush level gate,
// city siege, international launchers, 4-hex grenades, 3-hex molotov) are
// exercised against real numbers: 12 creation points plus 6 per level, the
// reference stat line for level 8, faction-neutral, and gear the character can
// actually equip at level 8.
//
//   SEED_LEVEL8_CHARACTER=1 start-game.sh
//   or: node --import tsx server/scripts/seed-level8-character.ts
//
// Idempotent: an existing character is refreshed, never deleted.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type Database from 'better-sqlite3';
import { openDb } from '../db';
import { loadGameData } from '../schemas/loader';
import { registerAccount } from '../auth/accounts';
import { createCharacter } from '../game/entities/character';
import { updateCharacter } from '../db/character-repo';
import { activeCharacterId, runWithCharacter } from '../db/context';
import { addItem, EQUIP_SLOTS, getInventory, type EquipSlot } from '../db/inventory-repo';
import { initSkills } from '../game/entities/skills';
import { setReputation } from '../db/faction-repo';
import { ALL_FACTIONS } from '../game/entities/faction';
import type { GameData } from '../schemas/loader';
import type { Item } from '../schemas/items';

export const LEVEL8_LOGIN = 'tester8';
export const LEVEL8_PASSWORD = 'tester8';
export const LEVEL8_NAME = 'Тест-Уровень8';
export const LEVEL8_LOCATION = 'zarya';
export const LEVEL8_PROFESSION = 'stalker';

// Reference stat line for level 8 (data/level_table.json) — a legal build:
// the base CREATION_POINTS (12) plus STAT_POINTS_PER_LEVEL * (8 - 1) = 54
// points already spent, zero left over.
const LEVEL8_STATS = { str: 18, agi: 11, int: 11, end: 30, per: 14, intel: 10 };
const LEVEL8_KIT = {
  weapon: 'ak47',
  launcher: 'rpg_inter',
  throwables: ['grenade_f1', 'molotov'],
  ammo: ['ammo_medium', 'ammo_rocket'],
  backpack: 'duffel_bag',
};

export interface SeededLevel8 {
  accountId: number;
  login: string;
  password: string;
  characterId: number;
  created: boolean;
}

/**
 * Level-8 armour: prefer the complete `smith` set (level 7, five pieces) so a
 * tester sees set bonuses, and fall back to the best equippable piece per slot.
 * `combat_helmet` / `reinforced_pants` stay in the backpack as known outliers.
 */
function level8Armor(data: GameData): Map<string, Item> {
  const best = new Map<string, Item>();
  const armorScore = (item: Item): number =>
    item.type === 'armor'
      ? Object.values(item.armor).reduce((sum, value) => sum + value, 0)
      : -1;
  const smithPieces = data.items.items.filter(
    (item): item is Extract<Item, { type: 'armor' }> =>
      item.type === 'armor' &&
      item.setId === 'smith' &&
      (item.requirements?.level ?? 1) <= 8,
  );
  if (smithPieces.length >= 3) {
    for (const item of smithPieces) {
      const slot = item.slot as EquipSlot;
      if (!EQUIP_SLOTS.includes(slot) || slot === 'weapon') continue;
      best.set(slot, item);
    }
  }
  for (const item of data.items.items) {
    if (item.type !== 'armor') continue;
    if ((item.requirements?.level ?? 1) > 8) continue;
    if (item.requirements?.profession) continue;
    const slot = item.slot as EquipSlot;
    if (!EQUIP_SLOTS.includes(slot) || slot === 'weapon') continue;
    if (best.has(slot)) continue;
    const score = armorScore(item);
    const current = best.get(slot);
    const currentScore = current ? armorScore(current) : -1;
    if (score > currentScore) best.set(slot, item);
  }
  return best;
}

function seedLevel8Inventory(
  db: Database.Database,
  data: GameData,
): void {
  const armor = level8Armor(data);
  const byId = new Map(data.items.items.map((item) => [item.id, item]));

  /** @param {string} itemId @param {EquipSlot | null} slot @param {number} qty */
  const give = (itemId: string, slot: EquipSlot | null, qty = 1): void => {
    const item = byId.get(itemId);
    if (!item) return;
    const unique =
      item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack';
    addItem(db, itemId, qty, slot, [], unique);
  };

  // Drop stale rows from removed content so an old save does not keep ghosts.
  const valid = new Set(data.items.items.map((item) => item.id));
  for (const row of getInventory(db)) {
    if (!valid.has(row.itemId)) db.prepare('DELETE FROM inventory WHERE id = ?').run(row.id);
  }
  const equipped = new Set(
    getInventory(db)
      .map((row) => row.equippedSlot)
      .filter((slot): slot is EquipSlot => slot !== null),
  );
  const takeSlot = (slot: EquipSlot): EquipSlot | null => (equipped.has(slot) ? null : slot);
  const equip = (slot: EquipSlot): void => {
    equipped.add(slot);
  };

  const alreadyHas = (itemId: string): boolean => getInventory(db).some((row) => row.itemId === itemId);

  if (!alreadyHas(LEVEL8_KIT.weapon)) {
    const slot = takeSlot('weapon');
    give(LEVEL8_KIT.weapon, slot);
    if (slot) equip(slot);
  }
  for (const [slotName, item] of armor) {
    if (alreadyHas(item.id)) continue;
    const slot = takeSlot(slotName as EquipSlot);
    give(item.id, slot);
    if (slot) equip(slot);
  }
  if (!alreadyHas(LEVEL8_KIT.backpack)) {
    const slot = takeSlot('backpack');
    give(LEVEL8_KIT.backpack, slot);
    if (slot) equip(slot);
  }
  // Spare gear and the v1.72 test props: launcher (uncrafted), grenades with
  // the new 4-hex range and the 3-hex molotov, plus matching ammo.
  for (const itemId of [LEVEL8_KIT.launcher, ...LEVEL8_KIT.throwables]) {
    if (!alreadyHas(itemId)) give(itemId, null);
  }
  for (const ammoId of LEVEL8_KIT.ammo) {
    if (!alreadyHas(ammoId)) give(ammoId, null, 30);
  }
  // A few medkits and a spare bandage keep a long siege test survivable.
  if (!alreadyHas('medkit')) give('medkit', null, 5);
  if (!alreadyHas('bandage')) give('bandage', null, 5);
}

export function seedLevel8Character(
  db: Database.Database,
  data: GameData,
): SeededLevel8 {
  let accountRow = db
    .prepare('SELECT id FROM accounts WHERE login = ?')
    .get(LEVEL8_LOGIN) as { id: number } | undefined;
  if (!accountRow) {
    const registered = registerAccount(db, LEVEL8_LOGIN, LEVEL8_PASSWORD);
    if (!registered.ok) throw new Error(`seed_level8: ${registered.error}`);
    accountRow = { id: registered.account.id };
  }
  const accountId = accountRow.id;

  let character = db
    .prepare('SELECT id FROM characters WHERE account_id = ? AND name = ?')
    .get(accountId, LEVEL8_NAME) as { id: number } | undefined;
  let created = false;
  if (!character) {
    const made = createCharacter(db, {
      name: LEVEL8_NAME,
      accountId,
      startLocationId: LEVEL8_LOCATION,
      items: data.items.items,
      newGame: true,
      gender: 'female',
    });
    character = { id: made.id };
    created = true;
  }
  const characterId = character.id;

  updateCharacter(db, {
    id: characterId,
    level: 8,
    xp: 0,
    ...LEVEL8_STATS,
    // Derived stats match the derived formulas for END 30: HP 50 + 5*30,
    // AP 15 + 2*30. Keep them in sync or the battle sheet lies.
    hp_max: 50 + 5 * LEVEL8_STATS.end,
    hp_current: 50 + 5 * LEVEL8_STATS.end,
    ap_max: 15 + 2 * LEVEL8_STATS.end,
    money: 5000,
    location_id: LEVEL8_LOCATION,
    profession: LEVEL8_PROFESSION,
    faction_id: null,
    // The build spent every free point: 12 + 6*(8-1) = 54.
    stat_points: 0,
    perk_points: 2,
  });

  runWithCharacter(characterId, () => {
    seedLevel8Inventory(db, data);
    initSkills(db);
    const setSkill = db.prepare(
      'UPDATE skills SET value = 40, uses = 0 WHERE character_id = ? AND skill_type = ?',
    );
    for (const skillType of ['light', 'medium', 'heavy', 'sniper', 'melee', 'armor', 'medicine']) {
      setSkill.run(characterId, skillType);
    }
    // Neutral standing with all factions keeps the ambush rules testable: a
    // fresh character should not be jumped by every patrol on day one.
    for (const faction of ALL_FACTIONS) setReputation(db, faction.id, 0);
  });

  return {
    accountId,
    login: LEVEL8_LOGIN,
    password: LEVEL8_PASSWORD,
    characterId,
    created,
  };
}

// CLI: writes the level-8 character to GAME_DB (default ./game.db).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const data = loadGameData(path.join(root, 'data'));
  const db = openDb(process.env.GAME_DB ?? path.join(root, 'game.db'));
  try {
    const result = seedLevel8Character(db, data);
    console.log(
      `level8: ${result.login} / ${result.password} · ${LEVEL8_NAME} id=${result.characterId} · ` +
        `${result.created ? 'created' : 'refreshed'}`,
    );
    console.log('location:', LEVEL8_LOCATION, '| profession:', LEVEL8_PROFESSION);
    console.log('kit:', Object.values(LEVEL8_KIT).flat().join(', '));
    void activeCharacterId;
  } finally {
    db.close();
  }
}
