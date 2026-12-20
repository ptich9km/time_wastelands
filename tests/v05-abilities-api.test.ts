// v0.5-fix: psi ability list is gated by the psionik profession and exposes
// the current psi pool/cooldowns for the battle toolbar.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { abilityRoutes } from '../server/api/abilities';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
setI18n(loadI18n(path.join(ROOT, 'data')));
let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Псионик',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  await app.register(abilityRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

describe('v0.5 psi ability API', () => {
  it('does not expose abilities to a non-psionik character', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/abilities' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.available).toBe(false);
    expect(body.abilities).toHaveLength(0);
    expect(body.locked).toHaveLength(gameData.abilities.abilities.length);
  });

  it('exposes the psi abilities unlocked at the current level', async () => {
    updateCharacter(db, { id: 1, profession: 'psionik', level: 7, psi_current: 21, psi_awakened: 1 });
    const res = await app.inject({ method: 'GET', url: '/api/abilities' });
    const body = res.json();
    expect(body.available).toBe(true);
    expect(body.psi).toBe(21);
    expect(body.psiMax).toBe(147);
    expect(body.abilities.map((ability: { id: string }) => ability.id)).toEqual([
      'pyrokinesis',
      'cure',
      'antidote',
      'blinding_ray',
      'psi_shield',
      'psi_stun',
    ]);
    expect(getCharacter(db)!.profession).toBe('psionik');
  });
});
