// v1.00: any character may join interest circles (guilds) for 15 army tags.
// Guild contracts are locked until the character joins the matching circle.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import {
  addGuildMembership,
  getGuildMembershipIds,
  getReputation,
  isGuildMember,
  setReputation,
  setMembership,
} from '../server/db/faction-repo';
import { deleteCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import { factionRoutes } from '../server/api/faction';
import { contractRoutes } from '../server/api/contracts';
import {
  acceptContract,
  claimContract,
  getAllContracts,
  getContractBoard,
  GUILD_REPUTATION_SOFT_CAP,
} from '../server/game/economy/contracts';
import { GUILD_JOIN_COST, GUILDS } from '../server/game/entities/faction';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
setI18n(loadI18n(path.join(ROOT, 'data')));
let db: Database.Database;
let app: FastifyInstance;

function contract(id: string) {
  const found = getAllContracts(db, getCharacter(db), gameData).find((entry) => entry.id === id);
  if (!found) throw new Error(`missing contract ${id}`);
  return found;
}

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Кружковец',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame: true,
  });
  updateCharacter(db, { id: 1, level: 4, money: 100, location_id: 'zarya' });
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData as GameData);
  await app.register(factionRoutes);
  await app.register(contractRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

describe('v1.00 interest-circle membership', () => {
  it('pays a nominal 15-tag fee and stores membership separately from faction', async () => {
    expect(GUILD_JOIN_COST).toBe(15);
    const before = await app.inject({ method: 'GET', url: '/api/faction' });
    expect(before.statusCode).toBe(200);
    expect(before.json().membership).toBeNull();
    expect(before.json().guildJoinCost).toBe(15);
    expect(before.json().guildMemberships).toEqual([]);
    const guilds = before
      .json()
      .factions.filter((entry: { kind: string }) => entry.kind === 'guild');
    expect(guilds).toHaveLength(GUILDS.length);
    for (const guild of guilds) expect(guild.member).toBe(false);

    setMembership(db, 'soviet');
    const join = await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'traders_guild' },
    });
    expect(join.statusCode).toBe(200);
    expect(join.json().membership).toBe('soviet');
    expect(join.json().guildMemberships).toEqual(['traders_guild']);
    expect(join.json().character.money).toBe(85);
    expect(getCharacter(db)!.money).toBe(85);
    expect(getCharacter(db)!.faction_id).toBe('soviet');
    expect(isGuildMember(db, 'traders_guild')).toBe(true);

    const again = await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'traders_guild' },
    });
    expect(again.statusCode).toBe(400);
    expect(again.json().error).toBe('guild_already_member');
    expect(getCharacter(db)!.money).toBe(85);

    // Multiple circles are independent and can be joined by a faction member.
    const second = await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'diy_guild' },
    });
    expect(second.statusCode).toBe(200);
    expect(second.json().guildMemberships).toEqual(['diy_guild', 'traders_guild']);
    expect(getCharacter(db)!.money).toBe(70);
    expect(getCharacter(db)!.faction_id).toBe('soviet');
  });

  it('rejects joining without enough army tags and leaves membership untouched', async () => {
    updateCharacter(db, { id: 1, money: 14 });
    const poor = await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'traders_guild' },
    });
    expect(poor.statusCode).toBe(400);
    expect(poor.json().error).toBe('not_enough_money');
    expect(getCharacter(db)!.money).toBe(14);
    expect(getGuildMembershipIds(db)).toEqual([]);
  });

  it('locks circle contracts until joining that circle', () => {
    const trade = contract('guild_trade_pepel_supply');
    const locked = getContractBoard(db, getCharacter(db)!, [trade]);
    expect(locked[0]).toMatchObject({
      canAccept: false,
      reason: 'guild_member',
    });
    expect(acceptContract(db, getCharacter(db)!, trade, gameData.items.items, Date.now()))
      .toEqual({ ok: false, error: 'guild_member' });
    const apiLocked = getContractBoard(db, getCharacter(db)!, [trade]);
    expect(apiLocked[0].reason).toBe('guild_member');

    addGuildMembership(db, 'traders_guild');
    const unlocked = getContractBoard(db, getCharacter(db)!, [trade]);
    expect(unlocked[0].canAccept).toBe(true);
    expect(unlocked[0].reason).toBeUndefined();
    expect(acceptContract(db, getCharacter(db)!, trade, gameData.items.items, Date.now()).ok)
      .toBe(true);

    // Claim rechecks membership if the circle row disappears.
    addItem(db, 'medkit', 4);
    updateCharacter(db, { id: 1, location_id: 'pepel' });
    db.prepare('DELETE FROM character_guild_memberships WHERE character_id = 1').run();
    expect(claimContract(db, trade, { items: gameData.items.items })).toEqual({
      ok: false,
      error: 'guild_member',
    });
  });

  it('does not gate territorial faction contracts by circle membership', () => {
    const board = getContractBoard(
      db,
      getCharacter(db)!,
      getAllContracts(db, getCharacter(db), gameData),
    );
    const local = board.find((entry) => entry.contract.id === 'zarya_rats');
    expect(local?.canAccept).toBe(true);
    expect(local?.reason).toBeUndefined();
  });

  it('opens first circle contracts to every profession and gates advanced ones by profession', () => {
    const basics = [
      'guild_trade_pepel_supply',
      'guild_trade_soviet_supply',
      'guild_stalker_pine_scouts',
      'guild_assassin_soviet',
      'guild_assassin_usa',
      'guild_diy_turret_circuit',
      'guild_diy_robot_servo',
    ];
    for (const id of basics) {
      const entry = contract(id);
      expect(entry.professionId, id).toBeUndefined();
      expect(entry.minFactionReputation, id).toBe(0);
    }
    const advanced: Record<string, string> = {
      guild_trade_rusty_ammo: 'trader',
      guild_stalker_lost_caravan: 'stalker',
      guild_assassin_europe: 'mercenary',
      guild_assassin_china: 'mercenary',
      guild_diy_caravan_axle: 'engineer',
      guild_diy_truck_plating: 'engineer',
    };
    for (const [id, profession] of Object.entries(advanced)) {
      const entry = contract(id);
      expect(entry.professionId, id).toBe(profession);
      expect(entry.minProfessionRank, id).toBe(1);
      expect(entry.minFactionReputation, id).toBe(GUILD_REPUTATION_SOFT_CAP);
    }
    addGuildMembership(db, 'diy_guild');
    updateCharacter(db, { id: 1, profession: 'scavenger' });
    const served = contract('guild_diy_robot_servo');
    expect(acceptContract(db, getCharacter(db)!, served, gameData.items.items, Date.now()).ok)
      .toBe(true);
    addItem(db, 'scrap_metal', 6);
    expect(claimContract(db, served, { items: gameData.items.items }).ok).toBe(true);
    expect(getReputation(db, 'diy_guild')).toBe(3);
    const advancedDiy = contract('guild_diy_caravan_axle');
    expect(acceptContract(db, getCharacter(db)!, advancedDiy, gameData.items.items, Date.now()))
      .toEqual({ ok: false, error: 'profession' });
    updateCharacter(db, { id: 1, profession: 'engineer' });
    expect(acceptContract(db, getCharacter(db)!, advancedDiy, gameData.items.items, Date.now()))
      .toEqual({ ok: false, error: 'guild_rank' });
    setReputation(db, 'diy_guild', GUILD_REPUTATION_SOFT_CAP);
    expect(acceptContract(db, getCharacter(db)!, advancedDiy, gameData.items.items, Date.now()).ok)
      .toBe(true);
  });

  it('soft-caps basic circle reputation at 25 while advanced contracts stay fast', () => {
    expect(GUILD_REPUTATION_SOFT_CAP).toBe(25);
    addGuildMembership(db, 'traders_guild');
    setReputation(db, 'traders_guild', GUILD_REPUTATION_SOFT_CAP);
    updateCharacter(db, { id: 1, profession: 'trader' });

    const basic = contract('guild_trade_pepel_supply');
    expect(acceptContract(db, getCharacter(db)!, basic, gameData.items.items, Date.now()).ok)
      .toBe(true);
    addItem(db, 'medkit', 4);
    updateCharacter(db, { id: 1, location_id: 'pepel' });
    const slow = claimContract(db, basic, { items: gameData.items.items });
    expect(slow.ok).toBe(true);
    if (slow.ok && slow.rewards) {
      expect(slow.rewards.reputations.find((r) => r.factionId === 'traders_guild')?.amount)
        .toBe(1);
      expect(slow.rewards.reputations.find((r) => r.factionId === 'usa')?.amount).toBe(1);
    }
    expect(getReputation(db, 'traders_guild')).toBeGreaterThan(GUILD_REPUTATION_SOFT_CAP);

    updateCharacter(db, { id: 1, location_id: 'zarya' });
    const advanced = contract('guild_trade_rusty_ammo');
    expect(acceptContract(db, getCharacter(db)!, advanced, gameData.items.items, Date.now()).ok)
      .toBe(true);
    addItem(db, 'ammo_medium', 5);
    updateCharacter(db, { id: 1, location_id: 'rusty_key' });
    const fast = claimContract(db, advanced, { items: gameData.items.items });
    expect(fast.ok).toBe(true);
    if (fast.ok && fast.rewards) {
      expect(fast.rewards.reputations.find((r) => r.factionId === 'traders_guild')?.amount)
        .toBe(8);
    }
    expect(getReputation(db, 'traders_guild')).toBeGreaterThan(GUILD_REPUTATION_SOFT_CAP);
  });

  it('removes circle memberships when the character is deleted', () => {
    addGuildMembership(db, 'free_stalkers');
    expect(deleteCharacter(db, 1)).toBe(true);
    const count = db
      .prepare('SELECT COUNT(*) AS c FROM character_guild_memberships')
      .get() as { c: number };
    expect(count.c).toBe(0);
  });
});
