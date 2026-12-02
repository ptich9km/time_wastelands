// v0.5: four factions, their alliances, repeatable road contracts and patrol
// encounters. Ids match the `faction:<id>` item tags and the shop departments.

import type Database from 'better-sqlite3';
import {
  addReputation,
  getContract,
  getReputationMap,
  setContract,
} from '../../db/faction-repo';
import type { Mob } from '../../schemas/mobs';

export interface FactionContract {
  targetFactionId: string;
  count: number;
  repReward: number;
}

export interface FactionNpc {
  id: string;
  nameKey: string;
  lineKey: string;
  mobId: string;
}

export interface FactionDef {
  id: string;
  nameKey: string;
  icon: string;
  allyId: string;
  defaultWeaponId: string;
  repPerAttack: number;
  contract: FactionContract;
  npc: FactionNpc;
}

export const FACTIONS: FactionDef[] = [
  {
    id: 'soviet',
    nameKey: 'faction.soviet.name',
    icon: '☭',
    allyId: 'china',
    defaultWeaponId: 'pm_pistol',
    repPerAttack: 15,
    contract: { targetFactionId: 'usa', count: 3, repReward: 20 },
    npc: {
      id: 'soviet_patrol',
      nameKey: 'faction.soviet.npc.name',
      lineKey: 'faction.soviet.npc.line',
      mobId: 'soviet_patrol',
    },
  },
  {
    id: 'usa',
    nameKey: 'faction.usa.name',
    icon: '🦅',
    allyId: 'europe',
    defaultWeaponId: 'm1911a1',
    repPerAttack: 15,
    contract: { targetFactionId: 'soviet', count: 3, repReward: 20 },
    npc: {
      id: 'usa_patrol',
      nameKey: 'faction.usa.npc.name',
      lineKey: 'faction.usa.npc.line',
      mobId: 'usa_patrol',
    },
  },
  {
    id: 'europe',
    nameKey: 'faction.europe.name',
    icon: '⚕',
    allyId: 'usa',
    defaultWeaponId: 'luger_p08',
    repPerAttack: 15,
    contract: { targetFactionId: 'china', count: 3, repReward: 20 },
    npc: {
      id: 'europe_patrol',
      nameKey: 'faction.europe.npc.name',
      lineKey: 'faction.europe.npc.line',
      mobId: 'europe_patrol',
    },
  },
  {
    id: 'china',
    nameKey: 'faction.china.name',
    icon: '🐉',
    allyId: 'soviet',
    defaultWeaponId: 'type54',
    repPerAttack: 15,
    contract: { targetFactionId: 'europe', count: 3, repReward: 20 },
    npc: {
      id: 'china_patrol',
      nameKey: 'faction.china.npc.name',
      lineKey: 'faction.china.npc.line',
      mobId: 'china_patrol',
    },
  },
];

export const FACTION_IDS = FACTIONS.map((faction) => faction.id);

// Road patrols are faction encounters, not part of the world mob roster: they
// never roll from location spawn tables and need no mob sprite in data/mobs.json.
function patrolMob(
  id: string,
  nameKey: string,
  descriptionKey: string,
  pen: number,
): Mob {
  return {
    id,
    nameKey,
    descriptionKey,
    level: 4,
    hp: 70,
    stats: { str: 6, agi: 5, int: 4, end: 5, per: 6, intel: 3 },
    attack: { min: 9, max: 15, pen, range: 6 },
    ai: 'aggressive',
    abilities: [],
    moveAp: 4,
    attackAp: 10,
    xp: 0,
    loot: {
      guaranteed: [{ itemId: 'army_tag', weight: 1, qty: [1, 3] }],
      rare: [{ itemId: 'ammo_medium', weight: 30, qty: [1, 1] }],
    },
    spawnLevelRange: [1, 50],
    tags: ['human', 'faction_npc', 'patrol'],
  };
}

const PATROL_MOBS: Record<string, Mob> = {
  soviet_patrol: patrolMob(
    'soviet_patrol', 'mob.soviet_patrol.name', 'mob.soviet_patrol.desc', 20,
  ),
  usa_patrol: patrolMob(
    'usa_patrol', 'mob.usa_patrol.name', 'mob.usa_patrol.desc', 22,
  ),
  europe_patrol: patrolMob(
    'europe_patrol', 'mob.europe_patrol.name', 'mob.europe_patrol.desc', 20,
  ),
  china_patrol: patrolMob(
    'china_patrol', 'mob.china_patrol.name', 'mob.china_patrol.desc', 18,
  ),
};

export function getPatrolMob(id: string): Mob | null {
  return PATROL_MOBS[id] ?? null;
}

export function getPatrolMobs(): Mob[] {
  return Object.values(PATROL_MOBS);
}

export interface FactionState {
  id: string;
  nameKey: string;
  icon: string;
  allyId: string;
  defaultWeaponId: string;
  reputation: number;
  contract: FactionContract & { progress: number; completed: number };
}

export function getFaction(id: string): FactionDef | null {
  return FACTIONS.find((faction) => faction.id === id) ?? null;
}

/** Reads the `faction:<id>` tag from an item; null for untagged goods. */
export function factionIdOfTags(tags: readonly string[] | undefined): string | null {
  const tag = (tags ?? []).find((value) => value.startsWith('faction:'));
  return tag ? tag.slice('faction:'.length) : null;
}

export function getFactionStates(db: Database.Database): FactionState[] {
  const reputation = getReputationMap(db);
  return FACTIONS.map((faction) => {
    const contract = getContract(db, faction.id);
    return {
      id: faction.id,
      nameKey: faction.nameKey,
      icon: faction.icon,
      allyId: faction.allyId,
      defaultWeaponId: faction.defaultWeaponId,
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
  const victim = getFaction(attackedFactionId);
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

/** Picks a random faction patrol for the road; null when the roll fails. */
export function rollRoadEncounter(rng: () => number = Math.random): RoadEncounter | null {
  if (rng() >= ROAD_ENCOUNTER_CHANCE) return null;
  const faction = FACTIONS[Math.floor(rng() * FACTIONS.length)] ?? FACTIONS[0];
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

export function findRoadEncounterNpc(npcId: string): { faction: FactionDef; npc: FactionNpc } | null {
  for (const faction of FACTIONS) {
    if (faction.npc.id === npcId) return { faction, npc: faction.npc };
  }
  return null;
}
