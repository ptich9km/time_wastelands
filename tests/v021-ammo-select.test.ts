// v0.21: explicit ammo selection and per-item consumption.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { applyAction } from '../server/game/battle/engine';
import { settleAmmoAfterBattle } from '../server/game/battle/ammo-settlement';
import { buildBattleState } from '../server/game/battle/start';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
setI18n(loadI18n(path.join(ROOT, 'data')));

describe('v0.21 ammo selection', () => {
  let db: ReturnType<typeof openDb>;

  beforeEach(() => {
    db = openDb(':memory:');
    createCharacter(db, {
      name: 'Стрелок',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    addItem(db, 'ak47', 1, 'weapon', [], true);
    addItem(db, 'ammo_medium', 1);
    addItem(db, 'ammo_ap', 1);
  });

  afterEach(() => db.close());

  function build() {
    const state = buildBattleState(
      db,
      gameData.world,
      getCharacter(db)!,
      [gameData.mobs.mobs.find((mob) => mob.id === 'pipe_rat')!],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    // This suite tests ammo accounting, not cover; random arena obstacles made
    // the test flake between runs.
    state.map.obstacles = [];
    return state;
  }

  it('starts on the best ammo and exposes both choices', () => {
    const state = build();
    const player = state.participants.find((p) => p.id === 'player')!;
    expect(player.ammoChoiceId).toBe('ammo_ap');
    expect(player.ammoBonus).toBe(5);
    expect(player.ammoPenBonus).toBe(20);
    expect(player.ammoChoices?.map((choice) => choice.itemId)).toEqual([
      'ammo_ap',
      'ammo_medium',
    ]);
    expect(player.weaponCharges).toBe(10);
  });

  it('switches ammo without touching the other item pool', () => {
    const state = build();
    const result = applyAction({
      state,
      action: { type: 'selectAmmo', itemId: 'ammo_medium' },
      config: gameData.battleConfig,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      inventory: getInventory(db),
      rng: () => 0.5,
      lang: 'ru',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const player = result.newState.participants.find((p) => p.id === 'player')!;
    expect(player.ammoChoiceId).toBe('ammo_medium');
    expect(player.ammoBonus).toBe(0);
    expect(player.ammoPenBonus).toBe(0);
    expect(player.weaponCharges).toBe(8);
    expect(player.ammoPoolsByItem?.ammo_ap).toBe(10);
    expect(player.ammoPoolsByItem?.ammo_medium).toBe(8);
  });

  it('consumes only the selected ammo item and settles its own pack', () => {
    const state = build();
    const switched = applyAction({
      state,
      action: { type: 'selectAmmo', itemId: 'ammo_medium' },
      config: gameData.battleConfig,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      inventory: getInventory(db),
      rng: () => 0.5,
      lang: 'ru',
    });
    expect(switched.ok).toBe(true);
    if (!switched.ok) return;
    const target = switched.newState.participants.find((p) => p.kind === 'mob')!;
    const shot = applyAction({
      state: switched.newState,
      action: { type: 'shoot', targetId: target.id, zone: 'torso' },
      config: gameData.battleConfig,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      inventory: getInventory(db),
      rng: () => 0.5,
      lang: 'ru',
    });
    expect(shot.ok).toBe(true);
    if (!shot.ok) return;
    const player = shot.newState.participants.find((p) => p.id === 'player')!;
    expect(player.ammoPoolsByItem?.ammo_medium).toBeLessThan(8);
    expect(player.ammoPoolsByItem?.ammo_medium).toBeGreaterThan(0);
    expect(player.ammoPoolsByItem?.ammo_ap).toBe(10);

    settleAmmoAfterBattle(
      db,
      player,
      gameData.items.items.find((item) => item.id === 'ak47'),
      gameData.items.items,
    );
    const medium = getInventory(db).find((row) => row.itemId === 'ammo_medium')!;
    const ap = getInventory(db).find((row) => row.itemId === 'ammo_ap')!;
    expect(medium.rounds).toBe(player.ammoPoolsByItem?.ammo_medium);
    expect(medium.qty).toBe(1);
    expect(ap.rounds).toBe(0);
    expect(ap.qty).toBe(1);
  });
});
