// v0.6 Spec-15: profession ranks, professional/guild contracts, repair jobs
// and faction support.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import {
  addGuildMembership,
  getReputation,
  setMembership,
  setReputation,
} from '../server/db/faction-repo';
import { startContract } from '../server/db/contract-repo';
import {
  acceptContract,
  claimContract,
  getAllContracts,
  getContractBoard,
  getForcedEncounterFactionId,
  repairAmount,
} from '../server/game/economy/contracts';
import { rankForPoints } from '../server/game/entities/profession-rank';
import {
  ensureLocationActors,
  getLocationActors,
} from '../server/game/entities/location-actor';
import { resolveFactionSupport } from '../server/game/entities/faction-support';
import { loadGameData } from '../server/schemas/loader';
import { GUILDS } from '../server/game/entities/faction';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const RANKS = gameData.professionRanks.ranks;
const CONTRACTS = getAllContracts(null as never, null, gameData);

let db: Database.Database;

function contract(id: string) {
  const found = CONTRACTS.find((entry) => entry.id === id);
  if (!found) throw new Error(`missing contract ${id}`);
  return found;
}

function moveTo(locationId: string) {
  updateCharacter(db, { id: 1, location_id: locationId });
}

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Контрактник',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame: true,
  });
  updateCharacter(db, {
    id: 1,
    level: 10,
    money: 1000,
    profession: 'trader',
    location_id: 'zarya',
  });
  ensureLocationActors(db, gameData.world, getCharacter(db)!, gameData.items.items);
});

afterEach(() => db.close());

describe('v0.6 profession rank ladder', () => {
  it('derives ranks from points and caps at the last rung', () => {
    expect(rankForPoints(0, RANKS).rank).toBe(1);
    expect(rankForPoints(1, RANKS).rank).toBe(1);
    expect(rankForPoints(2, RANKS).rank).toBe(2);
    expect(rankForPoints(4, RANKS).rank).toBe(2);
    expect(rankForPoints(5, RANKS).rank).toBe(3);
    expect(rankForPoints(9, RANKS).rank).toBe(4);
    expect(rankForPoints(14, RANKS).rank).toBe(5);
    expect(rankForPoints(999, RANKS).rank).toBe(5);
  });

  it('builds 14 professional, 13 guild and 4 repair contracts', () => {
    expect(CONTRACTS.filter((entry) => entry.professionId && !GUILDS.some((guild) => guild.id === entry.factionId))).toHaveLength(14);
    expect(CONTRACTS.filter((entry) => GUILDS.some((guild) => guild.id === entry.factionId))).toHaveLength(13);
    expect(CONTRACTS.filter((entry) => entry.repairFactionId)).toHaveLength(4);
    expect(CONTRACTS.filter((entry) => entry.repairTargetId).map((entry) => entry.repairTargetId)).toEqual([
      'repair_robot',
      'repair_turret',
      'repair_car',
      'repair_caravan_truck',
    ]);
  });
});

describe('v0.6 professional contracts', () => {
  it('accepts a profession contract and pays rank points on claim', () => {
    const trader = contract('trader_master_medkit_run');
    expect(acceptContract(db, getCharacter(db)!, trader, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    }).ok).toBe(true);
    addItem(db, 'medkit', 3);
    moveTo('soviet_base');
    const claimed = claimContract(db, trader, {
      professionRanks: RANKS,
      items: gameData.items.items,
    });
    expect(claimed.ok).toBe(true);
    if (!claimed.ok || !claimed.rewards) return;
    expect(claimed.rewards.money).toBe(85);
    expect(claimed.rewards.professionPoints).toBe(2);
    expect(claimed.rewards.professionRank).toBe(2);
    expect(claimed.rewards.rankUp).toBe(true);
  });

  it('rejects a contract of another profession and rechecks at claim', () => {
    const trader = contract('trader_master_medkit_run');
    updateCharacter(db, { id: 1, profession: 'medic' });
    const rejected = acceptContract(db, getCharacter(db)!, trader, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    });
    expect(rejected).toEqual({ ok: false, error: 'profession' });

    updateCharacter(db, { id: 1, profession: 'trader' });
    expect(acceptContract(db, getCharacter(db)!, trader, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    }).ok).toBe(true);
    addItem(db, 'medkit', 3);
    moveTo('soviet_base');
    updateCharacter(db, { id: 1, profession: 'medic' });
    expect(claimContract(db, trader, {
      professionRanks: RANKS,
      items: gameData.items.items,
    })).toEqual({ ok: false, error: 'profession' });
  });

  it('gates a rank-2 contract until the character has the rank', () => {
    const ammo = contract('trader_master_ammo_run');
    expect(acceptContract(db, getCharacter(db)!, ammo, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    })).toEqual({ ok: false, error: 'profession_rank' });
  });
});

describe('v0.6 guild contracts', () => {
  it('gates by guild membership and reputation, then pays the guild on claim', () => {
    const trade = contract('guild_trade_pepel_supply');
    expect(acceptContract(db, getCharacter(db)!, trade, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    })).toEqual({ ok: false, error: 'guild_member' });
    addGuildMembership(db, 'traders_guild');
    expect(acceptContract(db, getCharacter(db)!, trade, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    }).ok).toBe(true);
    addItem(db, 'medkit', 4);
    moveTo('pepel');
    const claimed = claimContract(db, trade, {
      professionRanks: RANKS,
      items: gameData.items.items,
    });
    expect(claimed.ok).toBe(true);
    expect(getReputation(db, 'traders_guild')).toBe(3);
    expect(getReputation(db, 'usa')).toBe(1);

    moveTo('zarya');
    const locked = contract('guild_trade_rusty_ammo');
    expect(acceptContract(db, getCharacter(db)!, locked, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    })).toEqual({ ok: false, error: 'guild_rank' });
  });

  it('lets any profession raise DIY circle reputation after joining', () => {
    updateCharacter(db, { id: 1, profession: 'scavenger' });
    addGuildMembership(db, 'diy_guild');
    const start = contract('guild_diy_robot_servo');
    expect(start.professionId).toBeUndefined();
    expect(acceptContract(db, getCharacter(db)!, start, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    }).ok).toBe(true);
    addItem(db, 'scrap_metal', 6);
    const claimed = claimContract(db, start, {
      professionRanks: RANKS,
      items: gameData.items.items,
    });
    expect(claimed.ok).toBe(true);
    expect(getReputation(db, 'diy_guild')).toBe(3);

    const nextTier = contract('guild_diy_caravan_axle');
    expect(acceptContract(db, getCharacter(db)!, nextTier, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    })).toEqual({ ok: false, error: 'profession' });
  });

  it('blocks an assassin contract against the character faction', () => {
    setMembership(db, 'soviet');
    const hit = contract('guild_assassin_soviet');
    expect(acceptContract(db, getCharacter(db)!, hit, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    })).toEqual({ ok: false, error: 'guild_member' });
    addGuildMembership(db, 'assassins_guild');
    expect(acceptContract(db, getCharacter(db)!, hit, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    })).toEqual({ ok: false, error: 'own_faction' });
  });

  it('exposes forced road encounters for an active assassin contract', () => {
    const hit = contract('guild_assassin_usa');
    expect(getForcedEncounterFactionId(db, CONTRACTS)).toBeNull();
    startContract(db, hit.id, new Date().toISOString());
    expect(getForcedEncounterFactionId(db, CONTRACTS)).toBe('usa');
  });
});

describe('v0.6 reputation repair', () => {
  it('uses the deficit-limited repair formula', () => {
    expect(repairAmount(-1)).toBe(1);
    expect(repairAmount(-15)).toBe(9);
    expect(repairAmount(-39)).toBe(11);
    expect(repairAmount(-100)).toBe(18);
    expect(repairAmount(0)).toBe(0);
  });

  it('offers and pays a repair job only while reputation is negative', () => {
    setReputation(db, 'soviet', -15);
    updateCharacter(db, { id: 1, location_id: 'soviet_base' });
    const board = getContractBoard(db, getCharacter(db)!, CONTRACTS, RANKS);
    expect(board.some((entry) => entry.contract.id === 'repair_soviet')).toBe(true);

    const repair = contract('repair_soviet');
    expect(acceptContract(db, getCharacter(db)!, repair, gameData.items.items, Date.now(), {
      professionRanks: RANKS,
    }).ok).toBe(true);
    addItem(db, 'medkit', 2);
    const claimed = claimContract(db, repair, {
      professionRanks: RANKS,
      items: gameData.items.items,
    });
    expect(claimed.ok).toBe(true);
    expect(getReputation(db, 'soviet')).toBe(-6);

    const after = getContractBoard(db, getCharacter(db)!, CONTRACTS, RANKS);
    expect(after.find((entry) => entry.contract.id === 'repair_soviet')?.status).toBe('cooldown');
    setReputation(db, 'soviet', 0);
    const hidden = getContractBoard(db, getCharacter(db)!, CONTRACTS, RANKS);
    expect(hidden.some((entry) => entry.contract.id === 'repair_soviet')).toBe(false);
  });
});

describe('v0.6 faction support', () => {
  it('uses a territorial faction with a living actor and excludes the attacker', () => {
    const zarya = getLocationActors(db, 'zarya');
    const helper = zarya.find((actor) => actor.factionId !== 'neutral');
    expect(helper).toBeTruthy();
    setReputation(db, helper!.factionId, 40);
    const character = getCharacter(db)!;
    const support = resolveFactionSupport(
      db,
      character,
      { locationId: 'zarya', attackerFactionId: helper!.factionId },
      () => 0,
    );
    expect(support).toBeNull();
    const allowed = resolveFactionSupport(
      db,
      character,
      { locationId: 'zarya', attackerFactionId: 'neutral' },
      () => 0,
    );
    expect(allowed?.factionId).toBe(helper!.factionId);
    expect(allowed?.apBonus).toBe(1);
  });
});
