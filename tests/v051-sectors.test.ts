// v0.51: sector grouping for the 60 world locations and the central safe zone.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { loadGameData, crossValidate } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { ensureStrategySeeded, ensureStrategyTick } from '../server/game/world/strategy';
import { ensureAgentTick } from '../server/game/world/agents';
import { sectorSummaries } from '../server/game/world/sectors';
import { listAgents, saveAgent } from '../server/db/agent-repo';
import { worldRoutes } from '../server/api/world';
import { actorRoutes } from '../server/api/actor';
import { agentRoutes } from '../server/api/agents';
import {
  getLocationStrategy,
  listFactionStrategies,
  listLocationStrategies,
  saveFactionStrategy,
  saveLocationStrategy,
} from '../server/db/strategy-repo';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Сектор',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
});

afterEach(() => {
  db.close();
});

describe('v0.51 sectors', () => {
  it('assigns every world location to exactly one sector', () => {
    const sectors = gameData.sectors;
    expect(sectors).toBeDefined();
    const locationIds = new Set(gameData.world.locations.map((location) => location.id));
    const assigned = Object.keys(sectors!.assignments);
    expect(assigned).toHaveLength(locationIds.size);
    expect(new Set(assigned)).toEqual(locationIds);
    const sectorIds = new Set(sectors!.sectors.map((sector) => sector.id));
    for (const [locationId, sectorId] of Object.entries(sectors!.assignments)) {
      expect(sectorIds.has(sectorId), `${locationId} -> ${sectorId}`).toBe(true);
    }
  });

  it('keeps the free city alone in the central safe sector', () => {
    const sectors = gameData.sectors!;
    const central = sectors.sectors.find((sector) => sector.kind === 'central');
    expect(central).toBeDefined();
    expect(central!.safeZone).toBe(true);
    expect(central!.capturable).toBe(false);
    const members = Object.entries(sectors.assignments)
      .filter(([, sectorId]) => sectorId === central!.id)
      .map(([locationId]) => locationId);
    expect(members).toEqual(['zarya']);
    expect(gameData.world.locations.find((location) => location.id === 'zarya')?.freeCity).toBe(true);
  });

  it('puts each faction base in its own sector and the teleport hub in neutral', () => {
    const sectors = gameData.sectors!;
    const bases: Record<string, string> = {
      soviet: 'soviet_base',
      usa: 'pepel',
      europe: 'rusty_key',
      china: 'caravan_stop',
    };
    for (const [factionId, baseId] of Object.entries(bases)) {
      const sector = sectors.sectors.find((entry) => entry.factionId === factionId);
      expect(sector, factionId).toBeDefined();
      expect(sectors.assignments[baseId]).toBe(sector!.id);
    }
    const neutral = sectors.sectors.find((sector) => sector.kind === 'neutral');
    expect(neutral?.hubLocationId).toBe('ash_fields');
    expect(sectors.assignments.ash_fields).toBe(neutral!.id);
  });

  it('rejects an unassigned location and an unknown sector', () => {
    const sectors = gameData.sectors!;
    const unassigned = { ...sectors.assignments };
    delete unassigned.zarya;
    expect(() =>
      crossValidate({ ...gameData, sectors: { ...sectors, assignments: unassigned } }),
    ).toThrow(/не отнесена к сектору/);

    expect(() =>
      crossValidate({
        ...gameData,
        sectors: {
          ...sectors,
          assignments: { ...sectors.assignments, zarya: 'missing_sector' },
        },
      }),
    ).toThrow(/неизвестный сектор/);
  });

  it('derives a level range for every sector from its locations', () => {
    const summaries = new Map(
      sectorSummaries(gameData).map((sector) => [sector.id, sector.levelRange]),
    );
    expect(summaries.get('central')).toEqual([1, 3]);
    expect(summaries.has('frontier')).toBe(false);
    for (const faction of ['soviet', 'usa', 'europe', 'china']) {
      expect(summaries.get(faction)?.[0]).toBe(1);
      expect(summaries.get(faction)?.[1]).toBeGreaterThanOrEqual(22);
    }
    for (const sector of sectorSummaries(gameData)) {
      expect(sector.levelRange[0]).toBeLessThanOrEqual(sector.levelRange[1]);
    }
  });

  it('rejects an actor attack in the central safe zone', async () => {
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(worldRoutes);
    await app.register(actorRoutes);
    const world = await app.inject({ method: 'GET', url: '/api/world' });
    expect(world.statusCode).toBe(200);
    expect(world.json().sectors).toHaveLength(6);
    expect(
      world.json().locations.find((entry: { id: string }) => entry.id === 'zarya').sectorId,
    ).toBe('central');
    const loc = await app.inject({ method: 'GET', url: '/api/location/zarya' });
    expect(loc.statusCode).toBe(200);
    expect(loc.json().sectorId).toBe('central');
    expect(loc.json().sector.nameKey).toBe('sector.central.name');
    expect(loc.json().sector.levelRange).toEqual([1, 3]);
    const actor = loc.json().actors[0];
    expect(actor).toBeDefined();
    const attack = await app.inject({
      method: 'POST',
      url: `/api/actors/${actor.id}/attack`,
      payload: {},
    });
    expect(attack.statusCode).toBe(400);
    expect(attack.json().error).toBe('safe_zone');
    await app.close();
  });

  it('rejects an agent attack in the central safe zone', async () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.9);
    const agent = listAgents(db)[0];
    agent.locationId = 'zarya';
    saveAgent(db, agent);
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(agentRoutes);
    const attack = await app.inject({
      method: 'POST',
      url: `/api/agents/${agent.id}/attack`,
      payload: {},
    });
    expect(attack.statusCode).toBe(400);
    expect(attack.json().error).toBe('safe_zone');
    await app.close();
  });

  it('never captures the central safe zone', () => {
    ensureStrategySeeded(db, gameData);
    // Every other location belongs to the Soviets, so their only neutral
    // neighbour is the free city. Without the safe-zone guard the huge army
    // would take it on this tick.
    for (const state of listLocationStrategies(db)) {
      if (state.locationId === 'zarya') continue;
      saveLocationStrategy(db, {
        ...state,
        controllerId: 'soviet',
        garrison: state.garrison,
      });
    }
    for (const faction of listFactionStrategies(db)) {
      saveFactionStrategy(db, {
        ...faction,
        military: faction.factionId === 'soviet' ? 100 : 0,
        supplies: 1000,
        scrap: 1000,
        polymer: 1000,
      });
    }
    const zarya = getLocationStrategy(db, 'zarya')!;
    saveLocationStrategy(db, { ...zarya, controllerId: null, garrison: 0 });

    ensureStrategyTick(db, gameData, 1_000, () => 0.9, new Set());

    expect(getLocationStrategy(db, 'zarya')!.controllerId).toBeNull();
  });
});
