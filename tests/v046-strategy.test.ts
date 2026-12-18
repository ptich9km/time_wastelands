// v0.46: strategic OOS layer. Faction income, neutral expansion and the
// player's bubble are the first slice of the two-level world.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  bubbleForLocation,
  ensureStrategySeeded,
  ensureStrategyTick,
  STRATEGY_TICK_MS,
} from '../server/game/world/strategy';
import {
  getFactionStrategy,
  listFactionStrategies,
  listLocationStrategies,
  listRelations,
  saveFactionStrategy,
  saveLocationStrategy,
  saveRelation,
} from '../server/db/strategy-repo';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Стратег',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
});

afterEach(() => {
  db.close();
});

function neutralNeighbours(sourceId: string): string[] {
  const source = gameData.world.locations.find((loc) => loc.id === sourceId);
  const states = new Map(listLocationStrategies(db).map((state) => [state.locationId, state]));
  return (source?.connections ?? [])
    .map((connection) => states.get(connection.to))
    .filter((state) => state && state.controllerId === null)
    .map((state) => state!.locationId);
}

function prepareExpansion(): { factionId: string; sourceId: string; targets: string[] } {
  ensureStrategySeeded(db, gameData);
  const states = listLocationStrategies(db);
  const source = states.find((state) => {
    if (!state.controllerId) return false;
    return neutralNeighbours(state.locationId).length > 0;
  });
  const factionId = source?.controllerId;
  if (!source || !factionId) throw new Error('no faction border found');
  for (const faction of listFactionStrategies(db)) {
    saveFactionStrategy(db, {
      ...faction,
      military: faction.factionId === factionId ? 100 : 0,
      supplies: 1000,
      scrap: 1000,
      polymer: 1000,
    });
  }
  return { factionId, sourceId: source.locationId, targets: neutralNeighbours(source.locationId) };
}

describe('v0.46 strategic world', () => {
  it('seeds faction resources, location control and diplomacy', () => {
    ensureStrategySeeded(db, gameData);
    const factions = listFactionStrategies(db);
    expect(factions).toHaveLength(4);
    const locations = listLocationStrategies(db);
    expect(locations).toHaveLength(gameData.world.locations.length);
    expect(listRelations(db)).toHaveLength(6);
    const soviet = getFactionStrategy(db, 'soviet')!;
    expect(soviet.supplies).toBeGreaterThan(0);
    expect(soviet.military).toBeGreaterThan(0);
    const relations = listRelations(db);
    expect(
      relations.find(
        (relation) =>
          (relation.factionA === 'soviet' && relation.factionB === 'usa') ||
          (relation.factionA === 'usa' && relation.factionB === 'soviet'),
      )?.state,
    ).toBe('war');
    expect(
      relations.find(
        (relation) =>
          (relation.factionA === 'soviet' && relation.factionB === 'china') ||
          (relation.factionA === 'china' && relation.factionB === 'soviet'),
      )?.state,
    ).toBe('alliance');
  });

  it('expands into neutral ground outside the bubble', () => {
    const { factionId, targets } = prepareExpansion();
    expect(targets.length).toBeGreaterThan(0);
    ensureStrategyTick(db, gameData, 1_000, () => 0.9, new Set());
    const after = new Map(listLocationStrategies(db).map((state) => [state.locationId, state]));
    expect(targets.some((id) => after.get(id)?.controllerId === factionId)).toBe(true);
  });

  it('does not capture a location inside the player bubble', () => {
    const { factionId, sourceId, targets } = prepareExpansion();
    expect(targets.length).toBeGreaterThan(0);
    const bubble = bubbleForLocation(gameData, sourceId);
    for (const target of targets) bubble.add(target);
    ensureStrategyTick(db, gameData, 1_000, () => 0.9, bubble);
    const after = new Map(listLocationStrategies(db).map((state) => [state.locationId, state]));
    expect(targets.every((id) => after.get(id)?.controllerId !== factionId)).toBe(true);
  });

  it('creates strategy rows for locations added after the first seed', () => {
    ensureStrategySeeded(db, gameData);
    db.prepare("DELETE FROM location_strategy WHERE location_id = 'ash_road'").run();
    ensureStrategySeeded(db, gameData);
    expect(
      listLocationStrategies(db).find((state) => state.locationId === 'ash_road'),
    ).toBeTruthy();
  });

  it('backfills neutral militia once in saves seeded before local capture', () => {
    ensureStrategySeeded(db, gameData);
    db.prepare("DELETE FROM meta WHERE key = 'neutral_garrison_v049_migrated'").run();
    const zarya = listLocationStrategies(db).find((state) => state.locationId === 'zarya')!;
    saveLocationStrategy(db, { ...zarya, garrison: 0 });
    ensureStrategySeeded(db, gameData);
    const after = listLocationStrategies(db).find((state) => state.locationId === 'zarya')!;
    expect(after.garrison).toBeGreaterThan(0);
    // A later liberation is not undone by the migration backfill.
    saveLocationStrategy(db, { ...after, garrison: 0 });
    ensureStrategySeeded(db, gameData);
    expect(
      listLocationStrategies(db).find((state) => state.locationId === 'zarya')!.garrison,
    ).toBe(0);
  });

  // Eight full strategy ticks over 60 locations; ~5 s under parallel load on a
  // slow machine, so the default 5 s timeout is not enough.
  it('can start a new war after a truce', () => {
    ensureStrategySeeded(db, gameData);
    for (const relation of listRelations(db)) {
      saveRelation(db, { ...relation, state: 'peace', relation: 0 });
    }
    for (let i = 0; i < 8; i += 1) {
      ensureStrategyTick(
        db,
        gameData,
        1_000 + i * 96 * STRATEGY_TICK_MS,
        () => 0.1,
      );
    }
    const wars = db
      .prepare("SELECT COUNT(*) AS c FROM world_feed WHERE kind = 'faction_war'")
      .get() as { c: number };
    expect(wars.c).toBeGreaterThan(0);
  }, 30_000);

  it('applies bounded catch-up ticks', () => {    ensureStrategySeeded(db, gameData);
    ensureStrategyTick(db, gameData, 1_000, () => 0.9);
    ensureStrategyTick(db, gameData, 1_000 + STRATEGY_TICK_MS * 3 + 1, () => 0.9);
    const row = db
      .prepare("SELECT value FROM meta WHERE key = 'strategy_tick_at'")
      .get() as { value: string };
    expect(Number(row.value)).toBe(1_000 + STRATEGY_TICK_MS * 3 + 1);
  });
});
