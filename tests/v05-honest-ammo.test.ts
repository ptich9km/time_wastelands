// v0.5: battle start loads the magazine from the real inventory ammo pool.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { buildBattleState } from '../server/game/battle/start';
import { applyAction } from '../server/game/battle/engine';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
setI18n(loadI18n(path.join(ROOT, 'data')));

describe('v0.5 honest ammo', () => {
  let db: ReturnType<typeof openDb>;

  beforeEach(() => {
    db = openDb(':memory:');
    db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    createCharacter(db, {
      name: 'Стрелок',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    addItem(db, 'army_pistol', 1, 'weapon', [], true);
  });

  afterEach(() => db.close());

  it('loads the magazine from loose rounds and keeps the rest as reserve', () => {
    addItem(db, 'ammo_light', 2);
    const character = getCharacter(db)!;
    const state = buildBattleState(
      db,
      gameData.world,
      character,
      [gameData.mobs.mobs[0]],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    const player = state.participants.find((p) => p.kind === 'player')!;
    expect(player.ammoTotal).toBe(20);
    expect(player.weaponCharges).toBe(8);
    expect(player.ammoReserve).toBe(12);
  });

  it('switches to a backpack weapon and loads it from its own ammo type', () => {
    addItem(db, 'ammo_medium', 2);
    const shotgunRow = addItem(db, 'toz34', 1, null, [], true);
    const character = getCharacter(db)!;
    const state = buildBattleState(
      db,
      gameData.world,
      character,
      [gameData.mobs.mobs[0]],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    const result = applyAction({
      state,
      action: { type: 'switchWeapon', itemId: 'toz34', inventoryId: shotgunRow.id },
      config: gameData.battleConfig,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      inventory: getInventory(db),
      rng: () => 0.5,
      lang: 'ru',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const player = result.newState.participants.find((p) => p.kind === 'player')!;
    expect(player.equipment.weaponId).toBe('toz34');
    expect(player.equipment.weaponInventoryId).toBe(shotgunRow.id);
    expect(player.ap).toBe(21 - gameData.battleConfig.apCosts.switchWeapon);
    expect(player.weaponCharges).toBe(2);
    expect(player.ammoReserve).toBeGreaterThan(0);
  });
});
