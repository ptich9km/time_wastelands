// v0.21: instance upgrades and perk/armour bonuses must be visible in the
// inventory, the bank and the battle range highlight. These tests pin the
// display contract that used to show a Type 54 as "3 hexes" after a range
// upgrade, and the missing arms armour slot.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { addItem, equipItem } from '../server/db/inventory-repo';
import { updateCharacter } from '../server/db/character-repo';
import { applyOnlineRegen } from '../server/game/entities/regeneration';
import { inventoryRoutes } from '../server/api/inventory';
import { characterRoutes } from '../server/api/character';
import { bankRoutes } from '../server/api/bank';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { buildBattleState } from '../server/game/battle/start';
import { battleHighlight } from '../server/game/battle/engine';
import { getCharacterPerkBonuses } from '../server/game/entities/perk';
import { hexKey } from '../server/game/battle/hex';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

function equipType54(db: ReturnType<typeof openDb>, upgradeRange = 1) {
  db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
  const row = addItem(db, 'type54', 1, 'weapon', [], true);
  db.prepare('UPDATE inventory SET upgrade_range = ? WHERE id = ?').run(upgradeRange, row.id);
  return row;
}

describe('v0.21 effective instance stats', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = Fastify();
    app.decorate('db', openDb(':memory:'));
    app.decorate('gameData', gameData as GameData);
    await app.register(inventoryRoutes);
    await app.register(bankRoutes);
    await app.register(characterRoutes);
    await app.listen({ port: 0 });
    createCharacter(app.db, {
      name: 'Оружейник',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    updateCharacter(app.db, { id: 1, money: 5000 });
    addItem(app.db, 'scrap_metal', 10);
    addItem(app.db, 'polymer', 10);
  });

  afterEach(async () => {
    await app.close();
    app.db.close();
  });

  it('does not let a three-piece set push regen above persisted hp_max', async () => {
    const character = getCharacter(app.db)!;
    for (const itemId of ['scrapper_helmet', 'scrapper_vest', 'scrapper_coat']) {
      const row = addItem(app.db, itemId, 1, null, [], true);
      const equipped = equipItem(app.db, character, row.id, gameData);
      expect(equipped.ok).toBe(true);
    }
    const stored = updateCharacter(app.db, {
      id: 1,
      last_regen_at: new Date(Date.now() - 90_000).toISOString(),
    });
    const result = applyOnlineRegen(
      app.db,
      stored,
      gameData.perks.perks,
      Date.now(),
    );
    expect(stored.hp_current).toBe(stored.hp_max);
    expect(result.healed).toBe(0);
    expect(result.character.hp_current).toBe(stored.hp_max);
    expect(result.character.hp_max).toBe(65);

    const rest = await app.inject({ method: 'POST', url: '/api/character/rest' });
    expect(rest.statusCode).toBe(400);
    expect(rest.json()).toEqual({ error: 'full_hp' });
  });

  it('shows an upgraded Type 54 range and keeps the base value', async () => {
    equipType54(app.db, 1);
    const res = await app.inject({ method: 'GET', url: '/api/inventory' });
    expect(res.statusCode).toBe(200);
    const weapon = res
      .json()
      .items.find((entry: { itemId: string }) => entry.itemId === 'type54');
    expect(weapon.item.range).toBe(4);
    expect(weapon.baseItem.range).toBe(3);
    expect(weapon.condition.range).toBe(1);
  });

  it('adds the equipped weapon perk range to the displayed stat', async () => {
    equipType54(app.db, 1);
    // Direct insert bypasses the perk level gate; this test only checks the
    // display aggregation, not perk availability.
    app.db
      .prepare('INSERT INTO character_perks (character_id, perk_id) VALUES (1, ?)')
      .run('eagle_eye_1');
    const res = await app.inject({ method: 'GET', url: '/api/inventory' });
    const weapon = res
      .json()
      .items.find((entry: { itemId: string }) => entry.itemId === 'type54');
    expect(weapon.item.range).toBe(5);
    expect(weapon.combatBonuses.perkRange).toBe(1);
  });

  it('keeps upgraded range and condition in the bank payload', async () => {
    const row = addItem(app.db, 'type54', 1, null, [], true);
    app.db.prepare('UPDATE inventory SET upgrade_range = 1 WHERE id = ?').run(row.id);
    const deposit = await app.inject({
      method: 'POST',
      url: '/api/bank/deposit',
      payload: { inventoryId: row.id },
    });
    expect(deposit.statusCode).toBe(200);
    const bank = await app.inject({ method: 'GET', url: '/api/bank' });
    const stored = bank.json().bank.find((entry: { itemId: string }) => entry.itemId === 'type54');
    expect(stored.item.range).toBe(4);
    expect(stored.baseItem.range).toBe(3);
    expect(stored.condition.range).toBe(1);
  });

  it('equips the arms armour piece into the battle participant', () => {
    const character = getCharacter(app.db)!;
    const state = buildBattleState(
      app.db,
      gameData.world,
      character,
      [{ ...gameData.mobs.mobs.find((mob) => mob.id === 'pipe_rat')! }],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    const player = state.participants.find((participant) => participant.kind === 'player')!;
    // leather_jacket has arms: 1; the old code forced the slot to null.
    expect(player.equipment.armor.arms).toBe('leather_jacket');
  });

  it('highlights the upgraded and perk-extended shooting range', () => {
    equipType54(app.db, 1);
    const character = getCharacter(app.db)!;
    const state = buildBattleState(
      app.db,
      gameData.world,
      character,
      [{ ...gameData.mobs.mobs.find((mob) => mob.id === 'pipe_rat')! }],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    state.map.obstacles = [];
    const player = state.participants.find((participant) => participant.kind === 'player')!;
    const atFour = hexKey({ q: player.hex.q + 4, r: player.hex.r });
    const atFive = hexKey({ q: player.hex.q + 5, r: player.hex.r });

    const base = battleHighlight({
      state,
      action: 'shoot',
      config: gameData.battleConfig,
      items: gameData.items.items,
      actorId: player.id,
    });
    expect(base.los).toContain(atFour);
    expect(base.los).not.toContain(atFive);

    app.db
      .prepare('INSERT INTO character_perks (character_id, perk_id) VALUES (1, ?)')
      .run('eagle_eye_1');
    const extended = battleHighlight({
      state,
      action: 'shoot',
      config: gameData.battleConfig,
      items: gameData.items.items,
      actorId: player.id,
      playerBonuses: getCharacterPerkBonuses(app.db, gameData.perks.perks),
    });
    expect(extended.los).toContain(atFive);
  });
});
