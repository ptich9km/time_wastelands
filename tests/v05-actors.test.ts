// v0.5: generated stub players in every location.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  actorToMob,
  ensureLocationActors,
  getLocationActors,
  markActorsDeadForBattle,
} from '../server/game/entities/location-actor';
import { getFactionStates } from '../server/game/entities/faction';
import { getActiveBattleForCharacter } from '../server/db/battle-repo';
import { worldRoutes } from '../server/api/world';
import { actorRoutes } from '../server/api/actor';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  ensureLocationActors(db, gameData.world, {
    id: 1,
    name: 'Странник',
    level: 1,
    location_id: gameData.world.startLocationId,
  } as never);
});

afterEach(() => db.close());

describe('v0.5 location actors', () => {
  it('seeds a deterministic cast once and keeps factions mixed', () => {
    const zarya = getLocationActors(db, 'zarya');
    expect(zarya.length).toBeGreaterThanOrEqual(2);
    expect(new Set(zarya.map((actor) => actor.factionId)).size).toBeGreaterThan(1);

    const snapshot = zarya.map((actor) => `${actor.id}:${actor.factionId}:${actor.nameKey}`);
    ensureLocationActors(db, gameData.world, { id: 1, name: 'Странник' } as never);
    expect(getLocationActors(db, 'zarya').map(
      (actor) => `${actor.id}:${actor.factionId}:${actor.nameKey}`,
    )).toEqual(snapshot);
  });

  it('seeds random faction gear and drops the real weapon and armor', () => {
    db.prepare('DELETE FROM location_actors').run();
    ensureLocationActors(db, gameData.world, {
      id: 1,
      name: 'Странник',
      level: 1,
      location_id: gameData.world.startLocationId,
    } as never, gameData.items.items);
    const actor = getLocationActors(db, 'zarya')[0];
    expect(actor.equipment.weaponId).toBeTruthy();
    const mob = actorToMob(actor, gameData.items.items);
    expect(mob.loot.guaranteed.some((entry) => entry.itemId === actor.equipment.weaponId)).toBe(true);
    for (const armorId of Object.values(actor.equipment.armor)) {
      if (armorId) {
        expect(mob.loot.guaranteed.some((entry) => entry.itemId === armorId)).toBe(true);
      }
    }
  });

  it('caps actor gear and passes real armor into the mob', () => {
    for (const actor of getLocationActors(db, 'zarya')) {
      if (actor.equipment.weaponId) {
        const weapon = gameData.items.items.find((item) => item.id === actor.equipment.weaponId)!;
        expect(weapon.price, actor.equipment.weaponId).toBeLessThanOrEqual(200 + actor.level * 200);
      }
      const mob = actorToMob(actor, gameData.items.items);
      // Armour no longer inflates HP: the engine gets the actual pieces.
      expect(mob.hp).toBe(actor.hp);
      expect(mob.equipment?.armor).toEqual({
        head: actor.equipment.armor.head,
        torso: actor.equipment.armor.torso,
        arms: null,
        legs: actor.equipment.armor.legs,
      });
    }
  });

  it('maps an actor to a battle mob with its own name', () => {
    const actor = getLocationActors(db, 'zarya')[0];
    const mob = actorToMob(actor);
    expect(mob.id).toBe(`actor_${actor.id}`);
    expect(mob.nameKey).toBe(actor.nameKey);
    expect(mob.tags).toContain(`faction:${actor.factionId}`);
  });

  it('lists actors on the location API and starts a fight on attack', async () => {
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(worldRoutes);
    await app.register(actorRoutes);

    const loc = await app.inject({ method: 'GET', url: '/api/location/zarya' });
    expect(loc.statusCode).toBe(200);
    const actors = loc.json().actors;
    expect(actors.length).toBeGreaterThanOrEqual(2);
    expect(actors[0].icon).toBeTruthy();
    // The current character is a separate, display-only row.
    expect(loc.json().player).toMatchObject({
      name: 'Странник',
      isPlayer: true,
      factionId: null,
      factionNameKey: 'ui.faction.neutral',
      level: 1,
    });

    const target = actors[0];
    const attack = await app.inject({
      method: 'POST',
      url: `/api/actors/${target.id}/attack`,
      payload: {},
    });
    expect(attack.statusCode).toBe(201);
    const body = attack.json();
    expect(body.battleId).toEqual(expect.any(String));
    const battle = getActiveBattleForCharacter(db)!;
    expect(battle.participants.some((p) => p.refId === `actor_${target.id}`)).toBe(true);
    expect(battle.context.factionVictimId).toBe(target.factionId);
    // Starting a fight must not cost reputation; victory settles it.
    expect(getFactionStates(db).find((f) => f.id === target.factionId)!.reputation)
      .toBe(0);

    await app.close();
  });

  it('marks actor dead after a won battle', () => {
    const actor = getLocationActors(db, 'zarya')[0];
    markActorsDeadForBattle(db, 'victory', [`actor_${actor.id}`]);
    expect(getLocationActors(db, 'zarya').some((row) => row.id === actor.id)).toBe(false);
  });
});
