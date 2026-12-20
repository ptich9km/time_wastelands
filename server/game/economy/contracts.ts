// v0.6-LAN3: repeatable contract board and caravan delivery routes.
// v0.6 Spec-15: profession/guild contracts, repair jobs and rank rewards.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Character } from '../entities/character';
import type { Item } from '../../schemas/items';
import type { WorldFile } from '../../schemas/world';
import { recordCityCivicContribution, type CityContributionResult } from '../world/city-prosperity';
import type { Contract, ContractReputation } from '../../schemas/contracts';
import { contractReputations } from '../../schemas/contracts';
import type { ProfessionRank } from '../../schemas/profession-ranks';
import { getCharacter, updateCharacter } from '../../db/character-repo';
import { activeCharacterId } from '../../db/context';
import {
  addItem,
  consumeItem,
  countItem,
} from '../../db/inventory-repo';
import {
  completeContract,
  getActiveContract,
  getContractRow,
  setContractProgress,
  startContract,
} from '../../db/contract-repo';
import {
  addReputation,
  getReputation,
  isGuildMember,
  repairReputation,
} from '../../db/faction-repo';
import { applyLevelUp, xpToNextLevel } from '../battle/formulas';
import { canFitEntries } from '../items/capacity';
import type { LevelTable } from '../../schemas/level_table';
import type { XpConfig } from '../../schemas/battle_config';
import type { PerkBonuses } from '../entities/perk';
import type { ProfessionBonuses } from '../entities/profession';
import {
  FACTIONS,
  getFaction,
  getTerritorialFaction,
  isGuildFaction,
} from '../entities/faction';
import {
  grantProfessionPoints,
  maxProfessionPoints,
  rankForPoints,
  sortedRanks,
} from '../entities/profession-rank';
import { addFrontTokens } from '../entities/faction-front';

export type ContractStatus = 'available' | 'active' | 'cooldown';
export type ContractReason =
  | 'location'
  | 'destination'
  | 'level'
  | 'cooldown'
  | 'other_active'
  | 'progress'
  | 'profession'
  | 'profession_rank'
  | 'guild_member'
  | 'guild_rank'
  | 'own_faction'
  | 'foreign_faction'
  | 'not_repairable';

export interface ContractView {
  contract: Contract;
  status: ContractStatus;
  progress: number;
  canAccept: boolean;
  canClaim: boolean;
  reason?: ContractReason;
  cooldownUntil: string | null;
  professionRank: number;
  professionRankTitleKey: string;
  professionPoints: number;
  guildNameKey: string | null;
  reputation: number;
}

export interface ContractRewards {
  money: number;
  xp: number;
  levelUp: boolean;
  newLevel?: number;
  reputations: ContractReputation[];
  guildTokens?: number;
  items: Array<{ itemId: string; qty: number }>;
  professionPoints: number;
  professionRank: number | null;
  professionRankTitleKey: string | null;
  rankUp: boolean;
  repair?: { factionId: string; amount: number; reputation: number };
}

// v1.00: circle reputation climbs like early character levels: basic circle
// contracts pay their full reward until the soft cap, then dribble 1 point.
// Profession-gated advanced contracts keep paying their full (higher) reward.
export const GUILD_REPUTATION_SOFT_CAP = 25;
export const GUILD_REPUTATION_SLOW_GAIN = 1;

const REPAIR_TARGET_ITEM = 'medkit';
const REPAIR_TARGET_BY_FACTION: Record<string, string> = {
  soviet: 'repair_robot',
  usa: 'repair_turret',
  europe: 'repair_car',
  china: 'repair_caravan_truck',
};

/** Builds the generated repair job for every territorial faction. */
export function buildRepairContracts(): Contract[] {
  return FACTIONS.map((faction) => ({
    id: `repair_${faction.id}`,
    nameKey: `contract.repair_${faction.id}.name`,
    descriptionKey: `contract.repair_${faction.id}.desc`,
    kind: 'deliver' as const,
    locationId: faction.baseLocationId,
    destinationId: faction.baseLocationId,
    targetId: REPAIR_TARGET_ITEM,
    qty: 2,
    minLevel: 2,
    factionId: faction.id,
    repairFactionId: faction.id,
    repairTargetId: REPAIR_TARGET_BY_FACTION[faction.id],
    minFactionReputation: -100,
    minProfessionRank: 1,
    professionPoints: 0,
    cooldownMinutes: 60,
    rewards: {
      money: 0,
      xp: 20,
      reputations: [],
      items: [],
    },
  }));
}

/** Data contracts plus generated repair jobs, the only registry callers use. */
export function getAllContracts(
  db: Database.Database,
  _character: Character | null,
  gameData: GameData,
): Contract[] {
  void db;
  return [...(gameData.contracts?.contracts ?? []), ...buildRepairContracts()];
}

export function findContractIn(
  contracts: Contract[],
  id: string,
): Contract | null {
  return contracts.find((entry) => entry.id === id) ?? null;
}

function rankFor(
  db: Database.Database,
  professionId: string | null,
  ranks: ProfessionRank[],
): ProfessionRank {
  if (!professionId || ranks.length === 0) {
    return {
      rank: 1,
      points: 0,
      titleKey: 'profession.rank.1',
      contractMoneyMult: 1,
    };
  }
  // The repo helper handles an empty ladder defensively; read points here so
  // the board can be serialized without another GameData dependency.
  const points = professionPointsFor(db);
  return rankForPoints(points[professionId] ?? 0, ranks);
}

function professionPointsFor(db: Database.Database): Record<string, number> {
  const rows = db
    .prepare(
      `SELECT profession_id, points FROM character_profession_rank
       WHERE character_id = ?`,
    )
    .all(activeCharacterId(db)) as Array<{ profession_id: string; points: number }>;
  return Object.fromEntries(rows.map((row) => [row.profession_id, row.points]));
}

function progressFor(
  db: Database.Database,
  contract: Contract,
  rowProgress: number,
): number {
  return contract.kind === 'kill'
    ? rowProgress
    : countItem(db, contract.targetId);
}

function isReady(contract: Contract, progress: number): boolean {
  return progress >= contract.qty;
}

function professionGate(
  character: Character,
  contract: Contract,
  rank: number,
): ContractReason | null {
  if (!contract.professionId) return null;
  if (character.profession !== contract.professionId) return 'profession';
  if (rank < contract.minProfessionRank) return 'profession_rank';
  return null;
}

function effectiveGuildReputationReward(
  db: Database.Database,
  contract: Contract,
  factionId: string,
  amount: number,
): number {
  if (!isGuildFaction(factionId)) return amount;
  if (contract.professionId) return amount;
  if (getReputation(db, factionId) >= GUILD_REPUTATION_SOFT_CAP) {
    return Math.min(amount, GUILD_REPUTATION_SLOW_GAIN);
  }
  return amount;
}

function reputationGate(
  db: Database.Database,
  contract: Contract,
): ContractReason | null {
  if (!contract.factionId) return null;
  if (isGuildFaction(contract.factionId) && !isGuildMember(db, contract.factionId)) {
    return 'guild_member';
  }
  if (getReputation(db, contract.factionId) < contract.minFactionReputation) {
    return 'guild_rank';
  }
  return null;
}

/** v1.44: own faction plus its declared ally are friendly; all others hostile. */
export function sameOrAlliedFaction(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const fa = getTerritorialFaction(a);
  const fb = getTerritorialFaction(b);
  if (!fa || !fb) return false;
  return fa.allyId === fb.id || fb.allyId === fa.id;
}

/**
 * v1.44: a faction member must not be offered contracts that work for a
 * foreign territorial faction or deliver goods into its cities.
 */
export function contractFactionBlocked(
  character: Character,
  contract: Contract,
  world?: WorldFile,
): boolean {
  const ownId = character.faction_id;
  if (!ownId || !getTerritorialFaction(ownId)) return false;
  if (contract.factionId) {
    const employer = getTerritorialFaction(contract.factionId);
    if (employer && !sameOrAlliedFaction(ownId, employer.id)) return true;
  }
  if (world && contract.destinationId) {
    const destination = world.locations.find(
      (location) => location.id === contract.destinationId,
    );
    const controller = destination?.controllingFaction ?? null;
    if (controller && !sameOrAlliedFaction(ownId, controller)) return true;
  }
  return false;
}

function ownFactionGate(character: Character, contract: Contract): ContractReason | null {
  const target = contract.forcedEncounterFactionId;
  if (
    target &&
    character.faction_id &&
    (character.faction_id === target ||
      sameOrAlliedFaction(character.faction_id, target))
  ) {
    return 'own_faction';
  }
  return null;
}

function repairGate(db: Database.Database, contract: Contract): ContractReason | null {
  if (!contract.repairFactionId) return null;
  if (getReputation(db, contract.repairFactionId) >= 0) return 'not_repairable';
  return null;
}

export function getContractBoard(
  db: Database.Database,
  character: Character,
  contracts: Contract[],
  ranks: ProfessionRank[] = [],
  world?: WorldFile,
): ContractView[] {
  const active = getActiveContract(db);
  const rankLadder = sortedRanks(ranks);
  return contracts
    .filter((contract) => {
      const row = getContractRow(db, contract.id);
      if (row?.status === 'active') return true;
      // v1.43: each city shows only its own board; active contracts remain
      // visible everywhere so the player can still find and claim them.
      if (contract.locationId !== character.location_id) return false;
      if (contractFactionBlocked(character, contract, world)) return false;
      if (!contract.repairFactionId) return true;
      const rep = getReputation(db, contract.repairFactionId);
      return rep < 0;
    })
    .map((contract) => {
      const row = getContractRow(db, contract.id);
      const cooldownUntil = row?.cooldownUntil ?? null;
      const cooldown = cooldownUntil ? Date.parse(cooldownUntil) > Date.now() : false;
      const status: ContractStatus = row?.status === 'active'
        ? 'active'
        : cooldown
          ? 'cooldown'
          : 'available';
      const progress = row?.status === 'active'
        ? progressFor(db, contract, row.progress)
        : 0;
      const rankView = contract.professionId
        ? rankFor(db, contract.professionId, rankLadder)
        : null;
      const rank = rankView?.rank ?? 1;
      const rankTitleKey = rankView?.titleKey ?? 'profession.rank.1';
      let reason: ContractReason | undefined;
      if (status === 'available') {
        if (character.location_id !== contract.locationId) reason = 'location';
        else if (character.level < contract.minLevel) reason = 'level';
        else if (active) reason = 'other_active';
        else reason = professionGate(character, contract, rank)
          ?? reputationGate(db, contract)
          ?? ownFactionGate(character, contract)
          ?? repairGate(db, contract)
          ?? undefined;
      } else if (status === 'cooldown') {
        reason = 'cooldown';
      } else if (status === 'active') {
        const destination = contract.destinationId ?? contract.locationId;
        if (character.location_id !== destination) reason = 'destination';
        else if (!isReady(contract, progress)) reason = 'progress';
        else reason = repairGate(db, contract) ?? undefined;
      }
      return {
        contract,
        status,
        progress,
        canAccept: status === 'available' && reason === undefined,
        canClaim: status === 'active' && reason === undefined,
        ...(reason ? { reason } : {}),
        cooldownUntil,
        professionRank: rank,
        professionRankTitleKey: rankTitleKey,
        professionPoints: contract.professionPoints,
        guildNameKey: contract.factionId && isGuildFaction(contract.factionId)
          ? getFaction(contract.factionId)?.nameKey ?? null
          : null,
        reputation: contract.factionId ? getReputation(db, contract.factionId) : 0,
      };
    })
    .sort((a, b) => {
      const rank = { active: 0, available: 1, cooldown: 2 } as const;
      return rank[a.status] - rank[b.status] || a.contract.id.localeCompare(b.contract.id);
    });
}

export type ContractResult =
  | { ok: true; rewards?: ContractRewards; city?: CityContributionResult | null }
  | {
      ok: false;
      error:
        | ContractReason
        | 'not_found'
        | 'not_active'
        | 'not_ready'
        | 'missing_cargo'
        | 'inventory_full'
        | 'needs_backpack';
    };

export interface ContractAcceptDeps {
  professionRanks?: ProfessionRank[];
  world?: WorldFile;
}

export function acceptContract(
  db: Database.Database,
  character: Character,
  contract: Contract,
  items: Item[],
  now = Date.now(),
  deps: ContractAcceptDeps = {},
): ContractResult {
  if (character.location_id !== contract.locationId) return { ok: false, error: 'location' };
  if (character.level < contract.minLevel) return { ok: false, error: 'level' };
  if (contractFactionBlocked(character, contract, deps.world)) {
    return { ok: false, error: 'foreign_faction' };
  }
  if (getActiveContract(db)) return { ok: false, error: 'other_active' };
  const row = getContractRow(db, contract.id);
  if (row?.cooldownUntil && Date.parse(row.cooldownUntil) > now) {
    return { ok: false, error: 'cooldown' };
  }
  const rank = contract.professionId
    ? rankFor(db, contract.professionId, deps.professionRanks ?? []).rank
    : 1;
  const blocked = professionGate(character, contract, rank)
    ?? reputationGate(db, contract)
    ?? ownFactionGate(character, contract)
    ?? repairGate(db, contract);
  if (blocked) return { ok: false, error: blocked };
  if (contract.cargo) {
    const fit = canFitEntries(db, [contract.cargo], items);
    if (!fit.ok) return { ok: false, error: fit.error };
  }

  db.transaction(() => {
    startContract(db, contract.id, new Date(now).toISOString());
    if (contract.cargo) {
      const item = items.find((entry) => entry.id === contract.cargo!.itemId);
      addItem(
        db,
        contract.cargo.itemId,
        contract.cargo.qty,
        null,
        [],
        item?.type === 'weapon' || item?.type === 'armor' || item?.type === 'backpack',
      );
    }
  })();
  return { ok: true };
}

export function abandonContract(
  db: Database.Database,
  _character: Character,
  contract: Contract,
): ContractResult {
  const row = getContractRow(db, contract.id);
  if (!row || row.status !== 'active') return { ok: false, error: 'not_active' };
  // The cargo is a loan, not a gift. If it was sold, banked or spent, the
  // player must reacquire it before the contract can be closed; otherwise
  // accept -> sell -> abandon would be a repeatable resource faucet.
  if (
    contract.cargo &&
    countItem(db, contract.cargo.itemId) < contract.cargo.qty
  ) {
    return { ok: false, error: 'missing_cargo' };
  }
  db.transaction(() => {
    if (contract.cargo) consumeItem(db, contract.cargo.itemId, contract.cargo.qty);
    completeContract(db, contract.id, null, new Date().toISOString());
  })();
  return { ok: true };
}

export interface ClaimContractDeps {
  levelTable?: LevelTable;
  xpConfig?: XpConfig;
  perkBonuses?: PerkBonuses;
  professionBonuses?: Partial<ProfessionBonuses>;
  items?: Item[];
  professionRanks?: ProfessionRank[];
  world?: WorldFile;
}

function repairAmount(reputation: number): number {
  const deficit = Math.max(0, -reputation);
  return Math.min(deficit, 20, 8 + Math.floor(deficit / 10));
}

export function claimContract(
  db: Database.Database,
  contract: Contract,
  deps: ClaimContractDeps = {},
): ContractResult {
  return db.transaction((): ContractResult => {
    const current = getCharacter(db);
    if (!current) return { ok: false, error: 'not_active' };
    const row = getContractRow(db, contract.id);
    if (!row || row.status !== 'active') return { ok: false, error: 'not_active' };
    const destination = contract.destinationId ?? contract.locationId;
    if (current.location_id !== destination) return { ok: false, error: 'destination' };
    const progress = progressFor(db, contract, row.progress);
    if (!isReady(contract, progress)) return { ok: false, error: 'not_ready' };

    // v0.6 Spec-15: re-check every gate at claim time. Switching profession
    // after accepting must not pay another path's points.
    const ranks = deps.professionRanks ?? [];
    const rank = contract.professionId
      ? rankFor(db, contract.professionId, ranks).rank
      : 1;
    const blocked = professionGate(current, contract, rank)
      ?? reputationGate(db, contract)
      ?? ownFactionGate(current, contract)
      ?? (contractFactionBlocked(current, contract, deps.world) ? 'foreign_faction' : null)
      ?? repairGate(db, contract);
    if (blocked) return { ok: false, error: blocked };

    if (contract.kind === 'deliver') {
      consumeItem(db, contract.targetId, contract.qty);
    }

    const professionRank = contract.professionId
      ? rankFor(db, contract.professionId, ranks)
      : null;
    const rewards: ContractRewards = {
      money: Math.round(
        contract.rewards.money * (professionRank?.contractMoneyMult ?? 1),
      ),
      xp: contract.rewards.xp,
      levelUp: false,
      reputations: contractReputations(contract).map((entry) => ({
        ...entry,
        amount: effectiveGuildReputationReward(
          db,
          contract,
          entry.factionId,
          entry.amount,
        ),
      })),
      items: contract.rewards.items.map((entry) => ({ ...entry })),
      professionPoints: 0,
      professionRank: professionRank?.rank ?? null,
      professionRankTitleKey: professionRank?.titleKey ?? null,
      rankUp: false,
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
    });

    for (const reputation of rewards.reputations) {
      addReputation(db, reputation.factionId, reputation.amount);
    }
    // v1.51: circle (guild) contracts pay circle tokens alongside reputation.
    // These tokens are the second currency of the Integral Institute blueprints.
    const guildTokenFaction = contract.factionId
      ? getFaction(contract.factionId)
      : null;
    if (guildTokenFaction?.kind === 'guild') {
      const tokenAmount = contract.professionId ? 2 : 1;
      addFrontTokens(db, guildTokenFaction.id, tokenAmount);
      rewards.guildTokens = tokenAmount;
    }

    if (contract.repairFactionId) {
      const before = getReputation(db, contract.repairFactionId);
      const amount = repairAmount(before);
      const reputation = repairReputation(db, contract.repairFactionId, amount);
      rewards.repair = {
        factionId: contract.repairFactionId,
        amount: Math.max(0, reputation - before),
        reputation,
      };
    }

    if (contract.professionId && contract.professionPoints > 0) {
      const granted = grantProfessionPoints(
        db,
        contract.professionId,
        contract.professionPoints,
        { version: '1.0', ranks: ranks },
      );
      rewards.professionPoints = contract.professionPoints;
      rewards.professionRank = granted.rank.rank;
      rewards.professionRankTitleKey = granted.rank.titleKey;
      rewards.rankUp = granted.rankUp;
    }

    const fit = canFitEntries(db, rewards.items, deps.items ?? []);
    if (!fit.ok) return { ok: false, error: fit.error };
    const itemById = new Map((deps.items ?? []).map((item) => [item.id, item]));
    for (const reward of rewards.items) {
      const item = itemById.get(reward.itemId);
      addItem(
        db,
        reward.itemId,
        reward.qty,
        null,
        [],
        item?.type === 'weapon' || item?.type === 'armor' || item?.type === 'backpack',
      );
    }

    const cooldownUntil = contract.cooldownMinutes > 0
      ? new Date(Date.now() + contract.cooldownMinutes * 60_000).toISOString()
      : null;
    completeContract(db, contract.id, cooldownUntil, new Date().toISOString());
    let city: CityContributionResult | null = null;
    if (deps.world) {
      const cityLoc = [contract.locationId, contract.destinationId]
        .map((id) => (id ? deps.world!.locations.find((entry) => entry.id === id) : undefined))
        .find((entry) => entry?.type === 'city');
      if (cityLoc) {
        const basePoints = Math.max(
          5,
          Math.min(
            40,
            Math.round((contract.rewards.xp ?? 0) / 5 + (contract.rewards.money ?? 0) / 20),
          ),
        );
        city = recordCityCivicContribution(
          db,
          { world: deps.world, items: { version: '', items: deps.items ?? [] } },
          cityLoc.id,
          basePoints,
        );
      }
    }
    return { ok: true, rewards, ...(city ? { city } : {}) };
  })();
}

/** Battle hook: advance the single active kill contract. */
export function onContractKill(
  db: Database.Database,
  mobId: string,
  count: number,
  contracts: Contract[],
): void {
  const active = getActiveContract(db);
  if (!active) return;
  const contract = contracts.find((entry) => entry.id === active.contractId);
  if (!contract || contract.kind !== 'kill' || contract.targetId !== mobId) return;
  setContractProgress(
    db,
    contract.id,
    Math.min(contract.qty, active.progress + count),
  );
}

/**
 * Assassin contracts force the next road encounter onto their target. Returns
 * null when no active contract asks for a forced meeting.
 */
export function getForcedEncounterFactionId(
  db: Database.Database,
  contracts: Contract[],
): string | null {
  const active = getActiveContract(db);
  if (!active) return null;
  const contract = contracts.find((entry) => entry.id === active.contractId);
  if (!contract || contract.kind !== 'kill') return null;
  return contract.forcedEncounterFactionId ?? null;
}

/** Profession rank helper used by the API before accepting a contract. */
export function contractProfessionRank(
  db: Database.Database,
  contract: Contract,
  ranks: ProfessionRank[],
): number {
  if (!contract.professionId) return 1;
  return rankFor(db, contract.professionId, ranks).rank;
}

export { maxProfessionPoints, repairAmount };
