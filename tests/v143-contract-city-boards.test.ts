// v1.43: contract boards are city-local; foreign boards no longer clutter the
// capital or every other city with "taken in another city" cards.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import {
  acceptContract,
  getAllContracts,
  getContractBoard,
} from '../server/game/economy/contracts';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const RANKS = gameData.professionRanks.ranks;

function setup(locationId: string) {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Контракт',
    startLocationId: locationId,
    items: gameData.items.items,
    newGame: true,
  });
  updateCharacter(db, { id: 1, level: 6, money: 1000, location_id: locationId });
  addItem(db, 'duffel_bag', 1, 'backpack');
  const contracts = getAllContracts(db, getCharacter(db), gameData);
  return { db, contracts };
}

describe('v1.43 city-local contract boards', () => {
  it('shows only contracts of the current city on each of the five boards', () => {
    const expectedLocal: Record<string, string> = {
      soviet_base: 'soviet_base_rats',
      zarya: 'zarya_rats',
      pepel: 'pepel_bandits',
      rusty_key: 'rusty_walkers',
      caravan_stop: 'caravan_stop_brutes',
    };
    for (const [cityId, localId] of Object.entries(expectedLocal)) {
      const { db, contracts } = setup(cityId);
      const board = getContractBoard(db, getCharacter(db)!, contracts, RANKS);
      expect(board.some((view) => view.contract.id === localId), cityId).toBe(true);
      for (const view of board) {
        expect(view.contract.locationId, `${cityId}:${view.contract.id}`).toBe(cityId);
        expect(view.reason, `${cityId}:${view.contract.id}`).not.toBe('location');
      }
      db.close();
    }
  });

  it('adds local contracts to the Soviet capital', () => {
    const { db, contracts } = setup('soviet_base');
    const ids = getContractBoard(db, getCharacter(db)!, contracts, RANKS)
      .filter((view) => view.reason === undefined)
      .map((view) => view.contract.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'soviet_base_rats',
        'soviet_base_bandits',
        'soviet_base_caravan_zarya',
      ]),
    );
    db.close();
  });

  it('keeps an active foreign contract visible so it can still be tracked and claimed', () => {
    const { db, contracts } = setup('zarya');
    const caravan = contracts.find((entry) => entry.id === 'zarya_caravan_pepel')!;
    const accepted = acceptContract(
      db,
      getCharacter(db)!,
      caravan,
      gameData.items.items,
      Date.now(),
      { professionRanks: RANKS },
    );
    expect(accepted.ok).toBe(true);
    updateCharacter(db, { id: 1, location_id: 'pepel' });
    const board = getContractBoard(db, getCharacter(db)!, contracts, RANKS);
    const active = board.find((view) => view.contract.id === 'zarya_caravan_pepel');
    expect(active?.status).toBe('active');
    expect(active?.reason).toBe('destination');
    expect(board.every((view) => view.contract.locationId === 'pepel' || view.status === 'active'))
      .toBe(true);
    updateCharacter(db, { id: 1, location_id: 'soviet_base' });
    const atDestination = getContractBoard(db, getCharacter(db)!, contracts, RANKS)
      .find((view) => view.contract.id === 'zarya_caravan_pepel');
    expect(atDestination?.canClaim).toBe(true);
    expect(atDestination?.reason).toBeUndefined();
    db.close();
  });
});
