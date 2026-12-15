// v0.89: city prosperity — settle in a favourite city, see your contribution
// graph, defend the streets and receive the mayor's daily report.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import {
  getCityProsperityView,
  setHomeCity,
  takeCityDailyReport,
} from '../game/world/city-prosperity';
import { getActiveBattleForParticipant, createBattle } from '../db/battle-repo';
import { getActiveRun } from '../game/entities/dungeon';
import { getActiveMissionRun } from '../game/entities/mission';
import { buildBattleState, FIELD_MAP_SIZE } from '../game/battle/start';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import type { Lang } from '../i18n';
import type { Mob } from '../schemas/mobs';

function crimeMobIds(upperLevel: number): string[] {
  if (upperLevel <= 6) return ['bandit_scout', 'bandit_scout'];
  if (upperLevel <= 12) return ['bandit_brute', 'bandit_scout'];
  if (upperLevel <= 18) return ['bandit_leader', 'bandit_brute'];
  return ['bandit_apex', 'bandit_overlord'];
}

export async function cityRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: unknown }>('/api/city/home', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { locationId?: unknown };
    const locationId = typeof body.locationId === 'string' ? body.locationId : '';
    const location = app.gameData.world.locations.find((entry) => entry.id === locationId);
    if (!location) return reply.status(404).send({ error: 'not_found' });
    if (location.type !== 'city') {
      return reply.status(400).send({ error: 'not_city' });
    }
    if (character.location_id !== locationId) {
      return reply.status(400).send({ error: 'not_in_location' });
    }
    const result = setHomeCity(app.db, app.gameData, locationId, character.id);
    if (!result.ok) return reply.status(400).send({ error: result.error });
    return {
      homeCity: locationId,
      city: getCityProsperityView(app.db, app.gameData, location),
    };
  });

  app.post<{
    Params: { id: string };
    Body: unknown;
    Querystring: { lang?: string };
  }>('/api/city/:id/patrol', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const location = app.gameData.world.locations.find(
      (entry) => entry.id === req.params.id,
    );
    if (!location) return reply.status(404).send({ error: 'not_found' });
    if (location.type !== 'city') return reply.status(400).send({ error: 'not_city' });
    if (character.location_id !== location.id) {
      return reply.status(400).send({ error: 'not_in_location' });
    }
    if (getActiveRun(app.db)) return reply.status(400).send({ error: 'active_dungeon_run' });
    if (getActiveMissionRun(app.db)) {
      return reply.status(400).send({ error: 'active_mission_run' });
    }
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(409).send({ error: 'battle_already_active' });
    }
    const view = getCityProsperityView(app.db, app.gameData, location);
    if (!view) return reply.status(400).send({ error: 'not_city' });
    if (view.crime <= 0) return reply.status(400).send({ error: 'no_crime' });

    const ids = crimeMobIds(location.levelRange[1] ?? 1);
    const mobs = ids
      .map((id) => app.gameData.mobs.mobs.find((mob) => mob.id === id))
      .filter((mob): mob is Mob => Boolean(mob));
    if (mobs.length === 0) return reply.status(404).send({ error: 'not_found' });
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
    battle.context.crimeCityId = location.id;
    createBattle(app.db, battle);
    return reply.status(201).send({
      battleId: battle.id,
      city: view,
    });
  });

  app.get('/api/city/report', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    return { report: takeCityDailyReport(app.db, app.gameData) };
  });

  // Kept for callers/tests that want the city view without a full location fetch.
  app.get<{ Params: { id: string } }>('/api/city/:id', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const location = app.gameData.world.locations.find(
      (entry) => entry.id === req.params.id,
    );
    if (!location) return reply.status(404).send({ error: 'not_found' });
    const city = getCityProsperityView(app.db, app.gameData, location);
    if (!city) return reply.status(400).send({ error: 'not_city' });
    return { city };
  });

}
