// v0.2-C1a: quest framework — availability, starting, objective progress,
// claiming rewards and the progress hooks used by battles, inventory, travel
// and NPC dialogue. Hooks never throw: a quest bug must not break the caller.

import type Database from 'better-sqlite3';
import type { Character } from './character';
import { getCharacter } from './character';
import { updateCharacter } from '../../db/character-repo';
import { addItem, consumeItem, getEquipped, getInventory } from '../../db/inventory-repo';
import { canFitEntries } from '../items/capacity';
import { activeCharacterId } from '../../db/context';
import { addReputation } from '../../db/faction-repo';
import { insertKnownRecipe } from '../../db/craft-repo';
import { applyLevelUp, xpToNextLevel } from '../battle/formulas';
import { psiMaxFor } from './psi';
import type { Item } from '../../schemas/items';
import type { LevelTable } from '../../schemas/level_table';
import type { XpConfig } from '../../schemas/battle_config';
import type {
  Quest,
  QuestObjective,
  QuestObjectiveType,
  QuestRewards,
} from '../../schemas/quests';
import { FACTIONS } from '../../data/factions';

export type QuestStatus = 'active' | 'completed' | 'turned_in';
export type QuestAvailabilityStatus = 'available' | 'active' | 'completed' | 'turned_in';

export interface CharacterQuest {
  questId: string;
  status: QuestStatus;
  progress: Record<number, number>;
  // v0.26: the choice picked when the quest was accepted, if the quest branches.
  choiceId: string | null;
  startedAt: string;
  completedAt: string | null;
  turnedInAt: string | null;
}

export type QuestUnavailableReason =
  | 'level'
  | 'previous'
  | 'already_taken'
  | 'already_completed'
  | 'faction';

export interface AvailableQuest {
  quest: Quest;
  status: QuestAvailabilityStatus;
  progress: Record<number, number>;
  canStart: boolean;
  reason?: QuestUnavailableReason;
  // v0.26: the option picked on accept, when the quest branches.
  choiceId?: string | null;
}

export type StartQuestError =
  | 'not_found'
  | 'already_taken'
  | 'requirements'
  | 'faction'
  | 'unavailable'
  | 'choice_required'
  | 'invalid_choice'
  | 'other_chain';
export type StartQuestResult = { ok: true } | { ok: false; error: StartQuestError };

export interface StartQuestOptions {
  // v0.26: required when the quest declares a `choice`.
  choiceId?: string;
  // v1.49: lets an interlude card start an interlude-only quest.
  fromInterlude?: boolean;
}

import type { WorldFile } from '../../schemas/world';
import { recordCityCivicContribution, type CityContributionResult } from '../world/city-prosperity';

export interface QuestClaimDeps {
  levelTable?: LevelTable;
  xpConfig?: XpConfig;
  perkBonuses?: { maxHpFlat?: number; apFlat?: number };
  professionBonuses?: { maxHpFlat?: number; apFlat?: number };
  // v0.5: item definitions let claimQuest grant weapons/armor as unique rows.
  items?: Item[];
  // v0.89: city prosperity hook: NPC locations and the world file.
  world?: WorldFile;
  npcs?: Array<{ id: string; locationId: string }>;
}

export interface QuestClaimRewards extends QuestRewards {
  levelUp: boolean;
  newLevel?: number;
  // v1.21: hand-in fetch items removed on turn-in, for the client report.
  consumed?: Array<{ itemId: string; qty: number }>;
}

export type ClaimQuestError =
  | 'not_found'
  | 'not_completed'
  | 'faction'
  | 'inventory_full'
  | 'needs_backpack';
export type ClaimQuestResult =
  | { ok: true; rewards: QuestClaimRewards; city?: CityContributionResult | null }
  | { ok: false; error: ClaimQuestError };

/** Internal rollback signal: returns a clean error after the transaction undoes writes. */
class ClaimAbort extends Error {
  readonly error: ClaimQuestError;

  constructor(error: ClaimQuestError) {
    super(error);
    this.error = error;
  }
}

const STAT_KEYS = ['str', 'agi', 'int', 'end', 'per', 'intel'] as const;
interface QuestRow {
  quest_id: string;
  status: QuestStatus;
  progress_json: string;
  choice_id: string | null;
  started_at: string;
  completed_at: string | null;
  turned_in_at: string | null;
}

export function getQuest(questId: string, quests: Quest[]): Quest | null {
  return quests.find((quest) => quest.id === questId) ?? null;
}

/** The option picked for a branching quest, or null. */
export function questChoiceOption(quest: Quest, choiceId: string | null | undefined) {
  if (!quest.choice || !choiceId) return null;
  return quest.choice.options.find((option) => option.id === choiceId) ?? null;
}

/**
 * Objectives with the chosen option's overrides applied. A branching quest can
 * point its first `fetch` objective at the picked item ("craft the weapon you
 * chose"), so every reader must resolve through this helper, not
 * `quest.objectives`.
 */
export function resolvedObjectives(
  quest: Quest,
  choiceId?: string | null,
): QuestObjective[] {
  const option = questChoiceOption(quest, choiceId);
  if (!option?.objectiveTargetId) return quest.objectives;
  let applied = false;
  return quest.objectives.map((objective) => {
    if (applied || objective.type !== 'fetch') return objective;
    applied = true;
    return {
      ...objective,
      targetId: option.objectiveTargetId!,
      ...(option.objectiveDescriptionKey
        ? { descriptionKey: option.objectiveDescriptionKey }
        : {}),
    };
  });
}

function parseProgress(json: string): Record<number, number> {
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    const result: Record<number, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const index = Number(key);
      if (Number.isInteger(index) && typeof value === 'number') {
        result[index] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function getCharacterQuests(db: Database.Database): CharacterQuest[] {
  const rows = db
    .prepare(
      `SELECT quest_id, status, progress_json, choice_id, started_at, completed_at, turned_in_at
       FROM character_quests WHERE character_id = ? ORDER BY started_at, quest_id`,
    )
    .all(activeCharacterId(db)) as QuestRow[];
  return rows.map((row) => ({
    questId: row.quest_id,
    status: row.status,
    progress: parseProgress(row.progress_json),
    choiceId: row.choice_id ?? null,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    turnedInAt: row.turned_in_at,
  }));
}

export function getCharacterQuestStatus(
  db: Database.Database,
  questId: string,
): QuestStatus | null {
  return getCharacterQuest(db, questId)?.status ?? null;
}

function getCharacterQuest(db: Database.Database, questId: string): CharacterQuest | null {
  const row = db
    .prepare(
      `SELECT quest_id, status, progress_json, choice_id, started_at, completed_at, turned_in_at
       FROM character_quests WHERE character_id = ? AND quest_id = ?`,
    )
    .get(activeCharacterId(db), questId) as QuestRow | undefined;
  if (!row) return null;
  return {
    questId: row.quest_id,
    status: row.status,
    progress: parseProgress(row.progress_json),
    choiceId: row.choice_id ?? null,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    turnedInAt: row.turned_in_at,
  };
}

/** v0.6 Spec-15: intro quests are open to everyone; old faction chains stay
 * member-only unless data explicitly sets `gate: 'any'`. */
function questRequiresMembership(quest: Quest): boolean {
  if (quest.gate === 'any') return false;
  if (quest.gate === 'member') return Boolean(quest.factionId);
  return Boolean(quest.factionId);
}

/** The faction whose enlistment chain (intro or oath) this quest belongs to. */
function joinChainFactionOf(questId: string): string | null {
  for (const faction of FACTIONS) {
    if (questId === faction.joinQuestId || questId === `faction_oath_${faction.id}`) {
      return faction.id;
    }
  }
  return null;
}

/**
 * v1.96: the faction the character is currently committed to — their
 * membership, or the faction whose enlistment chain they have taken (the row
 * is active/completed, not yet turned in). Turning the intro in and joining
 * keeps the lock through membership; leaving the faction re-opens every chain.
 */
function lockedFactionId(db: Database.Database, character: Character): string | null {
  if (character.faction_id) return character.faction_id;
  for (const row of getCharacterQuests(db)) {
    if (row.status !== 'active' && row.status !== 'completed') continue;
    const faction = joinChainFactionOf(row.questId);
    if (faction) return faction;
  }
  return null;
}

function meetsRequirements(character: Character, quest: Quest): boolean {
  const req = quest.requirements;
  if (req.level !== undefined && character.level < req.level) return false;
  return STAT_KEYS.every((key) => {
    const need = req[key];
    return need === undefined || character[key] >= need;
  });
}

// v0.2-C1c: every quest in the chain must already be turned in.
function meetsPreviousQuests(
  quest: Quest,
  statusOf: (questId: string) => QuestStatus | undefined,
): boolean {
  return (quest.requirements.previousQuests ?? []).every(
    (previousId) => statusOf(previousId) === 'turned_in',
  );
}

/** Held quantity per item id across the whole inventory. */
function inventoryTotals(db: Database.Database): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of getInventory(db)) {
    totals.set(row.itemId, (totals.get(row.itemId) ?? 0) + row.qty);
  }
  return totals;
}

/**
 * v0.40: a `fetch` objective is "hold N of X", not a counter of pickup events.
 *
 * The old model only advanced on `onItemAdded`, which fires for a handful of
 * sources (shop, craft, quest rewards); loot, bank withdrawals, dungeon crates,
 * contracts and pre-owned stacks were invisible. The player could stand with
 * six medkits and a "hand in five" quest stuck at 0/5.
 *
 * Progress is recomputed from the inventory (the current holdings), so the
 * journal and the hand-in agree with the backpack. Non-fetch objectives keep
 * their recorded progress.
 */
function applyFetchProgress(
  objectives: QuestObjective[],
  totals: Map<string, number>,
  stored: Record<number, number>,
): Record<number, number> {
  const progress: Record<number, number> = { ...stored };
  for (const [index, objective] of objectives.entries()) {
    if (objective.type !== 'fetch') continue;
    progress[index] = Math.min(objective.count, totals.get(objective.targetId) ?? 0);
  }
  return progress;
}

function objectivesMet(
  objectives: QuestObjective[],
  progress: Record<number, number>,
): boolean {
  return objectives.every(
    (objective, index) => (progress[index] ?? 0) >= objective.count,
  );
}

/** Persists a recomputed fetch state for one quest row. */
function writeQuestProgress(
  db: Database.Database,
  questId: string,
  progress: Record<number, number>,
  completed: boolean,
): void {
  db.prepare(
    `UPDATE character_quests
        SET status = ?, progress_json = ?, completed_at = ?
      WHERE character_id = ? AND quest_id = ?`,
  ).run(
    completed ? 'completed' : 'active',
    JSON.stringify(progress),
    completed ? new Date().toISOString() : null,
    activeCharacterId(db),
    questId,
  );
}

/**
 * Every quest with its per-character state. Locked quests stay in the list
 * with `canStart: false` and a reason so the UI can show them greyed out.
 */
export function getAvailableQuests(
  db: Database.Database,
  character: Character,
  quests: Quest[],
  _npcs: unknown[] = [],
  _world: unknown = null,
): AvailableQuest[] {
  const rows = new Map(getCharacterQuests(db).map((row) => [row.questId, row]));
  // v0.40: fetch objectives are recomputed from the inventory on every read.
  // The delta hook only fires for items added through the hooked paths, so a
  // shop/bank/loot/quest item could leave a "hand in 5 medkits" quest stuck at
  // 0/5 while the backpack held six. Counted lazily: only if a row is active.
  const totals = [...rows.values()].some((row) => row.status === 'active')
    ? inventoryTotals(db)
    : null;

  // v0.8: a faction member must not see open quests of other factions. Keep
  // already taken / completed rows visible so an old quest cannot silently
  // disappear from the journal; only untaken offers are hidden.
  // v1.96: one enlistment chain at a time — while the character is heading
  // for a faction, the other factions' intro/oath quests stay hidden.
  const lockedFaction = lockedFactionId(db, character);
  const visibleQuests = quests.filter((quest) => {
    // v1.49: interlude-only quests never appear in the NPC journal unless taken.
    if (quest.interludeOnly && !rows.has(quest.id)) return false;
    if (!rows.has(quest.id)) {
      const chainFaction = joinChainFactionOf(quest.id);
      if (chainFaction && lockedFaction && chainFaction !== lockedFaction) return false;
    }
    if (!character.faction_id) return true;
    if (rows.has(quest.id)) return true;
    const questFaction = quest.factionId ?? quest.reputationFactionId ?? null;
    return !questFaction || questFaction === character.faction_id;
  });

  return visibleQuests.map((quest) => {
    const row = rows.get(quest.id);
    if (row) {
      let status: QuestAvailabilityStatus = row.status;
      let progress = row.progress;
      if (row.status === 'active' && totals) {
        const objectives = resolvedObjectives(quest, row.choiceId);
        if (objectives.some((objective) => objective.type === 'fetch')) {
          progress = applyFetchProgress(objectives, totals, row.progress);
          if (objectivesMet(objectives, progress)) status = 'completed';
        }
      }
      return {
        quest,
        status,
        progress,
        choiceId: row.choiceId,
        canStart: false,
        reason: row.status === 'active' ? 'already_taken' : 'already_completed',
      };
    }
    if (questRequiresMembership(quest) && quest.factionId && character.faction_id !== quest.factionId) {
      return { quest, status: 'available', progress: {}, canStart: false, reason: 'faction' };
    }
    if (!meetsPreviousQuests(quest, (questId) => rows.get(questId)?.status)) {
      return { quest, status: 'available', progress: {}, canStart: false, reason: 'previous' };
    }
    if (!meetsRequirements(character, quest)) {
      return { quest, status: 'available', progress: {}, canStart: false, reason: 'level' };
    }
    return { quest, status: 'available', progress: {}, canStart: true };
  });
}

export function startQuest(
  db: Database.Database,
  character: Character,
  questId: string,
  quests: Quest[],
  options: StartQuestOptions = {},
): StartQuestResult {
  const quest = getQuest(questId, quests);
  if (!quest) return { ok: false, error: 'not_found' };
  if (getCharacterQuest(db, questId)) return { ok: false, error: 'already_taken' };
  // v1.96: taking one faction's enlistment chain hides the others until the
  // character leaves the faction (or finishes and abandons the path).
  const chainFaction = joinChainFactionOf(questId);
  if (chainFaction) {
    const locked = lockedFactionId(db, character);
    if (locked && locked !== chainFaction) return { ok: false, error: 'other_chain' };
  }
  if (quest.interludeOnly && !options.fromInterlude) {
    return { ok: false, error: 'unavailable' };
  }
  // v0.5: faction quests are startable only by a member of that faction.
  // The UI already hides them, but the REST route must enforce it too.
  if (questRequiresMembership(quest) && quest.factionId && character.faction_id !== quest.factionId) {
    return { ok: false, error: 'faction' };
  }
  if (!meetsPreviousQuests(quest, (id) => getCharacterQuest(db, id)?.status)) {
    return { ok: false, error: 'requirements' };
  }
  if (!meetsRequirements(character, quest)) return { ok: false, error: 'requirements' };

  // v0.26: a branching quest cannot start without a valid pick.
  let choiceId: string | null = null;
  let optionRecipes: string[] = [];
  if (quest.choice) {
    const option = quest.choice.options.find((entry) => entry.id === options.choiceId);
    if (!options.choiceId) return { ok: false, error: 'choice_required' };
    if (!option) return { ok: false, error: 'invalid_choice' };
    choiceId = option.id;
    optionRecipes = option.recipeIds ?? [];
  }

  // v0.5: fetch objectives count what the character already carries. Starting
  // a quest after gathering its items must not reset progress to zero.
  // v0.21: explore objectives complete immediately when the character is
  // already at the target location.
  // v0.8: a join_faction objective is also pre-completed if the character has
  // already joined that faction before taking the oath quest.
  const inventory = getInventory(db);
  const objectives = resolvedObjectives(quest, choiceId);
  const progress: Record<number, number> = {};
  for (const [index, objective] of objectives.entries()) {
    if (objective.type === 'fetch') {
      const have = inventory
        .filter((row) => row.itemId === objective.targetId)
        .reduce((sum, row) => sum + row.qty, 0);
      progress[index] = Math.min(objective.count, have);
    } else if (objective.type === 'explore' && character.location_id === objective.targetId) {
      // v0.21: accepting a "visit this place" quest while already standing
      // there must not leave it at 0/1 until the player leaves and returns.
      progress[index] = objective.count;
    } else if (
      objective.type === 'join_faction' &&
      character.faction_id === objective.targetId
    ) {
      progress[index] = objective.count;
    }
  }
  const completed = objectives.every(
    (objective, index) => (progress[index] ?? 0) >= objective.count,
  );
  const apply = db.transaction(() => {
    db.prepare(
      `INSERT INTO character_quests
         (character_id, quest_id, status, progress_json, choice_id, completed_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      activeCharacterId(db),
      questId,
      completed ? 'completed' : 'active',
      JSON.stringify(progress),
      choiceId,
      completed ? new Date().toISOString() : null,
    );
    // v0.26: the trainer hands the recipes over when the quest is accepted, so
    // the player can actually craft the item the objective asks for.
    for (const recipeId of [...(quest.startRecipes ?? []), ...optionRecipes]) {
      insertKnownRecipe(db, recipeId);
    }
  });
  apply();
  return { ok: true };
}

/**
 * Adds `delta` to one objective and flips the quest to `completed` once every
 * objective has reached its count. Returns whether the quest just completed.
 */
export function updateProgress(
  db: Database.Database,
  _character: Character,
  quest: Quest,
  objectiveIndex: number,
  delta: number,
): { completed: boolean } {
  const row = getCharacterQuest(db, quest.id);
  if (!row || row.status !== 'active') return { completed: false };
  if (objectiveIndex < 0 || objectiveIndex >= quest.objectives.length) {
    return { completed: false };
  }

  const progress = { ...row.progress };
  progress[objectiveIndex] = Math.max(0, (progress[objectiveIndex] ?? 0) + delta);

  const completed = quest.objectives.every(
    (objective, index) => (progress[index] ?? 0) >= objective.count,
  );

  if (completed) {
    db.prepare(
      `UPDATE character_quests
       SET progress_json = ?, status = 'completed', completed_at = datetime('now')
       WHERE character_id = ? AND quest_id = ?`,
    ).run(JSON.stringify(progress), activeCharacterId(db), quest.id);
  } else {
    db.prepare(
      'UPDATE character_quests SET progress_json = ? WHERE character_id = ? AND quest_id = ?',
    ).run(JSON.stringify(progress), activeCharacterId(db), quest.id);
  }
  return { completed };
}

export function getQuestProgress(
  db: Database.Database,
  questId: string,
): Record<number, number> {
  return getCharacterQuest(db, questId)?.progress ?? {};
}

/**
 * Advances every active quest objective with the given type and target.
 * Used by the kill/fetch/explore/talk hooks.
 */
export function progressByObjective(
  db: Database.Database,
  type: QuestObjectiveType,
  targetId: string,
  delta: number,
  quests: Quest[],
): number {
  const character = getCharacter(db);
  if (!character || quests.length === 0) return 0;

  let updated = 0;
  for (const row of getCharacterQuests(db)) {
    if (row.status !== 'active') continue;
    const quest = getQuest(row.questId, quests);
    if (!quest) continue;
    const objectives = resolvedObjectives(quest, row.choiceId);
    for (const [index, objective] of objectives.entries()) {
      if (objective.type !== type || objective.targetId !== targetId) continue;
      updateProgress(db, character, quest, index, delta);
      updated += 1;
    }
  }
  return updated;
}

/**
 * Turns in a completed quest: grants XP (with level ups), money and items in a
 * single transaction. The definition and the row are re-checked inside the
 * transaction, so a duplicate claim cannot pay out twice.
 */
export function claimQuest(
  db: Database.Database,
  _character: Character,
  questId: string,
  quests: Quest[],
  deps: QuestClaimDeps = {},
): ClaimQuestResult {
  const quest = getQuest(questId, quests);
  if (!quest) return { ok: false, error: 'not_found' };

  const apply = db.transaction((): ClaimQuestResult => {
    let row = getCharacterQuest(db, questId);
    if (!row) return { ok: false, error: 'not_completed' };
    const objectives = resolvedObjectives(quest, row.choiceId);
    // v0.40: recompute the holding requirement at hand-in time, so the quest
    // works even if the inventory changed after the last journal read. Spending
    // the goods before turning them in cancels the readiness on purpose.
    if (row.status !== 'turned_in') {
      if (objectives.some((objective) => objective.type === 'fetch')) {
        const progress = applyFetchProgress(objectives, inventoryTotals(db), row.progress);
        const completed = objectivesMet(objectives, progress);
        if (completed !== (row.status === 'completed') ||
            JSON.stringify(progress) !== JSON.stringify(row.progress)) {
          writeQuestProgress(db, questId, progress, completed);
          row = { ...row, status: completed ? 'completed' : 'active', progress };
        }
      }
    }
    if (row.status !== 'completed') return { ok: false, error: 'not_completed' };

    const current = getCharacter(db);
    if (!current) return { ok: false, error: 'not_completed' };
    // Leaving a faction before turning in must not pay its quest reward.
    // Intro quests (`gate: 'any'`, no factionId) stay claimable by anyone.
    if (
      questRequiresMembership(quest) &&
      quest.factionId &&
      current.faction_id !== quest.factionId
    ) {
      return { ok: false, error: 'faction' };
    }

    // v1.21: hand-in fetch items are consumed before the reward capacity check,
    // so their freed cells can hold the reward. Throwing rolls the transaction
    // back if the reward still does not fit.
    const consumed: Array<{ itemId: string; qty: number }> = [];
    for (const objective of objectives) {
      if (objective.type !== 'fetch' || !objective.consume) continue;
      const taken = consumeItem(db, objective.targetId, objective.count);
      if (taken < objective.count) throw new ClaimAbort('not_completed');
      consumed.push({ itemId: objective.targetId, qty: taken });
    }

    const hasBackpack = getEquipped(db).some((entry) => entry.slot === 'backpack');
    const grantsStarterBackpack =
      !hasBackpack &&
      quest.rewards.items.some((entry) => entry.itemId === 'duffel_bag') &&
      (deps.items ?? []).some((item) => item.id === 'duffel_bag');
    const fit = canFitEntries(
      db,
      grantsStarterBackpack
        ? quest.rewards.items.filter((entry) => entry.itemId !== 'duffel_bag')
        : quest.rewards.items,
      deps.items ?? [],
    );
    if (!fit.ok) throw new ClaimAbort(fit.error);

    const rewards: QuestClaimRewards = {
      xp: quest.rewards.xp,
      money: quest.rewards.money,
      reputation: quest.rewards.reputation,
      items: quest.rewards.items.map((item) => ({ ...item })),
      recipes: [...(quest.rewards.recipes ?? [])],
      levelUp: false,
      ...(consumed.length > 0 ? { consumed } : {}),
    };

    let newXp = current.xp + rewards.xp;
    let levelable = {
      str: current.str,
      agi: current.agi,
      int: current.int,
      end: current.end,
      per: current.per,
      intel: current.intel,
      hp: current.hp_current,
      hpMax: current.hp_max,
      apMax: current.ap_max,
      level: current.level,
      perkPoints: current.perk_points,
      statPoints: current.stat_points,
    };

    if (deps.levelTable && deps.xpConfig) {
      const maxLevel = Math.max(...deps.levelTable.levels.map((level) => level.level));
      while (
        levelable.level < maxLevel &&
        newXp >= xpToNextLevel({ level: levelable.level, config: deps.xpConfig, levelTable: deps.levelTable })
      ) {
        const need = xpToNextLevel({ level: levelable.level, config: deps.xpConfig, levelTable: deps.levelTable });
        const up = applyLevelUp({
          character: levelable,
          newLevel: levelable.level + 1,
          levelTable: deps.levelTable,
          perkBonuses: deps.perkBonuses,
          professionBonuses: deps.professionBonuses,
        });
        if (!up.leveled) break;
        levelable = up.character;
        newXp -= need;
      }
      rewards.levelUp = levelable.level > current.level;
      if (rewards.levelUp) rewards.newLevel = levelable.level;
    }

    updateCharacter(db, {
      id: current.id,
      xp: newXp,
      money: current.money + rewards.money,
      level: levelable.level,
      str: levelable.str,
      agi: levelable.agi,
      int: levelable.int,
      end: levelable.end,
      per: levelable.per,
      intel: levelable.intel,
      hp_current: levelable.hp,
      hp_max: levelable.hpMax,
      ap_max: levelable.apMax,
      perk_points: levelable.perkPoints,
      stat_points: levelable.statPoints,
      psi_awakened: quest.unlocksPsi ? 1 : current.psi_awakened,
      psi_current: quest.unlocksPsi
        ? psiMaxFor({ level: levelable.level, profession: current.profession })
        : current.psi_current,
    });

    // Reward items are granted without quest hooks: claiming must not feed
    // progress back into another quest.
    const reputationTarget = quest.reputationFactionId ?? quest.factionId;
    if (rewards.reputation && reputationTarget) {
      addReputation(db, reputationTarget, rewards.reputation);
    }
    const itemById = new Map((deps.items ?? []).map((item) => [item.id, item]));
    for (const reward of rewards.items) {
      const item = itemById.get(reward.itemId);
      const equipStarterBackpack =
        grantsStarterBackpack && reward.itemId === 'duffel_bag';
      addItem(
        db,
        reward.itemId,
        reward.qty,
        equipStarterBackpack ? 'backpack' : null,
        [],
        item?.type === 'weapon' || item?.type === 'armor' || item?.type === 'backpack',
      );
    }
    // v0.26: recipe rewards are learned on turn-in (psi kits after awakening).
    for (const recipeId of rewards.recipes ?? []) insertKnownRecipe(db, recipeId);

    db.prepare(
      `UPDATE character_quests
       SET status = 'turned_in', turned_in_at = datetime('now')
       WHERE character_id = ? AND quest_id = ?`,
    ).run(current.id, questId);

    let city: CityContributionResult | null = null;
    if (deps.world && deps.npcs) {
      const giver = deps.npcs.find((npc) => npc.id === quest.giverNpcId);
      const cityLoc = giver?.locationId;
      const cityLocation = deps.world.locations.find((entry) => entry.id === cityLoc);
      if (cityLocation?.type === 'city') {
        const basePoints = Math.max(
          5,
          Math.min(
            50,
            Math.round((quest.rewards.xp ?? 0) / 5 + (quest.rewards.money ?? 0) / 20),
          ),
        );
        city = recordCityCivicContribution(
          db,
          { world: deps.world, items: { version: '', items: deps.items ?? [] } },
          cityLocation.id,
          basePoints,
        );
      }
    }

    return { ok: true, rewards, ...(city ? { city } : {}) };
  });

  try {
    return apply();
  } catch (err) {
    if (err instanceof ClaimAbort) return { ok: false, error: err.error };
    throw err;
  }
}

function warnHook(hook: string, err: unknown): void {
  console.warn(`[quests] ${hook} hook failed:`, err instanceof Error ? err.message : err);
}

export function onKill(
  db: Database.Database,
  mobId: string,
  count: number,
  quests: Quest[],
): void {
  try {
    progressByObjective(db, 'kill', mobId, count, quests);
  } catch (err) {
    warnHook('kill', err);
  }
}

export function onItemAdded(
  db: Database.Database,
  _itemId: string,
  _qty: number,
  quests: Quest[],
): void {
  // v0.40: fetch objectives are derived from holdings, so a new stack is just a
  // reason to recount. The old delta model double-counted (add five, spend five,
  // add five again → 10/5) and missed every unhooked source.
  try {
    const totals = inventoryTotals(db);
    for (const row of getCharacterQuests(db)) {
      if (row.status !== 'active') continue;
      const quest = getQuest(row.questId, quests);
      if (!quest) continue;
      const objectives = resolvedObjectives(quest, row.choiceId);
      if (!objectives.some((objective) => objective.type === 'fetch')) continue;
      const progress = applyFetchProgress(objectives, totals, row.progress);
      const completed = objectivesMet(objectives, progress);
      if (JSON.stringify(progress) === JSON.stringify(row.progress)) continue;
      writeQuestProgress(db, row.questId, progress, completed);
    }
  } catch (err) {
    warnHook('fetch', err);
  }
}

export function onExplore(
  db: Database.Database,
  locationId: string,
  quests: Quest[],
): void {
  try {
    progressByObjective(db, 'explore', locationId, 1, quests);
  } catch (err) {
    warnHook('explore', err);
  }
}


/**
 * v1.49: abandons an unturned quest row. Recipes/items already granted stay,
 * progress resets so the quest can be picked up again later.
 */
export function abandonQuest(
  db: Database.Database,
  questId: string,
  quests: Quest[] = [],
): { ok: true } | { ok: false; error: 'not_found' | 'already_turned_in' | 'not_abandonable' } {
  return db.transaction(() => {
    const row = getCharacterQuest(db, questId);
    if (!row) return { ok: false as const, error: 'not_found' as const };
    if (row.status === 'turned_in') {
      return { ok: false as const, error: 'already_turned_in' as const };
    }
    // v1.50: branching and starter-recipe quests grant permanent recipes on
    // accept. Allowing abandon would let the player delete the row and pick a
    // different branch to farm every recipe, so these are not abandonable.
    const quest = getQuest(questId, quests);
    const grantsRecipes =
      (quest?.startRecipes?.length ?? 0) > 0 ||
      (quest?.choice !== undefined && quest.choice !== null);
    if (grantsRecipes || row.choiceId !== null) {
      return { ok: false as const, error: 'not_abandonable' as const };
    }
    db.prepare(
      'DELETE FROM character_quests WHERE character_id = ? AND quest_id = ?',
    ).run(activeCharacterId(db), questId);
    return { ok: true as const };
  })();
}

export function onTalk(db: Database.Database, npcId: string, quests: Quest[]): void {
  try {
    progressByObjective(db, 'talk', npcId, 1, quests);
  } catch (err) {
    warnHook('talk', err);
  }
}

export function onJoinFaction(
  db: Database.Database,
  factionId: string,
  quests: Quest[],
): void {
  try {
    progressByObjective(db, 'join_faction', factionId, 1, quests);
  } catch (err) {
    warnHook('join_faction', err);
  }
}
