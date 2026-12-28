// v0.6 Spec-15: pure faction data. No database imports live here, so the data
// loader and the game entity layer can share the same definitions.
//
// Territorial factions control cities and field patrols. Guilds are social
// organisations with reputation and contracts, but no territory, patrol or
// enlistment-office mission chain.

import type { Mob } from '../schemas/mobs';

import { npcEndForLevel, npcHpBonus } from '../game/entities/npc-stats';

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

interface FactionDefBase {
  id: string;
  nameKey: string;
  icon: string;
  baseLocationId: string;
  shopId?: string;
}

export interface TerritorialFactionDef extends FactionDefBase {
  kind: 'territorial';
  allyId: string;
  defaultWeaponId: string;
  // The one gun that is visible on the base shop counter at factionRep 0.
  starterWeaponId: string;
  repPerAttack: number;
  contract: FactionContract;
  npc: FactionNpc;
  joinQuestId: string;
}

export interface GuildFactionDef extends FactionDefBase {
  kind: 'guild';
  contactNpcId: string;
}

export type FactionDef = TerritorialFactionDef | GuildFactionDef;

export const FACTIONS: TerritorialFactionDef[] = [
  {
    kind: 'territorial',
    id: 'soviet',
    nameKey: 'faction.soviet.name',
    icon: '☭',
    baseLocationId: 'soviet_base',
    shopId: 'soviet_base_shop',
    allyId: 'china',
    defaultWeaponId: 'pm_pistol',
    starterWeaponId: 'nagant_1895',
    repPerAttack: 15,
    joinQuestId: 'faction_intro_soviet',
    contract: { targetFactionId: 'usa', count: 3, repReward: 20 },
    npc: {
      id: 'soviet_patrol',
      nameKey: 'faction.soviet.npc.name',
      lineKey: 'faction.soviet.npc.line',
      mobId: 'soviet_patrol',
    },
  },
  {
    kind: 'territorial',
    id: 'usa',
    nameKey: 'faction.usa.name',
    icon: '🦅',
    baseLocationId: 'pepel',
    shopId: 'pepel_shop',
    allyId: 'europe',
    defaultWeaponId: 'm1911a1',
    starterWeaponId: 'm1911a1',
    repPerAttack: 15,
    joinQuestId: 'faction_intro_usa',
    contract: { targetFactionId: 'soviet', count: 3, repReward: 20 },
    npc: {
      id: 'usa_patrol',
      nameKey: 'faction.usa.npc.name',
      lineKey: 'faction.usa.npc.line',
      mobId: 'usa_patrol',
    },
  },
  {
    kind: 'territorial',
    id: 'europe',
    nameKey: 'faction.europe.name',
    icon: '⚕',
    baseLocationId: 'rusty_key',
    shopId: 'rusty_key_shop',
    allyId: 'usa',
    defaultWeaponId: 'luger_p08',
    starterWeaponId: 'luger_p08',
    repPerAttack: 15,
    joinQuestId: 'faction_intro_europe',
    contract: { targetFactionId: 'china', count: 3, repReward: 20 },
    npc: {
      id: 'europe_patrol',
      nameKey: 'faction.europe.npc.name',
      lineKey: 'faction.europe.npc.line',
      mobId: 'europe_patrol',
    },
  },
  {
    kind: 'territorial',
    id: 'china',
    nameKey: 'faction.china.name',
    icon: '🐉',
    baseLocationId: 'caravan_stop',
    shopId: 'caravan_shop',
    allyId: 'soviet',
    defaultWeaponId: 'type54',
    starterWeaponId: 'type54',
    repPerAttack: 15,
    joinQuestId: 'faction_intro_china',
    contract: { targetFactionId: 'europe', count: 3, repReward: 20 },
    npc: {
      id: 'china_patrol',
      nameKey: 'faction.china.npc.name',
      lineKey: 'faction.china.npc.line',
      mobId: 'china_patrol',
    },
  },
];

export const GUILDS: GuildFactionDef[] = [
  {
    kind: 'guild',
    id: 'traders_guild',
    nameKey: 'faction.traders_guild.name',
    icon: '🪙',
    baseLocationId: 'zarya',
    contactNpcId: 'broker',
  },
  {
    kind: 'guild',
    id: 'free_stalkers',
    nameKey: 'faction.free_stalkers.name',
    icon: '🧭',
    baseLocationId: 'pine_guard',
    contactNpcId: 'trail_master',
  },
  {
    kind: 'guild',
    id: 'assassins_guild',
    nameKey: 'faction.assassins_guild.name',
    icon: '🗡',
    baseLocationId: 'zarya',
    contactNpcId: 'assassin_contact',
  },
  {
    kind: 'guild',
    id: 'diy_guild',
    nameKey: 'faction.diy_guild.name',
    icon: '🛠',
    baseLocationId: 'zarya',
    contactNpcId: 'koval',
  },
];

export const ALL_FACTIONS: FactionDef[] = [...FACTIONS, ...GUILDS];

export const FACTION_IDS = FACTIONS.map((faction) => faction.id);
export const GUILD_IDS = GUILDS.map((guild) => guild.id);

// Joining any interest circle is a small flat fee in army tags.
export const GUILD_JOIN_COST = 15;

// Road patrols are faction encounters, not part of the world mob roster: they
// never roll from location spawn tables and need no mob sprite in data/mobs.json.
function patrolMob(
  id: string,
  nameKey: string,
  descriptionKey: string,
  pen: number,
): Mob {
  const end = npcEndForLevel(4, 'normal');
  return {
    id,
    nameKey,
    descriptionKey,
    level: 4,
    hp: 70,
    hpBonus: npcHpBonus(70, end),
    stats: { str: 6, agi: 5, int: 4, end, per: 6, intel: 3 },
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

export const PATROL_MOBS: Record<string, Mob> = {
  // v0.21: a friendly stalker for the "attack on a stalker" activity. It is
  // code-level like patrols, so it needs no mob atlas or spawn-table entry.
  stalker_ally: {
    ...patrolMob(
      'stalker_ally', 'mob.stalker_ally.name', 'mob.stalker_ally.desc', 22,
    ),
    hp: 65,
    hpBonus: npcHpBonus(65, npcEndForLevel(4, 'normal')),
    level: 4,
    // v1.93: holds its position (never retreats or advances) instead of
    // kiting across the field like an aggressive ranged mob.
    ai: 'guard',
    tags: ['human', 'faction_npc', 'ally'],
  },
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
  // v0.35: high-level road stalkers. Free stalkers are not a territorial
  // faction: attacking them costs no reputation.
  stalker_patrol: {
    ...patrolMob(
      'stalker_patrol', 'mob.stalker_patrol.name', 'mob.stalker_patrol.desc', 24,
    ),
    ai: 'skirmisher',
    tags: ['human', 'faction_npc', 'patrol', 'stalker'],
  },
};

export const PATROL_MOB_IDS = Object.keys(PATROL_MOBS);
