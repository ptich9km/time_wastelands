// Stage 6a: shared battle flow used by both REST and WebSocket. Keeping the
// action and sync sequence here prevents the two transports from diverging.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Action, ActionError } from './actions';
import type { BattleLogEntry, BattleState } from './state';
import type { Lang } from '../../i18n';
import { t } from '../../i18n';
import { applyAction, runEnemyTurn } from './engine';
import { getEquipped, getInventory, removeItem } from '../../db/inventory-repo';
import { getCharacter } from '../entities/character';
import { getBattle, getActiveBattleForCharacter, getActiveBattleForParticipant, getSyncStatus, updateBattleState, createBattle } from '../../db/battle-repo';
import { markRespawn } from '../../db/world-repo';
import { applyElite, applyGolden, randInt } from '../world/spawn';
import { spawnConfigGolden } from '../../schemas/battle_config';
import { getSkill, getSkillBonus, getSkillFlatBonus, getWeaponSkillType, incrementSkill } from '../entities/skills';
import type { WeaponCategory } from '../entities/skills';
import { getCharacterPerkBonuses } from '../entities/perk';
import { getCharacterProfessionBonuses } from '../entities/profession';
import { getPatrolMobs } from '../entities/faction';
import { getActorMobs, markActorsDeadForBattle } from '../entities/location-actor';
import { isDungeonBattle } from '../entities/dungeon';
import { buildBattleState } from './start';
import type { Character } from '../entities/character';
import type { Item } from '../../schemas/items';
type WeaponItem = Extract<Item, { type: 'weapon' }>;
import type { Mob } from '../../schemas/mobs';
import { syncAfterBattle, type BattleRewards } from './sync';

// Elite and golden participants keep their boosted attack out of the engine's
// reach (it looks mobs up by refId), so the engine gets adjusted definitions.
// The engine itself stays untouched.
function mobsForEngine(
  state: BattleState,
  mobs: Mob[],
  goldenConfig: ReturnType<typeof spawnConfigGolden>,
): Mob[] {
  return mobs.map((mob) => {
    const flags = state.participants.filter(
      (p) => p.kind === 'mob' && p.refId === mob.id,
    );
    if (flags.some((p) => p.isGolden === true)) return applyGolden(mob, true, goldenConfig);
    if (flags.some((p) => p.isElite === true)) return applyElite(mob, true);
    return mob;
  });
}

export type StartBattleError =
  | 'invalid_mob_ids'
  | 'unknown_mob'
  | 'battle_already_active'
  | 'too_hard'
  | 'unknown_location'
  | 'no_weapon';

export interface StartBattleParams {
  db: Database.Database;
  gameData: GameData;
  character: Character;
  mobIds: string[];
  lang: Lang;
  isElite?: boolean[];
  // v0.4: golden loot variants; mutually exclusive with isElite.
  isGolden?: boolean[];
  // Dungeon rooms allow up to 5 mobs; the manual start endpoint keeps 3.
  maxMobs?: number;
  // v0.2-C2a: links the battle to a run/room without a separate table.
  dungeonRun?: { id: number; room: number; dungeonId?: string };
  // v0.5: the Arena is a real fight, so an equipped weapon is mandatory.
  requireWeapon?: boolean;
}

export type StartBattleResult =
  | { ok: true; state: BattleState }
  | { ok: false; error: StartBattleError };

/**
 * Shared battle creation used by POST /api/battle/start and the dungeon room
 * flow. Behaviour is unchanged from the stage 7 route.
 */
export function startBattle(params: StartBattleParams): StartBattleResult {
  const { db, gameData, character, mobIds, lang } = params;
  const maxMobs = params.maxMobs ?? 3;
  const isElite = params.isElite ?? [];
  const isGolden = params.isGolden ?? [];

  if (mobIds.length < 1 || mobIds.length > maxMobs) {
    return { ok: false, error: 'invalid_mob_ids' };
  }
  const mobs = mobIds.map((id) => gameData.mobs.mobs.find((m) => m.id === id));
  if (mobs.some((m) => m === undefined)) {
    return { ok: false, error: 'unknown_mob' };
  }
  if (getActiveBattleForParticipant(db, character.id)) {
    return { ok: false, error: 'battle_already_active' };
  }
  if (params.requireWeapon && !getEquipped(db).some((entry) => entry.slot === 'weapon')) {
    return { ok: false, error: 'no_weapon' };
  }
  const totalLevel = mobs.reduce((sum, m) => sum + m!.level, 0);
  if (totalLevel > character.level + 5) {
    return { ok: false, error: 'too_hard' };
  }
  if (!gameData.world.locations.some((l) => l.id === character.location_id)) {
    return { ok: false, error: 'unknown_location' };
  }

  const state = buildBattleState(
    db,
    gameData.world,
    character,
    mobs as never[],
    lang,
    gameData.items.items,
    isElite,
    gameData.battleConfig,
    getCharacterPerkBonuses(db, gameData.perks.perks).initiativeBonusFlat,
    isGolden,
  );
  if (params.dungeonRun) {
    state.context.dungeonRunId = params.dungeonRun.id;
    state.context.dungeonRoom = params.dungeonRun.room;
    state.context.dungeonId = params.dungeonRun.dungeonId;
  }
  createBattle(db, state);
  return { ok: true, state };
}

export type ProcessActionResult =
  | {
      ok: true;
      state: BattleState;
      logEntries: BattleLogEntry[];
      rewards?: BattleRewards;
      rewardsByCharacterId?: Record<string, BattleRewards>;
    }
  | { ok: false; error: ActionError; message?: string };

export interface ProcessActionParams {
  db: Database.Database;
  gameData: GameData;
  state: BattleState;
  action: Action;
  lang: Lang;
  rng?: () => number;
}

export function processBattleAction(params: ProcessActionParams): ProcessActionResult {
  const { db, gameData, state, action, lang } = params;
  const rng = params.rng ?? Math.random;
  if (state.status !== 'active') return { ok: false, error: 'battle_finished' };
  if (state.phase === 'enemy_turn') {
    return { ok: false, error: 'not_your_turn' };
  }
  if (action.type === 'useItem') {
    const row = getInventory(db).find((r) => r.id === action.inventoryId);
    if (!row || row.itemId !== action.itemId || row.qty < 1) {
      return { ok: false, error: 'unknown_item' };
    }
  }

  const character = getCharacter(db);
  if (!character) return { ok: false, error: 'invalid_target' };
  const actor = state.participants.find(
    (participant) =>
      participant.kind === 'player' &&
      participant.refId === String(character.id),
  );
  if (!actor) return { ok: false, error: 'not_your_turn' };
  const actorId = actor.id;
  if (state.currentActorId !== actorId) return { ok: false, error: 'not_your_turn' };

  const engineMobs = mobsForEngine(
    state,
    [...gameData.mobs.mobs, ...getPatrolMobs(), ...getActorMobs(db, gameData.items.items)],
    spawnConfigGolden(gameData.battleConfig.spawn),
  );
  // Stage 9: the player's weapon skill adds 0..10 accuracy (engine stays pure).
  const playerWeaponId = actor.equipment.weaponId;
  const playerWeapon = playerWeaponId
    ? (gameData.items.items.find((i) => i.id === playerWeaponId && i.type === 'weapon') as
        | WeaponItem
        | undefined)
    : undefined;
  const weaponSkillBonus = playerWeapon
    ? getSkillBonus(getSkill(db, getWeaponSkillType(playerWeapon.weaponCategory)))
    : 0;
  // v0.2-B3: the armor skill adds flat armor against incoming mob shots.
  const armorSkillBonus = getSkillFlatBonus(
    db,
    'armor',
    gameData.battleConfig.skills.armor.bonusPerLevel,
  );
  // v0.2-B1a: player perks feed accuracy, crits and damage. Mobs never get them.
  const playerBonuses = getCharacterPerkBonuses(db, gameData.perks.perks);
  // v0.2-B2a: the chosen profession feeds the same player-only formulas.
  const professionBonuses = getCharacterProfessionBonuses(
    db,
    gameData.professions.professions,
  );
  const result = applyAction({
    state,
    action,
    config: gameData.battleConfig,
    items: gameData.items.items,
    mobs: engineMobs,
    abilities: character?.profession === 'psionik' ? gameData.abilities.abilities : [],
    inventory: getInventory(db),
    rng,
    lang,
    weaponSkillBonus,
    playerBonuses,
    professionBonuses,
    armorSkillBonus,
    actorId,
  });
  if (!result.ok) return result;

  // Stage 9: a successful player shot grows the weapon skill (+1 per 10 hits).
  if (result.weaponCategoryHit) {
    incrementSkill(
      db,
      getWeaponSkillType(result.weaponCategoryHit as WeaponCategory),
      gameData.battleConfig.skills.weapon.growUses,
    );
  }

  let finalState = result.newState;
  const logEntries = [...result.logEntries];
  if (
    action.type === 'endTurn' &&
    finalState.status === 'active' &&
    finalState.phase === 'enemy_turn'
  ) {
    const enemyTurn = runEnemyTurn({
      state: finalState,
      config: gameData.battleConfig,
      items: gameData.items.items,
      mobs: engineMobs,
      rng,
      lang,
      playerBonuses,
      professionBonuses,
      armorSkillBonus,
    });
    finalState = enemyTurn.newState;
    logEntries.push(...enemyTurn.logEntries);
  }

  let rewards: BattleRewards | undefined;
  let rewardsByCharacterId: Record<string, BattleRewards> | undefined;
  if (finalState.status !== 'active') {
    const sync = syncAfterBattle({
      db,
      state: finalState,
      items: gameData.items.items,
      mobs: [...gameData.mobs.mobs, ...getPatrolMobs(), ...getActorMobs(db, gameData.items.items)],
      config: gameData.battleConfig,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang,
      rng,
      perks: gameData.perks.perks,
      professions: gameData.professions.professions,
      quests: gameData.quests.quests,
      dungeons: gameData.dungeons.dungeons,
      contracts: gameData.contracts?.contracts ?? [],
    });
    rewards = sync.rewards;
    rewardsByCharacterId = sync.rewardsByCharacterId;
    finalState = { ...finalState, log: [...finalState.log, ...sync.logEntries] };
    logEntries.push(...sync.logEntries);
    markActorsDeadForBattle(
      db,
      finalState.status,
      finalState.participants
        .filter((participant) => participant.kind === 'mob')
        .map((participant) => participant.refId),
    );
    // Stage 7: the battle location respawns its mobs after the fight.
    // v0.2-C2b-fix: only a real dungeon battle skips the respawn timer; an
    // overworld encounter at a dungeon entrance is a normal fight.
    if (!isDungeonBattle(finalState)) {
      const spawnCfg = gameData.battleConfig.spawn;
      markRespawn(
        db,
        finalState.context.locationId,
        randInt(spawnCfg.respawnMinMinutes, spawnCfg.respawnMaxMinutes, rng),
      );
    }
  }

  updateBattleState(db, finalState);
  if (action.type === 'useItem' || action.type === 'throw') {
    removeItem(db, action.inventoryId, 1);
  }
  return { ok: true, state: finalState, logEntries, rewards, rewardsByCharacterId };
}

export interface AbandonBattleParams {
  db: Database.Database;
  gameData: GameData;
  state: BattleState;
  lang: Lang;
  rng?: () => number;
}

export function abandonBattle(params: AbandonBattleParams): {
  state: BattleState;
  rewards: BattleRewards;
  rewardsByCharacterId: Record<string, BattleRewards>;
} {
  const { db, gameData, lang } = params;
  const now = new Date().toISOString();
  const base: BattleState = {
    ...params.state,
    status: 'fled',
    result: 'fled',
    phase: 'finished',
    log: [
      ...params.state.log,
      {
        round: params.state.round,
        actor: 'system',
        type: 'flee',
        text: t('battle.log.abandoned', lang, {}),
        createdAt: now,
      },
    ],
    updatedAt: now,
  };
  const sync = syncAfterBattle({
    db,
    state: base,
    items: gameData.items.items,
    mobs: [...gameData.mobs.mobs, ...getPatrolMobs(), ...getActorMobs(db, gameData.items.items)],
    config: gameData.battleConfig,
    levelTable: gameData.levelTable,
    world: gameData.world,
    lang,
    rng: params.rng ?? Math.random,
    perks: gameData.perks.perks,
    professions: gameData.professions.professions,
    quests: gameData.quests.quests,
    dungeons: gameData.dungeons.dungeons,
  });
  const state = { ...base, log: [...base.log, ...sync.logEntries] };
  if (!isDungeonBattle(state)) {
    const spawnCfg = gameData.battleConfig.spawn;
    markRespawn(
      db,
      state.context.locationId,
      randInt(spawnCfg.respawnMinMinutes, spawnCfg.respawnMaxMinutes, params.rng ?? Math.random),
    );
  }
  updateBattleState(db, state);
  return { state, rewards: sync.rewards, rewardsByCharacterId: sync.rewardsByCharacterId };
}

export function getBattleRewards(
  db: Database.Database,
  id: string,
  characterId?: number,
): BattleRewards {
  const status = getSyncStatus(db, id);
  if (characterId !== undefined) {
    return status?.rewardsByCharacterId[String(characterId)] ?? status?.rewards ?? {
      xp: 0,
      loot: [],
      levelUp: false,
    };
  }
  return status?.rewards ?? { xp: 0, loot: [], levelUp: false };
}

export function battleExists(db: Database.Database, id: string): boolean {
  return getBattle(db, id) !== null;
}
