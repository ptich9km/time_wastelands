// v1.44: faction loyalty audit. No state contract delivers to a hostile city,
// and a faction member is not offered contracts that employ or supply the
// opposing bloc. Allies (Soviet-China, USA-Europe) remain friendly.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addGuildMembership, addReputation } from '../server/db/faction-repo';
import {
  acceptContract,
  contractFactionBlocked,
  getAllContracts,
  getContractBoard,
  sameOrAlliedFaction,
} from '../server/game/economy/contracts';
import { addItem } from '../server/db/inventory-repo';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const RANKS = gameData.professionRanks.ranks;
const CONTRACTS = gameData.contracts!.contracts;
const LOCATIONS = new Map(gameData.world.locations.map((location) => [location.id, location]));

function setup(factionId: string | null) {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Контракт',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame: true,
  });
  updateCharacter(db, {
    id: 1,
    level: 6,
    money: 1000,
    location_id: 'zarya',
    ...(factionId ? { faction_id: factionId } : {}),
  });
  addItem(db, 'duffel_bag', 1, 'backpack');
  const contracts = getAllContracts(db, getCharacter(db), gameData);
  const board = getContractBoard(
    db,
    getCharacter(db)!,
    contracts,
    RANKS,
    gameData.world,
  );
  return { db, contracts, board };
}

describe('v1.44 contract faction loyalty', () => {
  it('never points a territorial faction contract at a hostile city', () => {
    const byId = new Map(CONTRACTS.map((contract) => [contract.id, contract]));
    expect(byId.get('zarya_caravan_pepel')?.destinationId).toBe('soviet_base');
    expect(byId.get('zarya_caravan_rusty')?.destinationId).toBe('caravan_stop');
    expect(byId.get('rusty_caravan_dragon')?.destinationId).toBe('pepel');
    for (const contract of CONTRACTS) {
      if (!contract.factionId || !contract.destinationId) continue;
      const isTerritorial = ['soviet', 'usa', 'europe', 'china'].includes(contract.factionId);
      if (!isTerritorial) continue;
      const controller = LOCATIONS.get(contract.destinationId)?.controllingFaction;
      if (!controller) continue;
      expect(
        sameOrAlliedFaction(contract.factionId, controller),
        `${contract.id}: ${contract.factionId} -> ${contract.destinationId} (${controller})`,
      ).toBe(true);
    }
  });

  it('hides enemy employers and hostile destinations for a Soviet character', () => {
    const { db, contracts, board } = setup('soviet');
    const ids = new Set(board.map((view) => view.contract.id));
    for (const id of [
      'zarya_rats',
      'zarya_caravan_rusty',
      'zarya_caravan_pepel',
      'trader_master_medkit_run',
      'engineer_master_electronics_run',
      'guild_trade_soviet_supply',
      'guild_diy_caravan_axle',
    ]) {
      expect(ids.has(id), id).toBe(true);
    }
    for (const id of [
      'trader_master_ammo_run',
      'engineer_master_scrap_run',
      'guild_trade_pepel_supply',
      'guild_trade_rusty_ammo',
      'guild_diy_truck_plating',
    ]) {
      expect(ids.has(id), id).toBe(false);
    }
    expect(
      contractFactionBlocked(
        getCharacter(db)!,
        contracts.find((entry) => entry.id === 'zarya_caravan_rusty')!,
        gameData.world,
      ),
    ).toBe(false);
    db.close();
  });

  it('offers the USA/Europe bloc its own routes and hides Soviet/Chinese ones', () => {
    for (const factionId of ['usa', 'europe']) {
      const { db, board } = setup(factionId);
      const ids = new Set(board.map((view) => view.contract.id));
      for (const id of [
        'trader_master_ammo_run',
        'engineer_master_scrap_run',
        'guild_trade_pepel_supply',
        'guild_trade_rusty_ammo',
        'guild_diy_truck_plating',
      ]) {
        expect(ids.has(id), `${factionId}:${id}`).toBe(true);
      }
      for (const id of [
        'zarya_rats',
        'zarya_caravan_rusty',
        'zarya_caravan_pepel',
        'trader_master_medkit_run',
        'engineer_master_electronics_run',
        'guild_trade_soviet_supply',
        'guild_diy_caravan_axle',
      ]) {
        expect(ids.has(id), `${factionId}:${id}`).toBe(false);
      }
      db.close();
    }
  });

  it('keeps every local contract visible for neutral characters', () => {
    const { db, board } = setup(null);
    const ids = new Set(board.map((view) => view.contract.id));
    for (const id of [
      'zarya_caravan_rusty',
      'trader_master_medkit_run',
      'trader_master_ammo_run',
      'guild_trade_pepel_supply',
      'guild_trade_soviet_supply',
    ]) {
      expect(ids.has(id), id).toBe(true);
    }
    db.close();
  });

  it('blocks assassination contracts against an allied faction too', () => {
    const { db } = setup('soviet');
    updateCharacter(db, { id: 1, level: 10, profession: 'mercenary' });
    addGuildMembership(db, 'assassins_guild');
    addReputation(db, 'assassins_guild', 25);
    const contracts = getAllContracts(db, getCharacter(db), gameData);
    const next = new Map(
      getContractBoard(db, getCharacter(db)!, contracts, RANKS, gameData.world).map(
        (view) => [view.contract.id, view],
      ),
    );
    expect(next.get('guild_assassin_soviet')?.reason).toBe('own_faction');
    expect(next.get('guild_assassin_china')?.reason).toBe('own_faction');
    expect(next.get('guild_assassin_usa')?.canAccept).toBe(true);
    db.close();
  });

  it('rejects accepting a hidden hostile contract through the API', () => {
    const { db } = setup('soviet');
    const ammo = getAllContracts(db, getCharacter(db), gameData).find(
      (entry) => entry.id === 'trader_master_ammo_run',
    )!;
    expect(
      acceptContract(db, getCharacter(db)!, ammo, gameData.items.items, Date.now(), {
        professionRanks: RANKS,
        world: gameData.world,
      }),
    ).toEqual({ ok: false, error: 'foreign_faction' });
    db.close();
  });
});
