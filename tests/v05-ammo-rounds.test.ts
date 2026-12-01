// v0.5-fix: ammo packs keep their unused rounds and ammo recipes are instant.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { ammoRoundCount, splitAmmoRounds } from '../server/game/items/ammo';
import { settleAmmoAfterBattle } from '../server/game/battle/ammo-settlement';
import { buildBattleState } from '../server/game/battle/start';
import { craft } from '../server/game/entities/craft';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
setI18n(loadI18n(path.join(ROOT, 'data')));

describe('v0.5 ammo rounds', () => {
  let db: ReturnType<typeof openDb>;

  beforeEach(() => {
    db = openDb(':memory:');
    createCharacter(db, {
      name: 'Стрелок',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    addItem(db, 'army_pistol', 1, 'weapon', [], true);
  });

  afterEach(() => db.close());

  it('converts between packs and loose rounds without losing a partial pack', () => {
    expect(ammoRoundCount({ qty: 2 }, 10)).toBe(20);
    expect(ammoRoundCount({ qty: 2, rounds: 7 }, 10)).toBe(17);
    expect(splitAmmoRounds(7, 10)).toEqual({ qty: 1, rounds: 7 });
    expect(splitAmmoRounds(17, 10)).toEqual({ qty: 2, rounds: 7 });
    expect(splitAmmoRounds(20, 10)).toEqual({ qty: 2, rounds: 0 });
    expect(splitAmmoRounds(0, 10)).toEqual({ qty: 0, rounds: 0 });
  });

  it('loads the magazine from a partially spent pack', () => {
    const row = addItem(db, 'ammo_light', 2);
    db.prepare('UPDATE inventory SET rounds = ? WHERE id = ?').run(7, row.id);

    const state = buildBattleState(
      db,
      gameData.world,
      getCharacter(db)!,
      [gameData.mobs.mobs[0]],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    const player = state.participants.find((p) => p.kind === 'player')!;
    expect(player.ammoTotal).toBe(17);
    expect(player.weaponCharges).toBe(8);
    expect(player.ammoReserve).toBe(9);
  });

  it('writes the leftover rounds back after a fight', () => {
    addItem(db, 'ammo_light', 2);
    const state = buildBattleState(
      db,
      gameData.world,
      getCharacter(db)!,
      [gameData.mobs.mobs[0]],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    const player = state.participants.find((p) => p.kind === 'player')!;
    // Three shots fired: 20 -> 17 rounds, the opened pack keeps 7.
    player.weaponCharges = 7;
    player.ammoReserve = 10;

    const settlement = settleAmmoAfterBattle(
      db,
      player,
      gameData.items.items.find((i) => i.id === 'army_pistol'),
      gameData.items.items,
    );
    expect(settlement.drained).toBe(false);
    const row = getInventory(db).find((r) => r.itemId === 'ammo_light')!;
    expect(row.qty).toBe(2);
    expect(row.rounds).toBe(7);
    expect(ammoRoundCount(row, 10)).toBe(17);
  });

  it('keeps a single opened pack visible instead of deleting it', () => {
    addItem(db, 'ammo_light', 1);
    const state = buildBattleState(
      db,
      gameData.world,
      getCharacter(db)!,
      [gameData.mobs.mobs[0]],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    const player = state.participants.find((p) => p.kind === 'player')!;
    player.weaponCharges = 2;
    player.ammoReserve = 5;

    settleAmmoAfterBattle(
      db,
      player,
      gameData.items.items.find((i) => i.id === 'army_pistol'),
      gameData.items.items,
    );
    const row = getInventory(db).find((r) => r.itemId === 'ammo_light')!;
    expect(row.qty).toBe(1);
    expect(row.rounds).toBe(7);
  });

  it('crafts basic ammo instantly into the inventory', () => {
    addItem(db, 'scrap_metal', 2);
    addItem(db, 'sulfur', 1);
    const result = craft(
      db,
      getCharacter(db)!,
      'craft_ammo_light',
      gameData.recipes.recipes,
      { items: gameData.items.items },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mode).toBe('instant');
    const row = getInventory(db).find((r) => r.itemId === 'ammo_light');
    expect(row?.qty).toBe(2);
    expect(row?.rounds).toBe(0);
  });
});
