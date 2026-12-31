// Stage 6a: shared battle flow used by both REST and WebSocket. Keeping the
// action and sync sequence here prevents the two transports from diverging.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Action, ActionError } from './actions';
import type { BattleLogEntry, BattleState } from './state';
import type { Lang } from '../../i18n';
import { t } from '../../i18n';
import { applyAction, runEnemyTurn } from './engine';
import { addItem, getEquipped, getInventory, removeItem } from '../../db/inventory-repo';
import { getCharacter } from '../entities/character';
import { unlockedAbilities } from '../entities/ability';
import type { DungeonMineConfig } from '../../schemas/dungeons';
import { pickCrateHex, rollMineCrate, scaleMobForMine } from './mine';
import { missionScaleDelta, scaleMobForMission } from './mission-scale';
import { canFitEntries } from '../items/capacity';
import { isUniqueItem } from '../items/unique';
import { getBattle, getActiveBattleForParticipant, getSyncStatus, updateBattleState, createBattle } from '../../db/battle-repo';
import { markRespawn } from '../../db/world-repo';
import { applyElite, applyGolden, randInt } from '../world/spawn';
import { spawnConfigGolden } from '../../schemas/battle_config';
import {
  getSkill,
  getSkillArmorBonus,
  getWeaponSkillType,
  incrementSkill,
  skillBonus,
  skillDamageMultiplier,
} from '../entities/skills';
import type { WeaponCategory } from '../entities/skills';
import { getArmorSetBonuses } from '../entities/armor-set';
import { getCharacterPerkBonuses } from '../entities/perk';
import { getCharacterProfessionBonuses } from '../entities/profession';
import { getPatrolMob, getPatrolMobs, scalePatrolMob } from '../entities/faction';
import { getActorMobs, markActorsDeadForBattle } from '../entities/location-actor';
import { getAgentMobs, markAgentsDeadForBattle } from '../world/agents';
import { isDungeonBattle } from '../entities/dungeon';
import { buildBattleState, FIELD_MAP_SIZE } from './start';
import type { Character } from '../entities/character';
import type { Item } from '../../schemas/items';
type WeaponItem = Extract<Item, { type: 'weapon' }>;
import type { Mob } from '../../schemas/mobs';
import { syncAfterBattle, type BattleRewards } from './sync';
import { garrisonMobsForState } from '../world/garrison';
import { siegeMobsForState } from '../world/siege';
import { spawnNextMissionWave } from './waves';
import { alertStealthMobs, markStealthEnemies } from './stealth';
import { rollBattleForage } from './forage';
import { applyFoodBuff } from '../entities/food-buffs';
import { runWithCharacter } from '../../db/context';
import {
  isPvpDeadlineDue,
  PVP_ROUND_SECONDS,
  stampPvpDeadline,
} from './pvp-timer';

// Elite and golden participants keep their boosted attack out of the engine's
// reach (it looks mobs up by refId), so the engine gets adjusted definitions.
// The engine itself stays untouched.
/** v0.35: patrol definitions at the battle's zone level. */
function patrolDefs(state: BattleState): Mob[] {
  const level = state.context.patrolLevel;
  return getPatrolMobs().map((mob) => (level ? scalePatrolMob(mob, level) : mob));
}

function mobsForEngine(
  state: BattleState,
  mobs: Mob[],
  goldenConfig: ReturnType<typeof spawnConfigGolden>,
): Mob[] {
  const missionDelta = state.context.missionId
    ? (state.context.missionScaleDelta ?? 0)
    : 0;
  return mobs.map((mob) => {
    const mine = state.context.mine;
    const missionScaled =
      missionDelta > 0 ? scaleMobForMission(mob, missionDelta) : mob;
    const scaled = mine
      ? scaleMobForMine(missionScaled, mine.depth, mine.config)
      : missionScaled;
    const flags = state.participants.filter(
      (p) => p.kind === 'mob' && p.refId === mob.id,
    );
    if (flags.some((p) => p.isGolden === true)) return applyGolden(scaled, true, goldenConfig);
    if (flags.some((p) => p.isElite === true)) return applyElite(scaled, true);
    return scaled;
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
  // Dungeon rooms allow up to 5 mobs; mines may request up to 8.
  maxMobs?: number;
  // v0.2-C2a: links the battle to a run/room without a separate table.
  dungeonRun?: { id: number; room: number; dungeonId?: string };
  // v0.6: mine encounter context. Depth scales mobs and enables crate drops.
  mine?: { depth: number; config: DungeonMineConfig };
  // A mine cell may deliberately outlevel the player; do not apply travel's
  // "too hard" gate to it.
  skipLevelCheck?: boolean;
  // Deterministic RNG for tests; production uses Math.random.
  rng?: () => number;
  // v0.6: enlistment-office operation. The battle is fought at `locationId`
  // while the character stays in the office city, and skills do not grow.
  mission?: { id: string; runId: number; room: number; locationId: string };
  // v0.6 economy: caravan interception is fought at its road location. Winning
  // grants the carried item once; the character keeps their city location.
  caravan?: { id: number; locationId: string; itemId: string };
  // v0.5: the Arena is a real fight, so an equipped weapon is mandatory.
  requireWeapon?: boolean;
  // v0.21: the Arena keeps the small map; field battles pass FIELD_MAP_SIZE.
  mapSize?: { width: number; height: number };
  // v1.03: lobby PvP battle created without mobs; players join on both sides.
  pvp?: boolean;
  // v0.21: friendly code-level NPCs (activity allies) that fight on the player
  // side. They are resolved from PATROL_MOBS, never from the data mob roster.
  allyIds?: string[];
  // v1.93: an extra system line written into the opening battle log (e.g. the
  // activity trap reveal). The key is resolved with `values` at start time.
  openingLog?: { key: string; values?: Record<string, string | number> };
  // v0.63: a procedural expedition room. The run row owns progress; the battle
  // carries the room index, the modifier list and the completion payout.
  expedition?: {
    runId: number;
    room: number;
    rooms: number;
    modifiers: string[];
    rewardMoney: number;
  };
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
  const maxMobs = params.maxMobs ?? gameData.serverConfig?.load.maxMobs ?? 3;
  const isElite = params.isElite ?? [];
  const isGolden = params.isGolden ?? [];
  const professionBonuses = getCharacterProfessionBonuses(
    db,
    gameData.professions?.professions ?? [],
  );
  const perkBonuses = getCharacterPerkBonuses(db, gameData.perks.perks);

  if (!params.pvp && (mobIds.length < 1 || mobIds.length > maxMobs)) {
    return { ok: false, error: 'invalid_mob_ids' };
  }
  if (params.pvp && mobIds.length > 0) {
    return { ok: false, error: 'invalid_mob_ids' };
  }
  // v0.61: patrol ids are code-level (`soviet_patrol`, ...) and live outside
  // data/mobs.json. Interludes can start them, so fall back to the scaled
  // definition instead of failing with unknown_mob.
  const missionDef = params.mission
    ? gameData.missions?.missions.find((entry) => entry.id === params.mission!.id)
    : undefined;
  const missionDelta = params.mission
    ? missionScaleDelta(missionDef, character.level)
    : 0;
  const mobs = mobIds.map((id) => {
    const known = gameData.mobs.mobs.find((m) => m.id === id);
    const base = known ?? getPatrolMob(id, Math.min(22, character.level + 1)) ?? undefined;
    if (!base) return undefined;
    // v1.36: overleveled characters repeat lower-band office work; the room's
    // monsters scale up by the band overshoot so it stays a real fight.
    return missionDelta > 0 ? scaleMobForMission(base, missionDelta) : base;
  });
  if (mobs.some((m) => m === undefined)) {
    return { ok: false, error: 'unknown_mob' };
  }
  const allyPool = [...gameData.mobs.mobs, ...getPatrolMobs()];
  const allies = (params.allyIds ?? []).map((id) =>
    allyPool.find((mob) => mob.id === id),
  );
  if (allies.some((mob) => mob === undefined)) {
    return { ok: false, error: 'unknown_mob' };
  }
  if (getActiveBattleForParticipant(db, character.id)) {
    return { ok: false, error: 'battle_already_active' };
  }
  if (params.requireWeapon && !getEquipped(db).some((entry) => entry.slot === 'weapon')) {
    return { ok: false, error: 'no_weapon' };
  }
  const totalLevel = mobs.reduce((sum, m) => sum + m!.level, 0);
  // Mission rooms are balanced by their mission band; mine cells scale with
  // depth and may intentionally be stronger than the character.
  if (
    !params.mission &&
    !params.caravan &&
    !params.skipLevelCheck &&
    totalLevel > character.level + 5
  ) {
    return { ok: false, error: 'too_hard' };
  }
  const battleLocation =
    params.caravan?.locationId ??
    params.mission?.locationId ??
    character.location_id;
  if (!gameData.world.locations.some((l) => l.id === battleLocation)) {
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
    perkBonuses.initiativeBonusFlat,
    isGolden,
    battleLocation,
    params.mine,
    params.caravan?.id,
    gameData.armorSets,
    professionBonuses.carryCapacityMult * perkBonuses.carryCapacityMult,
    undefined,
    params.mapSize ?? FIELD_MAP_SIZE,
    allies.filter((mob): mob is Mob => Boolean(mob)),
    perkBonuses.armorBonusFlat + professionBonuses.armorBonusFlat,
    perkBonuses.weaponApDiscount,
  );
  if (params.pvp) {
    state.context.mode = 'pvp';
  }
  if (params.dungeonRun) {
    state.context.dungeonRunId = params.dungeonRun.id;
    state.context.dungeonRoom = params.dungeonRun.room;
    state.context.dungeonId = params.dungeonRun.dungeonId;
  }
  if (params.mission) {
    state.context.missionRunId = params.mission.runId;
    state.context.missionRoom = params.mission.room;
    state.context.missionId = params.mission.id;
    if (missionDelta > 0) state.context.missionScaleDelta = missionDelta;
    const mission = missionDef;
    state.context.missionWave = 0;
    state.context.missionWaveTotal = Math.max(
      1,
      (mission?.rooms.length ?? 1) - params.mission.room,
    );
    const objective = mission?.objective ?? { type: 'eliminate' as const };
    state.context.missionObjective = objective.type;
    if (objective.type === 'assassinate' && objective.targetMobId) {
      state.context.missionObjectiveTarget = objective.targetMobId;
    }
    if (objective.type === 'survive' && objective.rounds) {
      state.context.missionObjectiveRounds = objective.rounds;
    }
    // v0.66: kill operations (assassinate and eliminate) are sneaking
    // missions. Every enemy waits until a player steps into its perception
    // radius or opens fire. Survive missions stay a straight defence.
    if (objective.type !== 'survive') {
      state.context.missionStealth = true;
      markStealthEnemies(state.participants, mobs as Mob[]);
    }
  }
  if (params.expedition) {
    state.context.expeditionRunId = params.expedition.runId;
    state.context.expeditionRoom = params.expedition.room;
    state.context.expeditionRooms = params.expedition.rooms;
    state.context.expeditionReward = params.expedition.rewardMoney;
    state.context.expeditionModifiers = [...params.expedition.modifiers];
  }
  if (params.mine) {
    const rng = params.rng ?? Math.random;
    const loot = rollMineCrate(params.mine.config, rng, params.mine.depth);
    const hex = loot ? pickCrateHex(state, rng) : null;
    if (loot && hex) {
      state.crates = [{ id: 'crate_1', hex, ...loot, opened: false }];
    }
  }
  // v0.70: wild mushrooms grow on outdoor battlefields (not mines/dungeons).
  if (!params.mine && !params.dungeonRun) {
    const rng = params.rng ?? Math.random;
    const location = gameData.world.locations.find(
      (loc) => loc.id === (params.mission?.locationId ?? character.location_id),
    );
    const forest = location?.type === 'waste' || location?.type === 'ruins';
    rollBattleForage(state, rng, forest ? 2 : 1);
  }
  // v1.93: opening system line (activity trap reveal and similar).
  if (params.openingLog) {
    state.log.push({
      round: 1,
      actor: 'system',
      type: 'system',
      text: t(params.openingLog.key, lang, params.openingLog.values ?? {}),
      createdAt: new Date().toISOString(),
    });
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
    [
      ...gameData.mobs.mobs,
      ...patrolDefs(state),
      ...getActorMobs(db, gameData.items.items),
      ...getAgentMobs(db, gameData.items.items),
      ...garrisonMobsForState(state, gameData),
      ...siegeMobsForState(db, state, gameData),
    ],
    spawnConfigGolden(gameData.battleConfig.spawn),
  );
  // Stage 9 / v0.5-fix: the weapon skill adds accuracy and damage. Both scale
  // with the share of the level cap (TZ/Reborn model), so the engine stays pure
  // and only receives resolved numbers.
  const playerWeaponId = actor.equipment.weaponId;
  const playerWeapon = playerWeaponId
    ? (gameData.items.items.find((i) => i.id === playerWeaponId && i.type === 'weapon') as
        | WeaponItem
        | undefined)
    : undefined;
  const weaponSkillConfig = gameData.battleConfig.skills.weapon;
  const weaponSkillValue = playerWeapon
    ? getSkill(db, getWeaponSkillType(playerWeapon.weaponCategory))
    : 0;
  const weaponSkillBonus = playerWeapon
    ? skillBonus(weaponSkillValue, character.level, weaponSkillConfig)
    : 0;
  const weaponSkillDamageMult = playerWeapon
    ? skillDamageMultiplier(weaponSkillValue, character.level, weaponSkillConfig)
    : 1;
  // v0.2-B3: the armor skill adds flat armor against incoming mob shots.
  const armorSkillBonus = getSkillArmorBonus(
    db,
    character.level,
    gameData.battleConfig.skills.armor,
  );
  // v0.2-B1a: player perks feed accuracy, crits and damage. Mobs never get them.
  const playerBonuses = getCharacterPerkBonuses(db, gameData.perks.perks);
  const armorSetBonuses = getArmorSetBonuses(db, gameData.armorSets);
  playerBonuses.psiDamageMult *= armorSetBonuses.psiDamageMult;
  playerBonuses.psiHealMult *= armorSetBonuses.psiHealMult;
  // v0.2-B2a: the chosen profession feeds the same player-only formulas.
  const professionBonuses = getCharacterProfessionBonuses(
    db,
    gameData.professions?.professions ?? [],
  );
  const result = applyAction({
    state,
    action,
    config: gameData.battleConfig,
    items: gameData.items.items,
    mobs: engineMobs,
    abilities: character
      ? unlockedAbilities(gameData.abilities.abilities, character)
      : [],
    inventory: getInventory(db),
    rng,
    lang,
    weaponSkillBonus,
    weaponSkillDamageMult,
    playerBonuses,
    professionBonuses,
    armorSkillBonus,
    actorId,
    playerLevel: character.level,
  });
  if (!result.ok) return result;

  // v0.6: a mine crate is awarded to the player who opened it, not to the
  // battle host. The state already marks it opened, so a replay cannot double.
  const picked = result.crateLoot ?? result.forageLoot;
  if (picked) {
    const fit = canFitEntries(
      db,
      [{ itemId: picked.itemId, qty: picked.qty }],
      gameData.items.items,
    );
    if (!fit.ok) {
      // The state is not persisted on an error, so the crate/mushroom stays
      // available and the player can free a cell and try again.
      return { ok: false, error: fit.error };
    }
    addItem(
      db,
      picked.itemId,
      picked.qty,
      null,
      [],
      isUniqueItem(gameData.items.items.find((item) => item.id === picked.itemId)),
    );
  }
  // v0.70: eating a dish in battle also applies its persistent food buff.
  if (action.type === 'useItem') {
    const eaten = gameData.items.items.find((item) => item.id === action.itemId);
    if (eaten?.type === 'consumable' && eaten.effect.foodBuff && actor.kind === 'player') {
      const characterId = Number(actor.refId);
      if (Number.isInteger(characterId) && characterId > 0) {
        applyFoodBuff(db, characterId, eaten, Date.now());
      }
    }
  }

  // v0.5-fix: a successful player shot grows the weapon skill. Missions train
  // at half speed instead of blocking growth entirely.
  if (result.weaponCategoryHit && actor.kind === 'player') {
    const missionPenalty = state.context.missionId !== undefined ? 0.5 : 1;
    incrementSkill(
      db,
      getWeaponSkillType(result.weaponCategoryHit as WeaponCategory),
      gameData.battleConfig.skills.weapon,
      playerBonuses.skillGrowthMult * missionPenalty,
    );
  }
  // Battlefield medicine grows from using medical consumables in a fight.
  if (action.type === 'useItem' && actor.kind === 'player') {
    const used = gameData.items.items.find((item) => item.id === action.itemId);
    if (
      used?.type === 'consumable' &&
      ((used.effect.heal ?? 0) > 0 ||
        used.effect.cure.length > 0 ||
        used.tags.includes('medical'))
    ) {
      const missionPenalty = state.context.missionId !== undefined ? 0.5 : 1;
      incrementSkill(
        db,
        'medicine',
        gameData.battleConfig.skills.medicine,
        playerBonuses.skillGrowthMult * missionPenalty,
      );
    }
  }

  let finalState = result.newState;
  const logEntries = [...result.logEntries];
  // v0.66: a loud action breaks stealth for the direct target and everyone
  // close enough to hear the shot or the blast.
  if (finalState.context.missionStealth) {
    if (action.type === 'shoot' || action.type === 'throw' || action.type === 'fireFlare') {
      const center =
        action.type === 'shoot'
          ? actor.hex
          : action.to ?? actor.hex;
      alertStealthMobs({
        participants: finalState.participants,
        center,
        targetId: 'targetId' in action ? action.targetId : undefined,
      });
    }
  }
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

  // v0.54: a cleared mission wave extends the field and spawns the next room
  // instead of ending the battle. The engine already deferred victory.
  if (
    finalState.status === 'active' &&
    !finalState.participants.some(
      (participant) =>
        participant.hp > 0 &&
        participant.kind === 'mob' &&
        (participant.side ?? 'enemy') === 'enemy',
    )
  ) {
    const nextWave = spawnNextMissionWave({
      db,
      gameData,
      state: finalState,
      lang,
    });
    if (nextWave) {
      finalState = nextWave.state;
      logEntries.push(...nextWave.log);
    }
  }

  let rewards: BattleRewards | undefined;
  let rewardsByCharacterId: Record<string, BattleRewards> | undefined;
  if (finalState.status !== 'active') {
    // syncAfterBattle runs the host pipeline in host context and returns the
    // caller's own reward block, even when a joined ally ended the battle.
    const syncParams = {
      db,
      state: finalState,
      items: gameData.items.items,
      mobs: [
        ...gameData.mobs.mobs,
        ...patrolDefs(finalState),
        ...getActorMobs(db, gameData.items.items),
        ...getAgentMobs(db, gameData.items.items),
        ...garrisonMobsForState(finalState, gameData),
        ...siegeMobsForState(db, finalState, gameData),
      ],
      config: gameData.battleConfig,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang,
      rng,
      perks: gameData.perks.perks,
      professions: gameData.professions?.professions ?? [],
      quests: gameData.quests.quests,
      dungeons: gameData.dungeons.dungeons,
      missions: gameData.missions?.missions ?? [],
      militaryRanks: gameData.militaryRanks?.ranks ?? [],
      contracts: gameData.contracts?.contracts ?? [],
      armorSets: gameData.armorSets?.sets ?? [],
    };
    const sync = syncAfterBattle(syncParams);
    rewardsByCharacterId = sync.rewardsByCharacterId;
    rewards = sync.rewards;
    finalState = { ...finalState, log: [...finalState.log, ...sync.logEntries] };
    logEntries.push(...sync.logEntries);
    markActorsDeadForBattle(
      db,
      finalState.status,
      finalState.participants
        .filter((participant) => participant.kind === 'mob')
        .map((participant) => participant.refId),
    );
    // v0.33: a simulated player killed in a real battle leaves the world for a
    // few hours and comes back weaker.
    markAgentsDeadForBattle(db, finalState, rng);
    // Stage 7: the battle location respawns its mobs after the fight.
    // v0.2-C2b-fix: only a real dungeon battle skips the respawn timer; an
    // overworld encounter at a dungeon entrance is a normal fight.
    if (!isDungeonBattle(finalState) && finalState.context.missionRunId === undefined) {
      const spawnCfg = gameData.battleConfig.spawn;
      markRespawn(
        db,
        finalState.context.locationId,
        randInt(spawnCfg.respawnMinMinutes, spawnCfg.respawnMaxMinutes, rng),
      );
    }
  }

  finalState = stampPvpDeadline(state, finalState);
  updateBattleState(db, finalState);
  if (action.type === 'useItem' || action.type === 'throw') {
    removeItem(db, action.inventoryId, 1);
  }
  return { ok: true, state: finalState, logEntries, rewards, rewardsByCharacterId };
}

export interface ExpirePvpRoundParams {
  db: Database.Database;
  gameData: GameData;
  state: BattleState;
  lang: Lang;
  now?: number;
  rng?: () => number;
}

export interface ExpirePvpRoundResult {
  state: BattleState;
  logEntries: BattleLogEntry[];
  rewards?: BattleRewards;
  rewardsByCharacterId?: Record<string, BattleRewards>;
  changed: boolean;
}

/**
 * v0.96: when the 60-second PvP round deadline passes, every remaining player
 * turn in the round is ended through the normal endTurn path, so the enemy
 * phase, round increment and any battle sync run exactly as usual.
 */
export function expirePvpRound(params: ExpirePvpRoundParams): ExpirePvpRoundResult {
  const { db, gameData, state, lang } = params;
  const now = params.now ?? Date.now();
  if (!isPvpDeadlineDue(state, now)) {
    return { state, logEntries: [], changed: false };
  }
  const stamp = new Date(now).toISOString();
  const timeoutEntry: BattleLogEntry = {
    round: state.round,
    actor: 'system',
    type: 'info',
    text: t('battle.log.pvp_timeout', lang, { seconds: PVP_ROUND_SECONDS }),
    createdAt: stamp,
  };
  let current: BattleState = {
    ...state,
    log: [...state.log, timeoutEntry],
    updatedAt: stamp,
  };
  const logEntries: BattleLogEntry[] = [timeoutEntry];
  let rewards: BattleRewards | undefined;
  let rewardsByCharacterId: Record<string, BattleRewards> | undefined;
  const startRound = state.round;
  const maxSteps = state.participants.length + 2;
  let steps = 0;
  while (
    current.status === 'active' &&
    current.phase === 'player_turn' &&
    current.round === startRound &&
    steps < maxSteps
  ) {
    steps += 1;
    const actor = current.participants.find(
      (participant) => participant.id === current.currentActorId,
    );
    if (!actor || actor.kind !== 'player') break;
    const characterId = Number(actor.refId);
    const ctxId = Number.isInteger(characterId) && characterId > 0 ? characterId : null;
    const outcome = runWithCharacter(ctxId, () =>
      processBattleAction({
        db,
        gameData,
        state: current,
        action: { type: 'endTurn' },
        lang,
        rng: params.rng,
      }),
    );
    if (!outcome.ok) break;
    current = outcome.state;
    logEntries.push(...outcome.logEntries);
    if (outcome.rewards) rewards = outcome.rewards;
    if (outcome.rewardsByCharacterId) {
      rewardsByCharacterId = outcome.rewardsByCharacterId;
    }
    if (current.status !== 'active') break;
  }
  if (logEntries.length === 1) {
    current = stampPvpDeadline(current, current, now);
    updateBattleState(db, current);
  }
  return {
    state: current,
    logEntries,
    rewards,
    rewardsByCharacterId,
    changed: true,
  };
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
  const syncParams = {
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
    professions: gameData.professions?.professions ?? [],
    quests: gameData.quests.quests,
    dungeons: gameData.dungeons.dungeons,
    missions: gameData.missions?.missions ?? [],
    militaryRanks: gameData.militaryRanks?.ranks ?? [],
    armorSets: gameData.armorSets?.sets ?? [],
  };
  const sync = syncAfterBattle(syncParams);
  const state = stampPvpDeadline(
    params.state,
    { ...base, log: [...base.log, ...sync.logEntries] },
  );
  if (!isDungeonBattle(state) && state.context.missionRunId === undefined) {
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
