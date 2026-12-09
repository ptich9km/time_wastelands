// v0.35: high-level road patrols.
//
// Patrols used to be fixed level 4, which made the 13-22 zones a joke. They now
// scale to the location band, and deep zones can send free stalkers instead of
// a faction checkpoint.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { getBattle } from '../server/db/battle-repo';
import {
  findRoadEncounterNpc,
  getPatrolMob,
  rollRoadEncounter,
  scalePatrolMob,
} from '../server/game/entities/faction';
import { factionRoutes } from '../server/api/faction';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Патрульный',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
});

afterEach(() => {
  db.close();
});

describe('v0.35 patrol scaling', () => {
  it('scales HP, stats and damage with the zone level', () => {
    const base = getPatrolMob('soviet_patrol')!;
    const high = getPatrolMob('soviet_patrol', 22)!;
    expect(base.level).toBe(4);
    expect(high.level).toBe(22);
    expect(high.hp).toBeGreaterThan(base.hp * 2);
    expect(high.attack.max).toBeGreaterThan(base.attack.max * 2);
    expect(high.stats.str).toBeGreaterThan(base.stats.str);
    expect(high.tags).toContain('scaled');
  });

  it('never downgrades a patrol and clamps above the level cap', () => {
    const base = getPatrolMob('soviet_patrol')!;
    expect(scalePatrolMob(base, 1)).toBe(base);
    expect(scalePatrolMob(base, 99).level).toBe(22);
  });
});

describe('v0.35 stalker encounters', () => {
  it('sends free stalkers in deep zones', () => {
    const sequence = (...values: number[]) => {
      let index = 0;
      return () => values[Math.min(index++, values.length - 1)];
    };
    // 0.01 passes the encounter roll, 0.01 passes the stalker roll.
    const stalker = rollRoadEncounter(sequence(0.01, 0.01), {}, { levelRange: [19, 25] });
    expect(stalker?.factionId).toBe('free_stalkers');
    expect(stalker?.mobId).toBe('stalker_patrol');
  });

  it('keeps faction patrols in low-level zones', () => {
    const sequence = (...values: number[]) => {
      let index = 0;
      return () => values[Math.min(index++, values.length - 1)];
    };
    const patrol = rollRoadEncounter(sequence(0.01, 0.5), {}, { levelRange: [1, 5] });
    expect(patrol).not.toBeNull();
    expect(patrol?.factionId).not.toBe('free_stalkers');
  });

  it('finds the stalker pseudo-NPC for the attack route', () => {
    const entry = findRoadEncounterNpc('stalker_patrol');
    expect(entry?.npc.mobId).toBe('stalker_patrol');
    expect(entry?.faction.id).toBe('free_stalkers');
  });
});

describe('v0.35 patrol battle', () => {
  it('starts a patrol fight at the zone level and stores it in the context', async () => {
    updateCharacter(db, { id: 1, location_id: 'hell_gate', level: 22 });
    const app: FastifyInstance = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(factionRoutes);
    const res = await app.inject({
      method: 'POST',
      url: '/api/faction/attack',
      payload: { npcId: 'soviet_patrol' },
    });
    expect(res.statusCode).toBe(201);
    const battle = getBattle(db, res.json().battleId)!;
    expect(battle.context.patrolLevel).toBe(22);
    const mob = battle.participants.find((participant) => participant.kind === 'mob')!;
    expect(mob.mobLevel).toBe(22);
    await app.close();
  });
});
