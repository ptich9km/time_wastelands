// v0.6: enlistment-office missions — application, run progression, completion
// and failure. No combat logic lives here: the API starts a normal battle for
// the current room and battle sync advances (or fails) the run.
//
// A run is tied to the character, not to the office: the fee is paid once on
// acceptance, the kit is granted immediately, and leaving an operation is only
// possible between battles. Perk points are paid once per mission forever;
// money, items and reputation are paid on every completion.

import type Database from 'better-sqlite3';
import type { Character } from './character';
import { getCharacter } from './character';
import { updateCharacter } from '../../db/character-repo';
import { activeCharacterId } from '../../db/context';
import { addItem, getEquipped } from '../../db/inventory-repo';
import { addReputation } from '../../db/faction-repo';
import type { Mission, MissionReward } from '../../schemas/missions';
import type { Item } from '../../schemas/items';
import { rollMilitaryQuality } from '../items/quality';
import { canFitEntries } from '../items/capacity';
import { isUniqueItem } from '../items/unique';
import { getActiveRun } from './dungeon';
import { getActiveBattleForParticipant } from '../../db/battle-repo';
import { addMissionTokens } from './mission-currency';
import { FACTIONS } from '../../data/factions';
import { applyLevelUp, xpToNextLevel } from '../battle/formulas';
import type { LevelTable } from '../../schemas/level_table';
import type { XpConfig } from '../../schemas/battle_config';
import type { PerkBonuses } from './perk';
import type { ProfessionBonuses } from './profession';

/**
 * Band-based mission XP. Missions used to pay none, so an overleveled player
 * farmed them only for the scaled mobs. The reward grows with the band and
 * fades when a high-level character repeats a low-band operation.
 */
export function missionXpReward(
  mission: Pick<Mission, 'minLevel' | 'maxLevel' | 'rooms' | 'rewards'>,
  characterLevel = mission.minLevel,
): number {
  const base =
    mission.rewards.xp && mission.rewards.xp > 0
      ? mission.rewards.xp
      : mission.rooms.length * (50 + mission.minLevel * 30);
  const overshoot = Math.max(0, characterLevel - mission.maxLevel);
  if (overshoot <= 0) return base;
  return Math.max(1, Math.round(base / (1 + overshoot)));
}

/** Money scales gently with the band overshoot so scaled fights still pay. */
export function missionMoneyReward(
  mission: Pick<Mission, 'maxLevel' | 'rewards'>,
  characterLevel = mission.maxLevel,
): number {
  const overshoot = Math.max(0, characterLevel - mission.maxLevel);
  if (overshoot <= 0) return mission.rewards.money;
  const mult = 1 + Math.min(1, overshoot * 0.1);
  return Math.round(mission.rewards.money * mult);
}

export type MissionRunStatus = 'active' | 'completed' | 'failed';

export interface MissionRun {
  id: number;
  missionId: string;
  currentRoom: number;
  status: MissionRunStatus;
  startedAt: string;
  finishedAt: string | null;
}

export type MissionError =
  | 'not_found'
  | 'level'
  | 'profession'
  | 'rank'
  | 'cooldown'
  | 'not_in_location'
  | 'active_battle'
  | 'already_in_mission'
  | 'active_dungeon_run'
  | 'no_fee'
  | 'no_weapon'
  | 'no_active_run'
  | 'not_active'
  | 'no_character'
  | 'inventory_full'
  | 'needs_backpack';

interface RunRow {
  id: number;
  mission_id: string;
  current_room: number;
  status: MissionRunStatus;
  started_at: string;
  finished_at: string | null;
}

function rowToRun(row: RunRow): MissionRun {
  return {
    id: row.id,
    missionId: row.mission_id,
    currentRoom: row.current_room,
    status: row.status,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

const RUN_COLUMNS =
  'id, mission_id, current_room, status, started_at, finished_at';

export function getMission(missionId: string, missions: Mission[]): Mission | null {
  return missions.find((mission) => mission.id === missionId) ?? null;
}

export function getMissionRunById(
  db: Database.Database,
  id: number,
): MissionRun | null {
  const row = db
    .prepare(`SELECT ${RUN_COLUMNS} FROM mission_runs WHERE id = ?`)
    .get(id) as RunRow | undefined;
  return row ? rowToRun(row) : null;
}

export function getActiveMissionRun(db: Database.Database): MissionRun | null {
  const row = db
    .prepare(
      `SELECT ${RUN_COLUMNS} FROM mission_runs
       WHERE character_id = ? AND status = 'active'
       ORDER BY id DESC LIMIT 1`,
    )
    .get(activeCharacterId(db)) as RunRow | undefined;
  return row ? rowToRun(row) : null;
}

/** Newest run of any status, for the result state of the mission screen. */
export function getLatestMissionRun(db: Database.Database): MissionRun | null {
  const row = db
    .prepare(
      `SELECT ${RUN_COLUMNS} FROM mission_runs
       WHERE character_id = ? ORDER BY id DESC LIMIT 1`,
    )
    .get(activeCharacterId(db)) as RunRow | undefined;
  return row ? rowToRun(row) : null;
}

export function getMissionCompletions(db: Database.Database): Map<string, number> {
  const rows = db
    .prepare(
      'SELECT mission_id, completions FROM character_missions WHERE character_id = ?',
    )
    .all(activeCharacterId(db)) as { mission_id: string; completions: number }[];
  return new Map(rows.map((row) => [row.mission_id, row.completions]));
}

export function hasCompletedMission(
  db: Database.Database,
  missionId: string,
): boolean {
  const row = db
    .prepare(
      'SELECT 1 AS done FROM character_missions WHERE character_id = ? AND mission_id = ?',
    )
    .get(activeCharacterId(db), missionId) as { done: number } | undefined;
  return row !== undefined;
}

/** v1.38: a completed operation cools down before the same mission can be taken again. */
export const MISSION_COOLDOWN_MS = 2 * 60 * 60_000;

function missionCooldownUntil(
  db: Database.Database,
  missionId: string,
  now = Date.now(),
): string | null {
  const row = db
    .prepare(
      `SELECT last_completed_at FROM character_missions
       WHERE character_id = ? AND mission_id = ?`,
    )
    .get(activeCharacterId(db), missionId) as
    | { last_completed_at: string | null }
    | undefined;
  if (!row?.last_completed_at) return null;
  const completedAt = Date.parse(row.last_completed_at);
  if (!Number.isFinite(completedAt)) return null;
  const readyAt = completedAt + MISSION_COOLDOWN_MS;
  return readyAt > now ? new Date(readyAt).toISOString() : null;
}

export function getMissionCooldownUntil(
  db: Database.Database,
  missionId: string,
  now = Date.now(),
): string | null {
  return missionCooldownUntil(db, missionId, now);
}

export type AcceptCheck = { ok: true } | { ok: false; error: MissionError };

export function canAcceptMission(
  db: Database.Database,
  character: Character,
  mission: Mission,
  militaryRank = 0,
  now = Date.now(),
): AcceptCheck {
  if (character.location_id !== mission.officeLocationId) {
    return { ok: false, error: 'not_in_location' };
  }
  // v1.35: overleveled characters may keep running lower-band operations to
  // earn the missing military rank for the next band. Only being below the
  // minimum level locks a mission by level; with maxLevel locked too, a level-4
  // private with fewer than 3 completions could not take 1-3 (too high) or 4-6
  // (minRank 2) and the mission ladder deadlocked.
  if (character.level < mission.minLevel) {
    return { ok: false, error: 'level' };
  }
  if (mission.profession && character.profession !== mission.profession) {
    return { ok: false, error: 'profession' };
  }
  if (mission.minRank > 0 && militaryRank < mission.minRank) {
    return { ok: false, error: 'rank' };
  }
  // v1.38: two-hour cooldown per mission after a completed run.
  if (missionCooldownUntil(db, mission.id, now)) {
    return { ok: false, error: 'cooldown' };
  }
  if (getActiveMissionRun(db)) {
    return { ok: false, error: 'already_in_mission' };
  }
  if (getActiveRun(db)) {
    return { ok: false, error: 'active_dungeon_run' };
  }
  if (getActiveBattleForParticipant(db, character.id)) {
    return { ok: false, error: 'active_battle' };
  }
  if (character.money < mission.fee) {
    return { ok: false, error: 'no_fee' };
  }
  // A mission is a real fight: an armed character only, like the Arena.
  if (!getEquipped(db).some((entry) => entry.slot === 'weapon')) {
    return { ok: false, error: 'no_weapon' };
  }
  return { ok: true };
}

export type AcceptMissionResult =
  | { ok: true; run: MissionRun }
  | { ok: false; error: MissionError };

/**
 * Pays the fee, issues the kit and opens the run in one transaction, so a
 * failed insert cannot consume tags without creating a contract.
 */
export function acceptMission(
  db: Database.Database,
  character: Character,
  mission: Mission,
  militaryRank = 0,
  items: Item[] = [],
): AcceptMissionResult {
  return db.transaction((): AcceptMissionResult => {
    // Re-read inside the transaction: a caller may hold a stale Character
    // object after a previous completion (the repeated-mission loop).
    const current = getCharacter(db, character.id);
    if (!current) return { ok: false, error: 'no_character' };
    const check = canAcceptMission(db, current, mission, militaryRank);
    if (!check.ok) return check;
    const fit = canFitEntries(db, mission.kit, items);
    if (!fit.ok) return { ok: false, error: fit.error };
    if (mission.fee > 0) {
      updateCharacter(db, { id: current.id, money: current.money - mission.fee });
    }
    for (const entry of mission.kit) {
      const def = items.find((item) => item.id === entry.itemId);
      addItem(db, entry.itemId, entry.qty, null, [], isUniqueItem(def));
    }
    const info = db
      .prepare(
        `INSERT INTO mission_runs (character_id, mission_id, current_room, status)
         VALUES (?, ?, 0, 'active')`,
      )
      .run(current.id, mission.id);
    const run = getMissionRunById(db, Number(info.lastInsertRowid));
    if (!run) return { ok: false, error: 'not_found' };
    return { ok: true, run };
  })();
}

export interface MissionCompletion {
  first: boolean;
  money: number;
  xp: number;
  tokens: number;
  reputation: number;
  /** v0.65: serving one faction cools the others down. */
  reputationChanges: Array<{ factionId: string; amount: number }>;
  perkPoints: number;
  items: MissionReward['items'];
  overflow?: MissionReward['items'];
}

/**
 * v0.65: a completed operation is a political act, not a private job. The
 * employer gains reputation; its declared enemy loses the full reward, its ally
 * half, and the remaining territorial faction a quarter. Ranks replace, they do
 * not stack, so this reads the same `contract.targetFactionId` the patrols use.
 */
export function missionReputationChanges(
  mission: Mission,
  reward: number,
): Array<{ factionId: string; amount: number }> {
  if (reward <= 0) return [];
  const own = FACTIONS.find((faction) => faction.id === mission.factionId);
  if (!own) return [{ factionId: mission.factionId, amount: reward }];
  const enemyId = own.contract.targetFactionId;
  const allyId = own.allyId;
  const other = FACTIONS.find(
    (faction) => faction.id !== own.id && faction.id !== enemyId && faction.id !== allyId,
  );
  const changes: Array<{ factionId: string; amount: number }> = [
    { factionId: own.id, amount: reward },
    { factionId: enemyId, amount: -reward },
    { factionId: allyId, amount: -Math.ceil(reward / 2) },
  ];
  if (other) changes.push({ factionId: other.id, amount: -Math.ceil(reward / 4) });
  return changes;
}

export type CompleteMissionResult =
  | { ok: true; run: MissionRun; rewards: MissionCompletion }
  | { ok: false; error: MissionError };

const SMART_SPECIAL_TYPES = new Set(['weapon', 'armor', 'backpack', 'recipe']);

/**
 * v1.41 smart mission loot: consumables/ammo are granted as listed, but at
 * most ONE major reward (weapon, armor, backpack or one-use blueprint) drops
 * per completion. Profession-locked blueprints are filtered to the character's
 * profession; the chosen major reward rotates with completion count so repeat
 * runs still collect the other items from the mission's pool without dumping
 * the whole pool at once.
 */
export function missionSmartRewardEntries(
  mission: Pick<Mission, 'rewards'>,
  character: Pick<Character, 'profession'>,
  completedBefore: number,
  items: Item[],
): MissionReward['items'] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const minor: MissionReward['items'] = [];
  const special: MissionReward['items'] = [];
  for (const entry of mission.rewards.items) {
    const def = byId.get(entry.itemId);
    if (!def || !SMART_SPECIAL_TYPES.has(def.type)) {
      minor.push(entry);
      continue;
    }
    const requiredProfession = def.requirements?.profession;
    if (requiredProfession && requiredProfession !== character.profession) continue;
    special.push(entry);
  }
  if (special.length === 0) return minor;
  const index = Math.abs(Math.floor(completedBefore)) % special.length;
  return [...minor, special[index]!];
}

export function isSmartSpecialItem(
  itemId: string,
  items: Item[],
): boolean {
  const def = items.find((item) => item.id === itemId);
  return Boolean(def && SMART_SPECIAL_TYPES.has(def.type));
}

function markRun(
  db: Database.Database,
  runId: number,
  status: 'completed' | 'failed',
): MissionRun | null {
  db.prepare(
    `UPDATE mission_runs SET status = ?, finished_at = ?
     WHERE id = ? AND status = 'active'`,
  ).run(status, new Date().toISOString(), runId);
  return getMissionRunById(db, runId);
}

/**
 * Pays the mission out once. Money, reputation, items and completions repeat;
 * perk points are paid only on the first completion of the mission.
 */
export interface MissionProgression {
  levelTable?: LevelTable;
  xpConfig?: XpConfig;
  perkBonuses?: Partial<PerkBonuses>;
  professionBonuses?: Partial<ProfessionBonuses>;
}

export function completeMission(
  db: Database.Database,
  mission: Mission,
  run: MissionRun,
  militaryRank = 0,
  items: Item[] = [],
  progression: MissionProgression = {},
): CompleteMissionResult {
  return db.transaction((): CompleteMissionResult => {
    const fresh = getMissionRunById(db, run.id);
    if (!fresh || fresh.status !== 'active') return { ok: false, error: 'not_active' };
    const character = getCharacter(db);
    if (!character) return { ok: false, error: 'no_character' };

    const first = !hasCompletedMission(db, mission.id);
    const perkPoints = first ? mission.rewards.perkPoints : 0;
    const money = missionMoneyReward(mission, character.level);
    const missionXp = missionXpReward(mission, character.level);
    const maxLevel = progression.levelTable
      ? Math.max(...progression.levelTable.levels.map((row) => row.level))
      : 22;
    let payoutXp = missionXp;
    let bonusMoney = 0;
    let newXp = character.xp;
    let levelable = {
      str: character.str,
      agi: character.agi,
      int: character.int,
      end: character.end,
      per: character.per,
      intel: character.intel,
      hp: character.hp_current,
      hpMax: character.hp_max,
      apMax: character.ap_max,
      level: character.level,
      perkPoints: character.perk_points + perkPoints,
      statPoints: character.stat_points,
    };
    if (character.level >= maxLevel) {
      payoutXp = 0;
      bonusMoney = Math.floor(missionXp / 10);
    } else if (progression.levelTable && progression.xpConfig) {
      newXp += missionXp;
      while (
        levelable.level < maxLevel &&
        newXp >= xpToNextLevel({
          level: levelable.level,
          config: progression.xpConfig,
          levelTable: progression.levelTable,
        })
      ) {
        const need = xpToNextLevel({
          level: levelable.level,
          config: progression.xpConfig,
          levelTable: progression.levelTable,
        });
        const up = applyLevelUp({
          character: levelable,
          newLevel: levelable.level + 1,
          levelTable: progression.levelTable,
          perkBonuses: progression.perkBonuses,
          professionBonuses: progression.professionBonuses,
        });
        if (!up.leveled) break;
        levelable = up.character;
        newXp -= need;
      }
    } else {
      newXp += missionXp;
    }

    if (money > 0 || bonusMoney > 0 || payoutXp > 0 || levelable.level > character.level) {
      updateCharacter(db, {
        id: character.id,
        money: character.money + money + bonusMoney,
        xp: newXp,
        level: levelable.level,
        str: levelable.str,
        agi: levelable.agi,
        int: levelable.int,
        end: levelable.end,
        per: levelable.per,
        intel: levelable.intel,
        hp_current: levelable.level > character.level ? levelable.hpMax : character.hp_current,
        hp_max: levelable.hpMax,
        ap_max: levelable.apMax,
        perk_points: levelable.perkPoints,
        stat_points: levelable.statPoints,
      });
    }
    if (mission.rewards.tokens > 0) {
      addMissionTokens(db, mission.rewards.tokens);
    }
    if (mission.rewards.reputation > 0) {
      for (const change of missionReputationChanges(mission, mission.rewards.reputation)) {
        addReputation(db, change.factionId, change.amount);
      }
    }
    const completions = getMissionCompletions(db);
    const completedBefore = completions.get(mission.id) ?? 0;
    const plannedEntries = missionSmartRewardEntries(
      mission,
      character,
      completedBefore,
      items,
    );
    const granted: MissionReward['items'] = [];
    const overflow: MissionReward['items'] = [];
    for (const entry of plannedEntries) {
      const fit = canFitEntries(db, [entry], items);
      if (!fit.ok) {
        overflow.push(entry);
        continue;
      }
      const item = items.find((candidate) => candidate.id === entry.itemId);
      const unique = item?.type === 'weapon' || item?.type === 'armor' || item?.type === 'backpack';
      addItem(
        db,
        entry.itemId,
        entry.qty,
        null,
        [],
        unique,
        item?.type === 'armor' || item?.type === 'backpack'
          ? rollMilitaryQuality(militaryRank)
          : 'common',
      );
      granted.push(entry);
    }

    const now = new Date().toISOString();
    if (first) {
      db.prepare(
        `INSERT INTO character_missions
           (character_id, mission_id, completions, first_completed_at, last_completed_at)
         VALUES (?, ?, 1, ?, ?)`,
      ).run(activeCharacterId(db), mission.id, now, now);
    } else {
      db.prepare(
        `UPDATE character_missions
         SET completions = completions + 1, last_completed_at = ?
         WHERE character_id = ? AND mission_id = ?`,
      ).run(now, activeCharacterId(db), mission.id);
    }

    const updated = markRun(db, fresh.id, 'completed');
    if (!updated) return { ok: false, error: 'not_active' };
    return {
      ok: true,
      run: updated,
      rewards: {
        first,
        money,
        xp: payoutXp,
        tokens: mission.rewards.tokens,
        reputation: mission.rewards.reputation,
        reputationChanges: missionReputationChanges(mission, mission.rewards.reputation),
        perkPoints,
        items: granted,
        ...(overflow.length > 0 ? { overflow } : {}),
      },
    };
  })();
}

/** Closes an active run as failed (defeat, flight or explicit exit). */
/** v0.54: advance the visible room when a wave is spawned. */
export function setMissionRunRoom(
  db: Database.Database,
  runId: number,
  room: number,
): void {
  db.prepare('UPDATE mission_runs SET current_room = ? WHERE id = ?').run(room, runId);
}

export function failMissionRun(
  db: Database.Database,
  runId: number,
): MissionRun | null {
  return markRun(db, runId, 'failed');
}

/** Fails the character's current mission run, if any. */
export function failActiveMissionRun(db: Database.Database): MissionRun | null {
  const run = getActiveMissionRun(db);
  if (!run) return null;
  return failMissionRun(db, run.id);
}
