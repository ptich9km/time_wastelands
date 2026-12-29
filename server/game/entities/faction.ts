// v0.5: four territorial factions, their alliances, repeatable road contracts
// and patrol encounters. v0.6 Spec-15: guilds share the reputation table but
// are not territorial factions.

import type Database from 'better-sqlite3';
import {
  addFrontTokens,
  addHeat,
  heatEncounterChance,
} from './faction-front';
import { activeCharacterId } from '../../db/context';
import {
  addReputation,
  getContract,
  getGuildMembershipIds,
  getMembership,
  getReputationMap,
  setContract,
} from '../../db/faction-repo';
import type { Mob } from '../../schemas/mobs';
import { npcEndForLevel, npcRoleFromMob, withNpcEndAndHp } from './npc-stats';
import {
  deriveMobMunitions,
  patrolLauncherIdForLevel,
} from '../battle/mob-munitions';
import {
  ALL_FACTIONS,
  FACTIONS,
  FACTION_IDS,
  GUILDS,
  GUILD_IDS,
  GUILD_JOIN_COST,
  PATROL_MOBS,
  type FactionContract,
  type FactionDef,
  type FactionNpc,
  type GuildFactionDef,
  type TerritorialFactionDef,
} from '../../data/factions';

export {
  ALL_FACTIONS,
  FACTIONS,
  FACTION_IDS,
  GUILDS,
  GUILD_IDS,
  GUILD_JOIN_COST,
  PATROL_MOBS,
};
export type {
  FactionContract,
  FactionDef,
  FactionNpc,
  GuildFactionDef,
  TerritorialFactionDef,
};

/**
 * v0.35: a road patrol scales with the location band. The base definitions are
 * level 4; a level-22 zone sends a level-22 patrol with matching HP and damage.
 */
export function scalePatrolMob(mob: Mob, level: number): Mob {
  const target = Math.max(1, Math.min(22, Math.round(level)));
  if (target <= mob.level) return mob;
  const mult = target / Math.max(1, mob.level);
  const scaled: Mob = {
    ...mob,
    level: target,
    stats: {
      str: Math.round(mob.stats.str * mult),
      agi: Math.round(mob.stats.agi * mult),
      int: Math.round(mob.stats.int * mult),
      end: mob.stats.end,
      per: Math.round(mob.stats.per * mult),
      intel: Math.round(mob.stats.intel * mult),
    },
    attack: {
      ...mob.attack,
      min: Math.round(mob.attack.min * mult ** 0.9),
      max: Math.round(mob.attack.max * mult ** 0.9),
      pen: Math.min(90, mob.attack.pen + Math.round((target - mob.level) * 1.5)),
    },
    loot: {
      ...mob.loot,
      guaranteed: [
        {
          itemId: 'army_tag',
          weight: 1,
          qty: [1 + Math.floor(target / 4), 3 + Math.floor(target / 2)],
        },
        ...mob.loot.guaranteed.filter((entry) => entry.itemId !== 'army_tag'),
      ],
    },
    tags: [...mob.tags, 'scaled'],
  };
  const launcher = patrolLauncherIdForLevel(mob.id, target);
  if (launcher) {
    scaled.equipment = {
      weaponId: launcher.id,
      armor: { head: null, torso: null, arms: null, legs: null },
    };
  }
  const munitions = deriveMobMunitions({
    level: target,
    tags: scaled.tags,
    launcher: Boolean(launcher),
  });
  if (munitions) scaled.munitions = munitions;
  return withNpcEndAndHp(
    scaled,
    npcEndForLevel(target, npcRoleFromMob(mob)),
    Math.round(mob.hp * mult ** 1.15),
  );
}

export function getPatrolMob(id: string, level?: number): Mob | null {
  const mob = PATROL_MOBS[id] ?? null;
  if (!mob || level === undefined) return mob;
  return scalePatrolMob(mob, level);
}

export function getPatrolMobs(): Mob[] {
  return Object.values(PATROL_MOBS);
}

export interface FactionState {
  id: string;
  kind: 'territorial' | 'guild';
  nameKey: string;
  icon: string;
  baseLocationId: string;
  shopId: string | null;
  allyId: string | null;
  defaultWeaponId: string | null;
  starterWeaponId: string | null;
  joinQuestId: string | null;
  reputation: number;
  contract: (FactionContract & { progress: number; completed: number }) | null;
  member: boolean;
  /** v1.96: the character is not a member yet but is running this faction's enlistment chain. */
  candidate: boolean;
}

export function getFaction(id: string): FactionDef | null {
  return ALL_FACTIONS.find((faction) => faction.id === id) ?? null;
}

export function getTerritorialFaction(id: string): TerritorialFactionDef | null {
  return FACTIONS.find((faction) => faction.id === id) ?? null;
}

export function getGuild(id: string): GuildFactionDef | null {
  return GUILDS.find((guild) => guild.id === id) ?? null;
}

export function isGuildFaction(id: string): boolean {
  return GUILD_IDS.includes(id);
}

export function getGuildByContactNpc(npcId: string): GuildFactionDef | null {
  return GUILDS.find((guild) => guild.contactNpcId === npcId) ?? null;
}

/** Reads the `faction:<id>` tag from an item; null for untagged goods. */
export function factionIdOfTags(tags: readonly string[] | undefined): string | null {
  const tag = (tags ?? []).find((value) => value.startsWith('faction:'));
  return tag ? tag.slice('faction:'.length) : null;
}

export function getFactionStates(db: Database.Database): FactionState[] {
  const reputation = getReputationMap(db);
  const guildMemberships = new Set(getGuildMembershipIds(db));
  // v1.96: candidate = the enlistment chain (intro/oath) is taken but the
  // character has not joined the faction yet.
  const membership = getMembership(db);
  const chainRows = db
    .prepare(
      `SELECT quest_id, status FROM character_quests
       WHERE character_id = ? AND status IN ('active', 'completed')`,
    )
    .all(activeCharacterId(db) ?? -1) as Array<{ quest_id: string; status: string }>;
  const chainFactions = new Set<string>();
  for (const faction of FACTIONS) {
    const inChain = chainRows.some(
      (row) =>
        (row.quest_id === faction.joinQuestId || row.quest_id === `faction_oath_${faction.id}`) &&
        (row.status === 'active' || row.status === 'completed'),
    );
    if (inChain) chainFactions.add(faction.id);
  }
  return ALL_FACTIONS.map((faction) => {
    if (faction.kind === 'guild') {
      return {
        id: faction.id,
        kind: 'guild' as const,
        nameKey: faction.nameKey,
        icon: faction.icon,
        baseLocationId: faction.baseLocationId,
        shopId: faction.shopId ?? null,
        allyId: null,
        defaultWeaponId: null,
        starterWeaponId: null,
        joinQuestId: null,
        reputation: reputation[faction.id] ?? 0,
        contract: null,
        member: guildMemberships.has(faction.id),
        candidate: false,
      };
    }
    const contract = getContract(db, faction.id);
    return {
      id: faction.id,
      kind: 'territorial' as const,
      nameKey: faction.nameKey,
      icon: faction.icon,
      baseLocationId: faction.baseLocationId,
      shopId: faction.shopId ?? null,
      allyId: faction.allyId,
      defaultWeaponId: faction.defaultWeaponId,
      starterWeaponId: faction.starterWeaponId,
      joinQuestId: faction.joinQuestId,
      reputation: reputation[faction.id] ?? 0,
      contract: {
        ...faction.contract,
        progress: contract.progress,
        completed: contract.completed,
      },
      member: membership === faction.id,
      candidate: membership === null && chainFactions.has(faction.id),
    };
  });
}

export interface AttackResult {
  reputation: Record<string, number>;
  completedContracts: Array<{ factionId: string; repReward: number }>;
}

/**
 * Applies one attack on a faction patrol: the victim loses reputation, and
 * every faction whose contract targets the victim advances by one. A completed
 * contract pays its reputation reward and resets to a fresh repeatable cycle.
 */
export function recordFactionAttack(
  db: Database.Database,
  attackedFactionId: string,
): AttackResult {
  const victim = getTerritorialFaction(attackedFactionId);
  if (!victim) return { reputation: {}, completedContracts: [] };

  addReputation(db, victim.id, -victim.repPerAttack);
  // v0.31: the victim now hunts the character harder, and every faction whose
  // contract targets the victim earns a front token for the kill.
  addHeat(db, victim.id, 1);
  // v1.47: a character's own faction also pays a front token for every kill of
  // a hostile faction (non-own, non-ally), not only for its one contract target.
  // Example: Soviet kills of Europe used to pay only China (Europe is China's
  // contract target) while the Soviet card stayed at 0.
  const characterRow = db
    .prepare('SELECT faction_id FROM characters WHERE id = ?')
    .get(activeCharacterId(db)) as { faction_id: string | null } | undefined;
  const ownFaction = characterRow?.faction_id
    ? getTerritorialFaction(characterRow.faction_id)
    : null;
  const ownIsHostileToVictim =
    ownFaction !== null &&
    ownFaction.id !== victim.id &&
    ownFaction.allyId !== victim.id &&
    victim.allyId !== ownFaction.id;
  for (const faction of FACTIONS) {
    if (
      faction.contract.targetFactionId === victim.id ||
      (ownIsHostileToVictim && ownFaction !== null && faction.id === ownFaction.id)
    ) {
      addFrontTokens(db, faction.id, 1);
    }
  }

  const completedContracts: AttackResult['completedContracts'] = [];
  for (const faction of FACTIONS) {
    if (faction.contract.targetFactionId !== victim.id) continue;
    const row = getContract(db, faction.id);
    let progress = row.progress + 1;
    let completed = row.completed;
    if (progress >= faction.contract.count) {
      progress = 0;
      completed += 1;
      addReputation(db, faction.id, faction.contract.repReward);
      completedContracts.push({ factionId: faction.id, repReward: faction.contract.repReward });
    }
    setContract(db, faction.id, progress, completed);
  }

  return { reputation: getReputationMap(db), completedContracts };
}

export const ROAD_ENCOUNTER_CHANCE = 0.22;

export interface RoadEncounter {
  factionId: string;
  factionNameKey: string;
  icon: string;
  npcId: string;
  nameKey: string;
  lineKey: string;
  mobId: string;
}

function stalkerEncounter(): RoadEncounter {
  const guild = getGuild('free_stalkers');
  return {
    factionId: guild?.id ?? 'free_stalkers',
    factionNameKey: guild?.nameKey ?? 'faction.free_stalkers.name',
    icon: guild?.icon ?? '🎯',
    npcId: 'stalker_patrol',
    nameKey: 'mob.stalker_patrol.name',
    lineKey: 'ui.encounter.stalker.line',
    mobId: 'stalker_patrol',
  };
}

function toRoadEncounter(faction: TerritorialFactionDef): RoadEncounter {
  return {
    factionId: faction.id,
    factionNameKey: faction.nameKey,
    icon: faction.icon,
    npcId: faction.npc.id,
    nameKey: faction.npc.nameKey,
    lineKey: faction.npc.lineKey,
    mobId: faction.npc.mobId,
  };
}

/** Picks a random faction patrol for the road; null when the roll fails. */
export function rollRoadEncounter(
  rng: () => number = Math.random,
  heat: Record<string, number> = {},
  location?: { levelRange: [number, number] },
  chanceMultiplier = 1,
  characterFactionId: string | null = null,
): RoadEncounter | null {
  const totalHeat = FACTIONS.reduce((sum, faction) => sum + (heat[faction.id] ?? 0), 0);
  // v0.31: heat raises the chance a patrol is waiting and weights the pick
  // toward the faction that hunts the character hardest.
  // v0.95: outlaw / weight-debuff characters meet raiders twice as often.
  // v1.48: a faction member never meets their own faction or its ally on the
  // road; heat weights only hostile candidate patrols.
  const chance = Math.min(
    0.95,
    heatEncounterChance(ROAD_ENCOUNTER_CHANCE, totalHeat) *
      Math.max(1, chanceMultiplier),
  );
  if (rng() >= chance) return null;
  // v0.35: deep zones are stalker country, not faction checkpoints.
  if (location && location.levelRange[1] >= 13 && rng() < 0.35) {
    return stalkerEncounter();
  }
  const ownFaction = characterFactionId
    ? getTerritorialFaction(characterFactionId)
    : null;
  const candidates = FACTIONS.filter((faction) => {
    if (!ownFaction) return true;
    return (
      faction.id !== ownFaction.id &&
      faction.allyId !== ownFaction.id &&
      ownFaction.allyId !== faction.id
    );
  });
  if (candidates.length === 0) return null;
  const weights = candidates.map((faction) => 1 + (heat[faction.id] ?? 0));
  const total = weights.reduce((sum, value) => sum + value, 0);
  let roll = rng() * total;
  let index = candidates.length - 1;
  for (let i = 0; i < weights.length; i += 1) {
    roll -= weights[i];
    if (roll < 0) {
      index = i;
      break;
    }
  }
  return toRoadEncounter(candidates[index] ?? candidates[0]);
}

/** Assassin contracts force the next road encounter onto their target. */
export function forcedRoadEncounter(factionId: string): RoadEncounter | null {
  const faction = getTerritorialFaction(factionId);
  return faction ? toRoadEncounter(faction) : null;
}

export function findRoadEncounterNpc(
  npcId: string,
): { faction: FactionDef; npc: FactionNpc } | null {
  if (npcId === 'stalker_patrol') {
    const guild = getGuild('free_stalkers');
    if (!guild) return null;
    return {
      faction: guild,
      npc: {
        id: 'stalker_patrol',
        nameKey: 'mob.stalker_patrol.name',
        lineKey: 'ui.encounter.stalker.line',
        mobId: 'stalker_patrol',
      },
    };
  }
  for (const faction of FACTIONS) {
    if (faction.npc.id === npcId) return { faction, npc: faction.npc };
  }
  return null;
}
