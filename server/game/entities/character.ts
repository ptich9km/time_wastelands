// Stage 2: character rules. Starting stats are FIXED — the client never sends them.

import type Database from 'better-sqlite3';
import {
  countCharacters,
  getCharacter as repoGetCharacter,
  insertCharacter,
  type CharacterRow,
} from '../../db/character-repo';
import { addItem } from '../../db/inventory-repo';
import { activeCharacterId, runWithCharacter } from '../../db/context';
import { saveCharacterPortrait } from '../../db/portrait-repo';
import { initSkills } from './skills';
import { decodePortraitDataUrl } from './portrait-image';
import type { Item } from '../../schemas/items';
import type { PerkBonuses } from './perk';
import type { ProfessionBonuses } from './profession';

export type Character = CharacterRow;

// Minimal shape recalcDerivedStats needs; keeps the helper usable for both
// the persisted CharacterRow and the pure LevelableCharacter in formulas.ts.
export interface DerivedStats {
  end: number;
  hp_current: number;
  hp_max: number;
  ap_max: number;
}

// Starting values (TimeZero, 6 stats): 3/3/3/3/0/0
export const START_STATS = {
  str: 3,
  agi: 3,
  int: 3, // intuition
  end: 3, // endurance
  per: 0, // perception
  intel: 0, // intellect
} as const;

// Legacy/test default. Production new characters use `newGame: true`, which
// starts with empty pockets; the arena quest only checks the first fight.
export const START_MONEY = 50;

export const NAME_RE = /^[\p{L}0-9 \-]{2,20}$/u;

export function isValidName(name: unknown): name is string {
  return typeof name === 'string' && NAME_RE.test(name);
}

// v0.4: the player distributes the starting points instead of using a fixed
// build. The budget equals the old reference build (3+3+3+3+0+0 = 12), so the
// default allocation still produces exactly the old character.
export type StatKey = keyof typeof START_STATS;
export type Gender = 'male' | 'female';

export const CREATION_POINTS = 12;
export const CREATION_MIN: Record<StatKey, number> = {
  str: 1,
  agi: 1,
  int: 1,
  end: 1,
  per: 0,
  intel: 0,
};
export const CREATION_MAX = 8;
// v0.12: allocated stats stop at 50. Equipment/perk/set bonuses can still push
// the effective value above this; the cap only limits the free-point pool.
export const STAT_MAX = 50;
export const GENDERS: Gender[] = ['male', 'female'];

// v0.4 portraits: exactly eight sprites from the atlas in import/. The client
// mirrors this list so the picker only offers valid ids; the server rechecks
// both the id and its gender on creation.
export const FEMALE_PORTRAITS = [
  'female_scavenger',
  'female_medic',
  'female_raider',
  'female_spore',
] as const;
export const MALE_PORTRAITS = [
  'male_miner',
  'male_bandit',
  'male_trader',
  'male_wanderer',
] as const;
export const PORTRAIT_IDS = [...FEMALE_PORTRAITS, ...MALE_PORTRAITS] as const;
export type PortraitId = (typeof PORTRAIT_IDS)[number];

const PORTRAITS_BY_GENDER: Record<Gender, readonly string[]> = {
  female: FEMALE_PORTRAITS,
  male: MALE_PORTRAITS,
};

export function isGender(value: unknown): value is Gender {
  return value === 'male' || value === 'female';
}

export function isPortrait(value: unknown): value is PortraitId {
  return typeof value === 'string' && (PORTRAIT_IDS as readonly string[]).includes(value);
}

export function defaultPortrait(gender: Gender): PortraitId {
  return gender === 'female' ? FEMALE_PORTRAITS[0] : MALE_PORTRAITS[3];
}

/** Returns null for an unknown id or a portrait of the opposite gender. */
export function normalizePortrait(value: unknown, gender: Gender): PortraitId | null {
  if (value === undefined || value === null) return defaultPortrait(gender);
  if (!isPortrait(value)) return null;
  return PORTRAITS_BY_GENDER[gender].includes(value) ? value : null;
}

export type StatsResult =
  | { ok: true; stats: Record<StatKey, number> }
  | { ok: false; error: 'invalid_stats' };

/**
 * Validates a starting allocation. Missing input means the reference build;
 * otherwise every stat must be an integer inside its creation range and the
 * total must spend the whole budget.
 */
export function normalizeCreationStats(input: unknown): StatsResult {
  if (input === undefined || input === null) {
    return { ok: true, stats: { ...START_STATS } };
  }
  if (typeof input !== 'object') return { ok: false, error: 'invalid_stats' };
  const source = input as Record<string, unknown>;
  const stats = {} as Record<StatKey, number>;
  let total = 0;
  for (const key of Object.keys(START_STATS) as StatKey[]) {
    const raw = source[key];
    if (typeof raw !== 'number' || !Number.isInteger(raw)) {
      return { ok: false, error: 'invalid_stats' };
    }
    if (raw < CREATION_MIN[key] || raw > CREATION_MAX) {
      return { ok: false, error: 'invalid_stats' };
    }
    stats[key] = raw;
    total += raw;
  }
  if (total !== CREATION_POINTS) return { ok: false, error: 'invalid_stats' };
  return { ok: true, stats };
}

export function calcHpMax(end: number): number {
  return 50 + 5 * end;
}

export function calcApMax(end: number): number {
  return 15 + 2 * end;
}

// v0.2-B1a-fix: hp_max/ap_max are stored in the characters row already
// including perk bonuses, so the UI, the API and the battle see one value.
// hp_current is capped by the new maximum and is never raised here.
// v0.2-B2a: profession flat HP/AP bonuses are added on top of perks.
export function recalcDerivedStats<T extends DerivedStats>(
  character: T,
  perkBonuses: Pick<PerkBonuses, 'maxHpFlat' | 'apFlat'>,
  professionBonuses: Pick<ProfessionBonuses, 'maxHpFlat' | 'apFlat'> = {
    maxHpFlat: 0,
    apFlat: 0,
  },
): T {
  const hpMax =
    calcHpMax(character.end) + perkBonuses.maxHpFlat + professionBonuses.maxHpFlat;
  return {
    ...character,
    hp_max: hpMax,
    ap_max: Math.max(
      15,
      calcApMax(character.end) + perkBonuses.apFlat + professionBonuses.apFlat,
    ),
    hp_current: Math.min(character.hp_current, hpMax),
  };
}

export function getCharacter(db: Database.Database, characterId?: number): Character | null {
  return repoGetCharacter(db, characterId);
}

// Starter kit (stage 4b). Each entry is granted only if the item exists
// in items.json — missing entries are skipped silently.
const STARTER_KIT: Array<{
  itemId: string;
  qty: number;
  slot: 'weapon' | 'jacket' | 'backpack' | null;
}> = [
  { itemId: 'rusty_pipe', qty: 1, slot: 'weapon' },
  { itemId: 'leather_jacket', qty: 1, slot: 'jacket' },
  { itemId: 'duffel_bag', qty: 1, slot: 'backpack' },
  { itemId: 'medkit', qty: 2, slot: null },
];

export function grantStarterKit(
  db: Database.Database,
  items: Item[],
): void {
  const ids = new Set(items.map((i) => i.id));
  for (const entry of STARTER_KIT) {
    if (ids.has(entry.itemId)) {
      addItem(db, entry.itemId, entry.qty, entry.slot, [], entry.slot !== null);
    }
  }
}

// Creates a character with fixed stats. Throws Error('invalid_name') on a bad
// name and Error('character_limit') when the account already owns the maximum.
// The starter kit is granted in the same transaction as character creation.
export const MAX_CHARACTERS_PER_ACCOUNT = 6;

export function createCharacter(
  db: Database.Database,
  input: {
    name: unknown;
    startLocationId: string;
    items?: Item[];
    accountId?: number | null;
    gender?: unknown;
    stats?: unknown;
    portrait?: unknown;
    customPortrait?: unknown;
    // v0.5: production new-game start — naked, no money, no starter kit.
    newGame?: boolean;
  },
): Character {
  if (!isValidName(input.name)) {
    throw new Error('invalid_name');
  }
  const gender: Gender = isGender(input.gender) ? input.gender : 'male';
  if (input.gender !== undefined && !isGender(input.gender)) {
    throw new Error('invalid_gender');
  }
  const allocation = normalizeCreationStats(input.stats);
  if (!allocation.ok) throw new Error('invalid_stats');
  const stats = allocation.stats;
  const portrait = normalizePortrait(input.portrait, gender);
  if (!portrait) throw new Error('invalid_portrait');
  const customPortrait =
    input.customPortrait === undefined || input.customPortrait === null
      ? null
      : decodePortraitDataUrl(input.customPortrait);
  if (input.customPortrait !== undefined && input.customPortrait !== null && !customPortrait) {
    throw new Error('invalid_portrait_image');
  }
  const accountId = input.accountId ?? null;
  if (accountId === null) {
    // Legacy single-player mode: one orphan character, as before v0.4.
    if (countCharacters(db, null) > 0) throw new Error('character_exists');
  } else if (countCharacters(db, accountId) >= MAX_CHARACTERS_PER_ACCOUNT) {
    throw new Error('character_limit');
  }
  const hpMax = calcHpMax(stats.end);
  const base = recalcDerivedStats(
    {
      end: stats.end,
      hp_current: hpMax,
      hp_max: hpMax,
      ap_max: calcApMax(stats.end),
    },
    { maxHpFlat: 0, apFlat: 0 },
  );
  const create = db.transaction(() => {
    const character = insertCharacter(
      db,
      {
        name: input.name as string,
        str: stats.str,
        agi: stats.agi,
        int: stats.int,
        end: stats.end,
        per: stats.per,
        intel: stats.intel,
        hp_current: base.hp_current,
        hp_max: base.hp_max,
        ap_max: base.ap_max,
        money: input.newGame ? 0 : START_MONEY,
        location_id: input.startLocationId,
        gender,
        portrait,
      },
      accountId,
    );
    // v0.8: every new character starts with one unspent perk point. This is a
    // creation grant, not a level-table row; applyLevelUp adds only deltas, so
    // it survives the first level-up.
    db.prepare('UPDATE characters SET perk_points = 1 WHERE id = ?').run(character.id);
    // v0.10: a new character starts the online regeneration clock immediately;
    // the first GET must not treat the creation time as an offline gap.
    db.prepare('UPDATE characters SET last_regen_at = ? WHERE id = ?')
      .run(new Date().toISOString(), character.id);
    // The new row is not "the oldest character" on a multi-character account:
    // bind it for the starter kit and skill inserts.
    return runWithCharacter(character.id, () => {
      if (input.items && !input.newGame) {
        grantStarterKit(db, input.items);
      }
      // New-game characters must not be "repaired" by the legacy backfill on
      // the next server start; mark the one-time kit as handled.
      if (input.newGame) {
        db.prepare(
          "INSERT OR REPLACE INTO meta (key, value) VALUES ('starter_kit_granted', '1')",
        ).run();
      }
      // v0.2-B3: 7 skill rows (5 weapon skills + armor + medicine), all 0/0.
      initSkills(db);
      if (customPortrait) saveCharacterPortrait(db, character.id, customPortrait);
      // Re-read the row so has_custom_portrait reflects the inserted BLOB.
      return repoGetCharacter(db, character.id)!;
    });
  });
  return create();
}

// One-time backfill for characters created before stage 4b:
// if a character exists and the inventory is empty, grant the starter kit
// once and mark it in meta.
export function backfillStarterKit(
  db: Database.Database,
  items: Item[],
): boolean {
  const granted = db
    .prepare("SELECT value FROM meta WHERE key = 'starter_kit_granted'")
    .get() as { value: string } | undefined;
  if (granted) return false;
  const character = repoGetCharacter(db);
  if (!character) return false;
  const count = db
    .prepare('SELECT COUNT(*) AS c FROM inventory WHERE character_id = ?')
    .get(character.id) as { c: number };
  if (count.c > 0) {
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('starter_kit_granted', '1')").run();
    return false;
  }
  const run = db.transaction(() => {
    grantStarterKit(db, items);
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('starter_kit_granted', '1')").run();
  });
  run();
  return true;
}
