// v0.47: Bubble materialization. Strategic control must become visible in the
// local cast, and the dynamic controller must override the static world owner.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import {
  ensureLocationActors,
  getLocationActors,
  materializeLocationControl,
} from '../server/game/entities/location-actor';
import { ensureStrategySeeded } from '../server/game/world/strategy';
import { effectiveControllerId } from '../server/game/world/control';
import {
  getLocationStrategy,
  saveLocationStrategy,
} from '../server/db/strategy-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Материализатор',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  ensureStrategySeeded(db, gameData);
  ensureLocationActors(
    db,
    gameData.world,
    getCharacter(db)!,
    gameData.items.items,
    () => 0.5,
  );
});

afterEach(() => {
  db.close();
});

describe('v0.47 bubble materialization', () => {
  it('puts a living representative of the strategic controller locally', () => {
    const location = gameData.world.locations.find((loc) => loc.id === 'soviet_base')!;
    const character = getCharacter(db)!;
    // Remove the random cast alignment so the assertion is about materialization.
    db.prepare(
      `UPDATE location_actors SET faction_id = 'neutral', archetype = 'neutral'
       WHERE character_id = ? AND location_id = ?`,
    ).run(character.id, location.id);
    expect(getLocationActors(db, location.id).every((actor) => actor.factionId !== 'soviet')).toBe(true);
    materializeLocationControl(db, gameData.world, location.id, gameData.items.items);
    expect(
      getLocationActors(db, location.id).some((actor) => actor.factionId === 'soviet'),
    ).toBe(true);
  });

  it('prefers the strategic controller over the static world owner', () => {
    const location = gameData.world.locations.find((loc) => loc.id === 'rusty_key')!;
    const state = getLocationStrategy(db, location.id)!;
    saveLocationStrategy(db, { ...state, controllerId: 'usa', garrison: 17 });
    expect(effectiveControllerId(db, location)).toBe('usa');
    const updated = getLocationStrategy(db, location.id)!;
    expect(updated.garrison).toBe(17);
  });
});
