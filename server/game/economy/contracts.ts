// v0.6-LAN3: repeatable contract board and caravan delivery routes.

import type Database from 'better-sqlite3';
import type { Character } from '../entities/character';
import type { Item } from '../../schemas/items';
import type { Contract } from '../../schemas/contracts';
import { getCharacter, updateCharacter } from '../../db/character-repo';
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
import { addReputation } from '../../db/faction-repo';
import { applyLevelUp, xpToNextLevel } from '../battle/formulas';
import type { LevelTable } from '../../schemas/level_table';
import type { XpConfig } from '../../schemas/battle_config';
import type { PerkBonuses } from '../entities/perk';
import type { ProfessionBonuses } from '../entities/profession';

export type ContractStatus = 'available' | 'active' | 'cooldown';
export type ContractReason =
  | 'location'
  | 'destination'
  | 'level'
  | 'cooldown'
  | 'other_active'
  | 'progress';

export interface ContractView {
  contract: Contract;
  status: ContractStatus;
  progress: number;
  canAccept: boolean;
  canClaim: boolean;
  reason?: ContractReason;
  cooldownUntil: string | null;
}

export interface ContractRewards {
  money: number;
  xp: number;
  levelUp: boolean;
  newLevel?: number;
  reputation?: { factionId: string; amount: number };
  items: Array<{ itemId: string; qty: number }>;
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

function isReady(db: Database.Database, contract: Contract, progress: number): boolean {
  return progress >= contract.qty;
}

export function getContractBoard(
  db: Database.Database,
  character: Character,
  contracts: Contract[],
): ContractView[] {
  const active = getActiveContract(db);
  return contracts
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
      let reason: ContractReason | undefined;
      if (status === 'available') {
        if (character.location_id !== contract.locationId) reason = 'location';
        else if (character.level < contract.minLevel) reason = 'level';
        else if (active) reason = 'other_active';
      } else if (status === 'cooldown') {
        reason = 'cooldown';
      } else if (status === 'active') {
        const destination = contract.destinationId ?? contract.locationId;
        if (character.location_id !== destination) reason = 'destination';
        else if (!isReady(db, contract, progress)) reason = 'progress';
      }
      return {
        contract,
        status,
        progress,
        canAccept: status === 'available' && reason === undefined,
        canClaim: status === 'active' && reason === undefined,
        ...(reason ? { reason } : {}),
        cooldownUntil,
      };
    })
    .sort((a, b) => {
      const rank = { active: 0, available: 1, cooldown: 2 } as const;
      return rank[a.status] - rank[b.status] || a.contract.id.localeCompare(b.contract.id);
    });
}

export type ContractResult =
  | { ok: true; rewards?: ContractRewards }
  | {
      ok: false;
      error:
        | ContractReason
        | 'not_found'
        | 'not_active'
        | 'not_ready'
        | 'missing_cargo';
    };

export function acceptContract(
  db: Database.Database,
  character: Character,
  contract: Contract,
  items: Item[],
  now = Date.now(),
): ContractResult {
  if (character.location_id !== contract.locationId) return { ok: false, error: 'location' };
  if (character.level < contract.minLevel) return { ok: false, error: 'level' };
  if (getActiveContract(db)) return { ok: false, error: 'other_active' };
  const row = getContractRow(db, contract.id);
  if (row?.cooldownUntil && Date.parse(row.cooldownUntil) > now) {
    return { ok: false, error: 'cooldown' };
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
        item?.type === 'weapon' || item?.type === 'armor',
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
    if (!isReady(db, contract, progress)) return { ok: false, error: 'not_ready' };

    if (contract.kind === 'deliver') {
      consumeItem(db, contract.targetId, contract.qty);
    }

    const rewards: ContractRewards = {
      money: contract.rewards.money,
      xp: contract.rewards.xp,
      levelUp: false,
      reputation: contract.rewards.reputation,
      items: contract.rewards.items.map((entry) => ({ ...entry })),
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
    };
    if (deps.levelTable && deps.xpConfig) {
      const maxLevel = Math.max(...deps.levelTable.levels.map((level) => level.level));
      while (
        levelable.level < maxLevel &&
        newXp >= xpToNextLevel({ level: levelable.level, config: deps.xpConfig })
      ) {
        const need = xpToNextLevel({ level: levelable.level, config: deps.xpConfig });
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
    });

    if (rewards.reputation) {
      addReputation(db, rewards.reputation.factionId, rewards.reputation.amount);
    }
    const itemById = new Map((deps.items ?? []).map((item) => [item.id, item]));
    for (const reward of rewards.items) {
      const item = itemById.get(reward.itemId);
      addItem(
        db,
        reward.itemId,
        reward.qty,
        null,
        [],
        item?.type === 'weapon' || item?.type === 'armor',
      );
    }

    const cooldownUntil = contract.cooldownMinutes > 0
      ? new Date(Date.now() + contract.cooldownMinutes * 60_000).toISOString()
      : null;
    completeContract(db, contract.id, cooldownUntil, new Date().toISOString());
    return { ok: true, rewards };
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
