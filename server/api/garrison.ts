// v0.48: local garrison assault. The strategic layer owns the aggregate
// garrison; this route materializes it into a real battle squad and writes the
// capture back on victory.
//
// v1.72: an assault inside a city is a siege. Cities are safe zones, so the
// normal attack routes refuse a fight there; this route is the explicit
// exception. A siege runs in rooms like a mission: the garrison wave, then the
// city population and the patrol, with a level-22 captain in the final room.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { buildBattleState, FIELD_MAP_SIZE } from '../game/battle/start';
import { createBattle, getActiveBattleForParticipant } from '../db/battle-repo';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getActiveMissionRun } from '../game/entities/mission';
import { getActiveRun } from '../game/entities/dungeon';
import { getLocationStrategy } from '../db/strategy-repo';
import { buildGarrisonMobs } from '../game/world/garrison';
import { buildSiegeRoomMobs, siegeRoomCount } from '../game/world/siege';
import { getTerritorialFaction } from '../game/entities/faction';
import {
  getActiveSiegeRun,
  insertSiegeRun,
} from '../db/siege-repo';
import type { Lang } from '../i18n';
import type { Mob } from '../schemas/mobs';

export async function garrisonRoutes(app: FastifyInstance): Promise<void> {
  app.post<{
    Params: { id: string };
    Body: unknown;
    Querystring: { lang?: string };
  }>('/api/location/:id/garrison/attack', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const location = app.gameData.world.locations.find(
      (entry) => entry.id === req.params.id,
    );
    if (!location) return reply.status(404).send({ error: 'unknown_location' });
    if (character.location_id !== location.id) {
      return reply.status(400).send({ error: 'not_in_location' });
    }
    // v1.72: no safe-zone rejection here. The siege is the one sanctioned
    // fight inside a city; every other attack route still enforces the zone.
    if (getActiveRun(app.db)) {
      return reply.status(400).send({ error: 'active_dungeon_run' });
    }
    if (getActiveMissionRun(app.db)) {
      return reply.status(400).send({ error: 'active_mission_run' });
    }
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(409).send({ error: 'battle_already_active' });
    }
    const strategy = getLocationStrategy(app.db, location.id);
    if (!strategy || strategy.garrison <= 0) {
      return reply.status(400).send({ error: 'no_garrison' });
    }
    const controllerId = strategy.controllerId;
    const ownFaction = getTerritorialFaction(character.faction_id ?? '');
    if (!character.faction_id) {
      // A neutral character can liberate a controlled place, but cannot claim
      // neutral ground: there is no faction to hand it to.
      if (!controllerId) return reply.status(400).send({ error: 'no_faction' });
    } else {
      if (!ownFaction) return reply.status(400).send({ error: 'not_territorial' });
      if (controllerId) {
        if (ownFaction.id === controllerId) {
          return reply.status(400).send({ error: 'own_faction' });
        }
        if (ownFaction.allyId === controllerId) {
          return reply.status(400).send({ error: 'allied_faction' });
        }
      }
    }

    const body = (req.body ?? {}) as { lang?: unknown };
    const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
    const isCity = location.type === 'city';
    let mobs: Mob[];
    if (isCity) {
      // v1.72: a city siege starts a run so the rooms can be chained.
      if (getActiveSiegeRun(app.db)) {
        return reply.status(400).send({ error: 'siege_active_run' });
      }
      const rooms = siegeRoomCount(strategy.garrison);
      mobs = buildSiegeRoomMobs(
        app.db,
        app.gameData,
        location,
        controllerId,
        strategy.garrison,
        0,
        rooms,
      );
    } else {
      mobs = buildGarrisonMobs(app.gameData, location, controllerId, strategy.garrison);
    }
    if (mobs.length === 0) {
      return reply.status(400).send({ error: 'no_garrison' });
    }
    const battle = buildBattleState(
      app.db,
      app.gameData.world,
      character,
      mobs,
      lang,
      app.gameData.items.items,
      [],
      app.gameData.battleConfig,
      getCharacterPerkBonuses(app.db, app.gameData.perks.perks).initiativeBonusFlat,
      [],
      undefined,
      undefined,
      undefined,
      app.gameData.armorSets,
      undefined,
      undefined,
      FIELD_MAP_SIZE,
    );
    battle.context.garrisonLocationId = location.id;
    battle.context.garrisonControllerId = controllerId ?? 'neutral';
    battle.context.garrisonStrength = strategy.garrison;
    // A controlled garrison is a faction target: reputation and front tokens
    // settle on victory exactly like a patrol kill. Neutral militia pays none.
    if (controllerId) battle.context.factionVictimId = controllerId;
    let siegeRunId: number | undefined;
    let siegeRooms: number | undefined;
    if (isCity) {
      const rooms = siegeRoomCount(strategy.garrison);
      const run = insertSiegeRun(app.db, {
        characterId: character.id,
        locationId: location.id,
        controllerId: controllerId ?? null,
        rooms,
      });
      siegeRunId = run.id;
      siegeRooms = rooms;
      battle.context.siegeRunId = run.id;
      battle.context.siegeRoom = 0;
      battle.context.siegeRooms = rooms;
    }
    createBattle(app.db, battle);
    return reply.status(201).send({
      battleId: battle.id,
      locationId: location.id,
      controllerId,
      garrison: strategy.garrison,
      siege: siegeRunId !== undefined ? { runId: siegeRunId, room: 0, rooms: siegeRooms } : null,
      squad: mobs.map((mob) => mob.id),
    });
  });

  // v1.72: starts the next siege room after a won wave.
  app.post<{
    Params: { id: string };
    Body: unknown;
    Querystring: { lang?: string };
  }>('/api/location/:id/garrison/next', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const run = getActiveSiegeRun(app.db);
    if (!run) return reply.status(400).send({ error: 'no_active_run' });
    const location = app.gameData.world.locations.find(
      (entry) => entry.id === run.locationId,
    );
    if (!location) return reply.status(404).send({ error: 'unknown_location' });
    if (character.location_id !== location.id) {
      return reply.status(400).send({ error: 'not_in_location' });
    }
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(409).send({ error: 'battle_already_active' });
    }
    const strategy = getLocationStrategy(app.db, location.id);
    if (!strategy || strategy.garrison <= 0) {
      return reply.status(400).send({ error: 'no_garrison' });
    }
    const room = run.currentRoom;
    if (room < 0 || room >= run.rooms) {
      return reply.status(400).send({ error: 'not_found' });
    }
    const controllerId = run.controllerId;
    const mobs = buildSiegeRoomMobs(
      app.db,
      app.gameData,
      location,
      controllerId,
      strategy.garrison,
      room,
      run.rooms,
    );
    if (mobs.length === 0) {
      return reply.status(400).send({ error: 'no_garrison' });
    }
    const body = (req.body ?? {}) as { lang?: unknown };
    const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
    const battle = buildBattleState(
      app.db,
      app.gameData.world,
      character,
      mobs,
      lang,
      app.gameData.items.items,
      [],
      app.gameData.battleConfig,
      getCharacterPerkBonuses(app.db, app.gameData.perks.perks).initiativeBonusFlat,
      [],
      undefined,
      undefined,
      undefined,
      app.gameData.armorSets,
      undefined,
      undefined,
      FIELD_MAP_SIZE,
    );
    battle.context.garrisonLocationId = location.id;
    battle.context.garrisonControllerId = controllerId ?? 'neutral';
    battle.context.garrisonStrength = strategy.garrison;
    battle.context.siegeRunId = run.id;
    battle.context.siegeRoom = room;
    battle.context.siegeRooms = run.rooms;
    if (controllerId) battle.context.factionVictimId = controllerId;
    createBattle(app.db, battle);
    return reply.status(201).send({
      battleId: battle.id,
      locationId: location.id,
      controllerId,
      garrison: strategy.garrison,
      siege: { runId: run.id, room, rooms: run.rooms },
      squad: mobs.map((mob) => mob.id),
    });
  });
}
