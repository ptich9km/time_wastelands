// v0.3 backlog: the medic's heal_mult now scales every healing source —
// resting, out-of-battle medkits and in-battle item use. repair_discount has
// no consumer yet because the game has no repair mechanic.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../server/db';
import { characterRoutes } from '../server/api/character';
import { inventoryRoutes } from '../server/api/inventory';
import {
  createCharacter,
  getCharacter,
} from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem, getInventory } from '../server/db/inventory-repo';
import {
  chooseProfession,
  getProfessionBonuses,
} from '../server/game/entities/profession';
import { buildBattleState } from '../server/game/battle/start';
import { applyAction } from '../server/game/battle/engine';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const PROFESSIONS = gameData.professions.professions;
const PERKS = gameData.perks.perks;
const MEDIC_HEAL_MULT = 1.3;

describe('v0.3 heal_mult: medic healing bonus', () => {
  let app: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    app = Fastify();
    app.decorate('db', openDb(':memory:'));
    app.decorate('gameData', gameData as GameData);
    await app.register(characterRoutes);
    await app.register(inventoryRoutes);
    await app.listen({ port: 0 });
    const addr = app.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
    const res = await post('/api/character', { name: 'Странник' });
    expect(res.status).toBe(201);
  });

  afterEach(async () => {
    await app.close();
    app.db.close();
  });

  const post = (url: string, payload: unknown = {}) =>
    fetch(`${baseUrl}${url}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

  const character = async () =>
    (await (await fetch(`${baseUrl}/api/character`)).json()).character;

  function choose(professionId: string): void {
    const result = chooseProfession(
      app.db,
      getCharacter(app.db)!,
      professionId,
      PROFESSIONS,
      PERKS,
    );
    expect(result).toEqual({ ok: true });
  }

  function useMedkit(): Promise<Response> {
    addItem(app.db, 'medkit', 1);
    const row = getInventory(app.db).find((r) => r.itemId === 'medkit')!;
    return post('/api/inventory/use', { inventoryId: row.id });
  }

  function setMedicineSkill(value: number): void {
    app.db
      .prepare('UPDATE skills SET value = ? WHERE skill_type = ?')
      .run(value, 'medicine');
  }

  it('medic data carries heal_mult = 1.3', () => {
    expect(getProfessionBonuses('medic', PROFESSIONS).healMult).toBe(MEDIC_HEAL_MULT);
    expect(getProfessionBonuses(null, PROFESSIONS).healMult).toBe(1);
  });

  it('rest restores floor(hp_max * 0.3 * heal_mult) for a medic', async () => {
    choose('medic');
    const before = await character();
    updateCharacter(app.db, { id: 1, hp_current: 1 });

    const res = await post('/api/character/rest');
    expect(res.status).toBe(200);
    const after = (await res.json()).character;
    expect(after.hp_current).toBe(
      1 + Math.floor(before.hp_max * 0.3 * MEDIC_HEAL_MULT),
    );
  });

  it('out-of-battle medkit heals floor(20 * heal_mult) for a medic', async () => {
    choose('medic');
    updateCharacter(app.db, { id: 1, hp_current: 30 });

    const res = await useMedkit();
    expect(res.status).toBe(200);
    const data = (await res.json()) as { healed: number; character: { hp_current: number } };
    expect(data.healed).toBe(Math.floor(20 * MEDIC_HEAL_MULT));
    expect(data.character.hp_current).toBe(30 + Math.floor(20 * MEDIC_HEAL_MULT));
  });

  it('medicine skill and heal_mult stack: floor((20 + bonus) * heal_mult)', async () => {
    choose('medic');
    setMedicineSkill(10);
    updateCharacter(app.db, { id: 1, hp_current: 30 });

    const res = await useMedkit();
    expect(res.status).toBe(200);
    const data = (await res.json()) as { healed: number };
    expect(data.healed).toBe(Math.floor(22 * MEDIC_HEAL_MULT));
  });

  it('in-battle medkit use applies heal_mult', () => {
    choose('medic');
    const character = getCharacter(app.db)!;
    const mob = gameData.mobs.mobs[0];
    const state = buildBattleState(
      app.db,
      gameData.world,
      character,
      [mob],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    const player = state.participants.find((p) => p.kind === 'player')!;
    player.hp = 1;

    const result = applyAction({
      state,
      action: { type: 'useItem', itemId: 'medkit', inventoryId: 1 },
      config: gameData.battleConfig,
      items: gameData.items.items,
      mobs: [mob],
      rng: () => 0.5,
      lang: 'ru',
      professionBonuses: getProfessionBonuses('medic', PROFESSIONS),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const nextPlayer = result.newState.participants.find((p) => p.kind === 'player')!;
    expect(nextPlayer.hp).toBe(1 + Math.floor(20 * MEDIC_HEAL_MULT));
  });

  it('without a profession the heal is unchanged', async () => {
    updateCharacter(app.db, { id: 1, hp_current: 30 });
    const res = await useMedkit();
    const data = (await res.json()) as { healed: number };
    expect(data.healed).toBe(20);
  });
});
