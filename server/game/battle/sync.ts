// Stage 6a: persist the consequences of a finished battle (HP, XP, level,
// ammo, loot and defeat penalty). The battle session stores a sync timestamp
// and its rewards so a repeated call cannot award them twice.

import type Database from 'better-sqlite3';
import type { Character } from '../entities/character';
import type { Item } from '../../schemas/items';
import type { Mob } from '../../schemas/mobs';
import type { WorldFile } from '../../schemas/world';
import type { BattleConfig, SpawnGoldenConfig } from '../../schemas/battle_config';
import { DEFAULT_SPAWN_GOLDEN, spawnConfigGolden } from '../../schemas/battle_config';
import type { LevelTable } from '../../schemas/level_table';
import type { Perk } from '../../schemas/perks';
import type { Profession } from '../../schemas/professions';
import type { Quest } from '../../schemas/quests';
import type { Lang } from '../../i18n';
import { t } from '../../i18n';
import { getCharacter, updateCharacter } from '../../db/character-repo';
import {
  addItem,
  setItemCondition,
} from '../../db/inventory-repo';
import { settleAmmoAfterBattle } from './ammo-settlement';
import { getSyncStatus, markSynced } from '../../db/battle-repo';
import { runWithCharacter } from '../../db/context';
import { applyLevelUp, xpToNextLevel } from './formulas';
import { battleVictoryXp } from './engine';
import { getCharacterPerkBonuses } from '../entities/perk';
import { getCharacterProfessionBonuses } from '../entities/profession';
import { incrementSkill } from '../entities/skills';
import { onKill } from '../entities/quest';
import { recordFactionAttack } from '../entities/faction';
import {
  completeDungeon,
  exitDungeon,
  getActiveRun,
  getDungeon,
} from '../entities/dungeon';
import type { Dungeon } from '../../schemas/dungeons';
import type { BattleState, BattleLogEntry } from './state';
import {
  RESOURCE_IDS,
  applyResourcePity,
  emptyResourceStreaks,
  rollResourceDrops,
  type ResourceStreaks,
} from './resources';

// Re-exported for callers that only need the type.
export interface LootReward {
  itemId: string;
  qty: number;
}

export interface BattleRewards {
  xp: number;
  loot: LootReward[];
  levelUp: boolean;
  newLevel?: number;
  moneyLost?: number;
}

export interface SyncAfterBattleResult {
  character: Character;
  rewards: BattleRewards;
  logEntries: BattleLogEntry[];
}

export interface SyncAfterBattleParams {
  db: Database.Database;
  state: BattleState;
  items: Item[];
  mobs: Mob[];
  config: BattleConfig;
  levelTable: LevelTable;
  world: WorldFile;
  lang: Lang;
  rng?: () => number;
  // v0.2-B1a: perk definitions for the XP multiplier (optional for old callers).
  perks?: Perk[];
  // v0.2-B2a: profession definitions for loot and flat HP/AP on level up.
  professions?: Profession[];
  // v0.2-C1a: quest definitions for the kill/fetch progress hooks.
  quests?: Quest[];
  // v0.2-C2b-fix: dungeon catalog for the room auto-advance after a win.
  dungeons?: Dungeon[];
}

function emptyRewards(): BattleRewards {
  return { xp: 0, loot: [], levelUp: false };
}

/** Applies accumulated wear counters to the player's inventory rows. */
function applyWear(
  db: Database.Database,
  player: BattleState['participants'][number] | undefined,
  items: Item[],
  config: BattleConfig,
  rng: () => number,
): void {
  if (!player) return;
  const cfg = config.itemCondition;
  const weaponRowId = player.equipment.weaponInventoryId;
  if (weaponRowId && player.weaponCondition) {
    const weapon = player.equipment.weaponId
      ? items.find((item) => item.id === player.equipment.weaponId)
      : undefined;
    let wear = 0;
    if (weapon?.type === 'weapon' && weapon.weaponCategory === 'melee') {
      wear = (player.weaponHits ?? 0) * cfg.meleeWearPerHit;
    } else {
      for (let i = 0; i < (player.weaponShots ?? 0); i++) {
        if (rng() < cfg.shotWearChance) wear += 1;
      }
    }
    const current = Math.max(0, player.weaponCondition.current - wear);
    setItemCondition(db, weaponRowId, current, player.weaponCondition.max);
  }
  for (const zone of ['head', 'torso', 'arms', 'legs'] as const) {
    const condition = player.armorCondition?.[zone];
    const id = player.equipment.armorInventoryIds?.[zone];
    const hits = player.armorHits?.[zone] ?? 0;
    if (!condition || !id || hits <= 0) continue;
    const current = Math.max(0, condition.current - hits * cfg.armorWearPerHit);
    setItemCondition(db, id, current, condition.max);
  }
}

function rollLootQty(entry: { qty?: [number, number] }, rng: () => number): number {
  const [min, max] = entry.qty ?? [1, 1];
  return min + Math.floor(rng() * (max - min + 1));
}

function loadResourceStreaks(db: Database.Database, characterId: number): ResourceStreaks {
  const streaks = emptyResourceStreaks();
  const stmt = db.prepare('SELECT value FROM meta WHERE key = ?');
  for (const itemId of RESOURCE_IDS) {
    const row = stmt.get(`resource_dry:${characterId}:${itemId}`) as
      | { value: string }
      | undefined;
    const value = row ? Number(row.value) : 0;
    streaks[itemId] = Number.isFinite(value) ? Math.max(0, value) : 0;
  }
  return streaks;
}

function saveResourceStreaks(
  db: Database.Database,
  characterId: number,
  streaks: ResourceStreaks,
): void {
  const stmt = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)');
  for (const itemId of RESOURCE_IDS) {
    stmt.run(`resource_dry:${characterId}:${itemId}`, String(streaks[itemId]));
  }
}

function collectLoot(
  state: BattleState,
  mobs: Mob[],
  rng: () => number,
  lootBonusMult = 1,
  golden: SpawnGoldenConfig = DEFAULT_SPAWN_GOLDEN,
): LootReward[] {
  const totals = new Map<string, number>();
  for (const participant of state.participants) {
    if (participant.kind !== 'mob' || participant.hp > 0) continue;
    const mob = mobs.find((m) => m.id === participant.refId);
    if (!mob) continue;
    const add = (itemId: string, qty: number) => {
      totals.set(itemId, (totals.get(itemId) ?? 0) + qty);
    };
    for (const entry of mob.loot.guaranteed) {
      add(entry.itemId, rollLootQty(entry, rng));
    }
    const isGolden = participant.isGolden === true;
    for (const rare of mob.loot.rare) {
      // Stage 7: the elite rare-loot bonus applies only to actual elites.
      // v0.4: golden mobs use their own (much larger) bonus instead.
      const bonus = isGolden
        ? golden.rareChanceBonus
        : participant.isElite === true
          ? (mob.elite?.rareChanceBonus ?? 0)
          : 0;
      const chance = Math.min(1, rare.weight / 100 + bonus);
      if (rng() < chance) add(rare.itemId, rollLootQty(rare, rng));
    }
    // v0.4: golden-only table, rolled independently of the mob's own rares.
    if (isGolden) {
      for (const entry of golden.bonusLoot) {
        if (rng() < Math.min(1, entry.weight / 100)) {
          add(entry.itemId, rollLootQty(entry, rng));
        }
      }
    }
    // v0.5: common resources are rolled for every defeated mob independently
    // of its hand-authored loot table; quantity scales with level and danger.
    for (const drop of rollResourceDrops(mob, rng, {
      isElite: participant.isElite === true,
      isGolden,
    })) {
      add(drop.itemId, drop.qty);
    }
  }
  // v0.2-B2a: the scavenger profession increases the amount of loot, rounded
  // per aggregated item stack.
  return [...totals].map(([itemId, qty]) => ({
    itemId,
    qty: Math.max(1, Math.round(qty * lootBonusMult)),
  }));
}

/**
 * v0.2-C2b-fix: applies the dungeon outcome of a won room inside the sync
 * transaction — advance to the next room, or complete the run on the boss room
 * and add its guaranteed loot to the battle rewards. The run is matched by id,
 * so a battle that belongs to an already closed run advances nothing.
 */
function advanceDungeonAfterVictory(
  db: Database.Database,
  state: BattleState,
  dungeons: Dungeon[],
  rewards: BattleRewards,
): void {
  const runId = state.context.dungeonRunId;
  if (runId === undefined) return;
  const run = getActiveRun(db);
  if (!run || run.id !== runId) return;
  const dungeon = getDungeon(run.dungeonId, dungeons);
  if (!dungeon) return;

  const room = state.context.dungeonRoom ?? run.currentRoom;
  if (room === dungeon.rooms.length - 1) {
    const done = completeDungeon(db, run, dungeon, null);
    if (done.ok) rewards.loot.push(...done.rewards.items);
    return;
  }
  // The room must still be the run's current one: a stale id cannot advance.
  if (room !== run.currentRoom) return;
  db.prepare(
    `UPDATE dungeon_runs SET current_room = current_room + 1
     WHERE id = ? AND status = 'active'`,
  ).run(run.id);
}

/**
 * Applies the battle outcome exactly once. A stored sync marker short-circuits
 * repeated calls from REST/WS or from a reconnected client.
 */
export function syncAfterBattle(params: SyncAfterBattleParams): SyncAfterBattleResult {
  const { db, state, items, mobs, config, levelTable, world, lang } = params;
  const rng = params.rng ?? Math.random;

  return db.transaction(() => {
    const hostId = state.context.hostCharacterId;
    const current = hostId ? getCharacter(db, hostId) : getCharacter(db);
    if (!current) throw new Error('syncAfterBattle: character_not_found');

    const saved = getSyncStatus(db, state.id);
    if (saved?.syncedAt) {
      return { character: current, rewards: saved.rewards ?? emptyRewards(), logEntries: [] };
    }
    if (state.status === 'active') {
      return { character: current, rewards: emptyRewards(), logEntries: [] };
    }

    const player = state.participants.find(
      (p) => p.kind === 'player' && p.id === 'player',
    ) ?? state.participants.find((p) => p.kind === 'player' && p.side !== 'enemy');
    const now = new Date().toISOString();
    const entries: BattleLogEntry[] = [];
    const log = (text: string) =>
      entries.push({ round: state.round, actor: 'system', type: 'system', text, createdAt: now });

    let character = current;
    const rewards = emptyRewards();

    // v0.5-fix: settle ammo before any loot is added. The starting-row
    // snapshot cannot distinguish merged loot of the same caliber, and defeat
    // must consume ammo too.
    {
      const weaponId = player?.equipment.weaponId;
      const weapon = weaponId ? items.find((i) => i.id === weaponId) : undefined;
      const settlement = settleAmmoAfterBattle(db, player, weapon, items);
      if (settlement.drained) log(t('battle.log.ammo_empty', lang, {}));
    }

    if (state.status === 'victory') {
      // v0.2-B1a-fix: the same bonuses drive XP and the persisted HP/AP on
      // level up, so they are computed once.
      const perkBonuses = getCharacterPerkBonuses(db, params.perks ?? []);
      const professionBonuses = getCharacterProfessionBonuses(
        db,
        params.professions ?? [],
      );
      const xp = battleVictoryXp({
        state,
        mobs,
        playerLevel: current.level,
        config,
        xpBonusMult: perkBonuses.xpBonusMult,
      });
      rewards.xp = xp;
      if (xp > 0) log(t('battle.log.xp_reward', lang, { xp }));

      let newXp = current.xp + xp;
      let levelable = {
        str: current.str,
        agi: current.agi,
        int: current.int,
        end: current.end,
        per: current.per,
        intel: current.intel,
        hp: player?.hp ?? current.hp_current,
        hpMax: current.hp_max,
        apMax: current.ap_max,
        level: current.level,
        perkPoints: current.perk_points,
      };
      const maxLevel = Math.max(...levelTable.levels.map((l) => l.level));
      while (
        levelable.level < maxLevel &&
        newXp >= xpToNextLevel({ level: levelable.level, config: config.xp })
      ) {
        const need = xpToNextLevel({ level: levelable.level, config: config.xp });
        const up = applyLevelUp({
          character: levelable,
          newLevel: levelable.level + 1,
          levelTable,
          perkBonuses,
          professionBonuses,
        });
        if (!up.leveled) break;
        levelable = up.character;
        newXp -= need;
        log(t('battle.log.level_up', lang, { level: levelable.level }));
      }
      rewards.levelUp = levelable.level > current.level;
      if (rewards.levelUp) rewards.newLevel = levelable.level;

      // v0.5: only a won fight against a faction patrol/actor costs reputation.
      // Starting and abandoning a fight no longer farms the contract counter.
      if (state.context.factionVictimId) {
        recordFactionAttack(db, state.context.factionVictimId);
      }

      rewards.loot = collectLoot(
        state,
        mobs,
        rng,
        professionBonuses.lootBonusMult,
        spawnConfigGolden(config.spawn),
      );
      // Anti-dry-streak: a resource missing for three victories is forced once.
      const streaks = loadResourceStreaks(db, current.id);
      const forced = applyResourcePity(rewards.loot, streaks);
      if (forced.length > 0) rewards.loot.push(...forced);
      saveResourceStreaks(db, current.id, streaks);
      // Stage 10b: the lore line is logged only when a tag actually dropped.
      if (rewards.loot.some((reward) => reward.itemId === 'army_tag')) {
        const carrier = state.participants
          .filter((p) => p.kind === 'mob' && p.hp <= 0)
          .map((p) => mobs.find((m) => m.id === p.refId))
          .find(
            (m) =>
              m?.loot.guaranteed.some((g) => g.itemId === 'army_tag') ||
              m?.loot.rare.some((r) => r.itemId === 'army_tag'),
          );
        if (carrier) {
          log(t('battle.log.loot_army_tag', lang, { mob: t(carrier.nameKey, lang) }));
        }
      }
      // v0.4: one line per defeated golden mob, before the loot summary.
      for (const participant of state.participants) {
        if (participant.kind !== 'mob' || participant.isGolden !== true) continue;
        const goldenMob = mobs.find((m) => m.id === participant.refId);
        if (!goldenMob) continue;
        log(t('battle.log.loot_golden', lang, { mob: t(goldenMob.nameKey, lang) }));
      }
      // v0.5-fix: settle ammo before adding loot. The starting-row snapshot
      // cannot distinguish merged loot of the same caliber, so the write-back
      // must happen while the inventory still holds only the starting rows.
      {
        const weaponId = player?.equipment.weaponId;
        const weapon = weaponId ? items.find((i) => i.id === weaponId) : undefined;
        const settlement = settleAmmoAfterBattle(db, player, weapon, items);
        if (settlement.drained) log(t('battle.log.ammo_empty', lang, {}));
      }

      if (rewards.loot.length > 0) {
        const names = rewards.loot
          .map((reward) => `${reward.itemId} ×${reward.qty}`)
          .join(', ');
        log(t('battle.log.loot', lang, { loot: names }));
        for (const reward of rewards.loot) {
          const rewardItem = items.find((item) => item.id === reward.itemId);
          addItem(
            db,
            reward.itemId,
            reward.qty,
            null,
            params.quests ?? [],
            rewardItem?.type === 'weapon' || rewardItem?.type === 'armor',
          );
        }
      }

      // v0.2-C1a: one kill objective tick per defeated mob (5 rats → +5).
      if (params.quests && params.quests.length > 0) {
        const killed = new Map<string, number>();
        for (const participant of state.participants) {
          if (participant.kind !== 'mob' || participant.hp > 0 || !participant.refId) continue;
          killed.set(participant.refId, (killed.get(participant.refId) ?? 0) + 1);
        }
        for (const [mobId, count] of killed) {
          onKill(db, mobId, count, params.quests);
        }
      }

      character = updateCharacter(db, {
        id: current.id,
        xp: newXp,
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
        psi_current: player?.psi ?? current.psi_current,
      });

      // v0.2-C2b-fix: room progression is part of the battle outcome. The run
      // advances (or completes on the boss room) inside the same transaction,
      // so the client no longer has to hint the cleared room.
      advanceDungeonAfterVictory(db, state, params.dungeons ?? [], rewards);
    } else if (state.status === 'defeat') {
      const moneyLost = current.money - Math.floor(current.money * 0.9);
      rewards.moneyLost = moneyLost;
      character = updateCharacter(db, {
        id: current.id,
        hp_current: 1,
        money: Math.floor(current.money * 0.9),
        location_id: world.startLocationId,
        psi_current: player?.psi ?? current.psi_current,
      });
      // v0.2-C2a: a defeat ends the dungeon run — the player is already in the
      // starting city, so the run cannot be resumed.
      const activeRun = getActiveRun(db);
      if (activeRun) {
        exitDungeon(db, activeRun, 'failed');
      }
    } else {
      character = updateCharacter(db, {
        id: current.id,
        hp_current: player?.hp ?? 0,
        psi_current: player?.psi ?? current.psi_current,
      });
    }

    // v0.2-B3: armor is learned by taking hits — exactly one use per battle
    // in which the player lost HP, regardless of the number of hits.
    if (player && player.hp < current.hp_current) {
      incrementSkill(db, 'armor', config.skills.armor.growUses);
    }

    applyWear(db, player, items, config, rng);

    // v0.6-LAN: joined characters keep their HP/ammo even though the full
    // reward pipeline still belongs to the battle host. Loot/XP for joiners is
    // a later slice; this prevents a co-op fight from leaving stale rows.
    for (const participant of state.participants) {
      if (participant.kind !== 'player' || participant.id === 'player') continue;
      const characterId = Number(participant.refId);
      if (!Number.isInteger(characterId) || characterId <= 0) continue;
      const row = getCharacter(db, characterId);
      if (!row) continue;
      runWithCharacter(characterId, () => {
        const weaponId = participant.equipment.weaponId;
        const weapon = weaponId ? items.find((item) => item.id === weaponId) : undefined;
        settleAmmoAfterBattle(db, participant, weapon, items);
        const lost =
          (participant.side !== 'enemy' && state.status === 'defeat') ||
          (participant.side === 'enemy' && state.status === 'victory');
        updateCharacter(db, {
          id: characterId,
          hp_current: lost ? 1 : Math.max(1, participant.hp),
          psi_current: participant.psi ?? row.psi_current,
          ...(lost && participant.side !== 'enemy'
            ? {
                money: Math.floor(row.money * 0.9),
                location_id: world.startLocationId,
              }
            : {}),
        });
      });
    }

    markSynced(db, state.id, rewards);
    return { character, rewards, logEntries: entries };
  })();
}
