// v0.5: four territorial factions, their alliances, repeatable road contracts
// and patrol encounters. v0.6 Spec-15: guilds share the reputation table but
// are not territorial factions.

import type Database from 'better-sqlite3';
import {
  addReputation,
  getContract,
  getReputationMap,
  setContract,
} from '../../db/faction-repo';
import type { Mob } from '../../schemas/mobs';
import {
  ALL_FACTIONS,
  FACTIONS,
  FACTION_IDS,
  GUILDS,
  GUILD_IDS,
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
  PATROL_MOBS,
};
export type {
  FactionContract,
  FactionDef,
  FactionNpc,
  GuildFactionDef,
  TerritorialFactionDef,
};

export function getPatrolMob(id: string): Mob | null {
  return PATROL_MOBS[id] ?? null;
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
export function rollRoadEncounter(rng: () => number = Math.random): RoadEncounter | null {
  if (rng() >= ROAD_ENCOUNTER_CHANCE) return null;
  const faction = FACTIONS[Math.floor(rng() * FACTIONS.length)] ?? FACTIONS[0];
  return toRoadEncounter(faction);
}

/** Assassin contracts force the next road encounter onto their target. */
export function forcedRoadEncounter(factionId: string): RoadEncounter | null {
  const faction = getTerritorialFaction(factionId);
  return faction ? toRoadEncounter(faction) : null;
}

export function findRoadEncounterNpc(npcId: string): { faction: TerritorialFactionDef; npc: FactionNpc } | null {
  for (const faction of FACTIONS) {
    if (faction.npc.id === npcId) return { faction, npc: faction.npc };
  }
  return null;
}
