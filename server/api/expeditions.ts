// v0.63: procedural expedition board. Offers are generated per location and
// 6-hour window; starting one persists a run and immediately opens the first
// battle. Later rooms are started by `next` after each victory.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getActiveBattleForParticipant } from '../db/battle-repo';
import {
  createExpeditionRun,
  failExpeditionRun,
  getActiveExpeditionRun,
  getExpeditionRun,
  type ExpeditionRun,
} from '../db/expedition-repo';
import { getActiveRun } from '../game/entities/dungeon';
import { getActiveMissionRun } from '../game/entities/mission';
import { startBattle } from '../game/battle/service';
import type { Lang } from '../i18n';
import {
  EXPEDITION_MIN_DANGER,
  expeditionModifierViews,
  findExpeditionOffer,
  pickExpeditionMobs,
  rollExpeditionOffers,
  serializeExpeditionOffer,
} from '../game/world/expeditions';
import type { GameData } from '../schemas/loader';
import type { Character } from '../game/entities/character';
import type { Location } from '../schemas/world';

function resolveLang(body: unknown, query: unknown): Lang {
  const fromBody = (body as { lang?: unknown } | undefined)?.lang;
  const fromQuery = (query as { lang?: unknown } | undefined)?.lang;
  return (fromBody ?? fromQuery) === 'en' ? 'en' : 'ru';
}

function currentLocation(
  gameData: GameData,
  character: Character,
): Location | null {
  return (
    gameData.world.locations.find(
      (entry) => entry.id === character.location_id,
    ) ?? null
  );
}

export async function expeditionRoutes(app: FastifyInstance): Promise<void> {
  const config = app.gameData.expeditions;

  function runView(run: ExpeditionRun, gameData: GameData) {
    const location = gameData.world.locations.find(
      (entry) => entry.id === run.locationId,
    );
    return {
      id: run.id,
      locationId: run.locationId,
      locationNameKey: location?.nameKey ?? run.locationId,
      status: run.status,
      rooms: run.roomsTotal,
      cleared: run.cleared,
      rewardMoney: run.rewardMoney,
      modifiers: config
        ? expeditionModifierViews(run.modifierIds, config)
        : [],
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
    };
  }

  app.get('/api/expeditions', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const location = currentLocation(app.gameData, character);
    const eligible =
      Boolean(config) &&
      Boolean(location) &&
      location!.type !== 'city' &&
      location!.dangerLevel >= EXPEDITION_MIN_DANGER;
    const offers =
      eligible && config
        ? rollExpeditionOffers({
            character,
            location: location!,
            config,
          }).map((offer) => serializeExpeditionOffer(offer, location!, config))
        : [];
    const run = getActiveExpeditionRun(app.db, character.id);
    return {
      offers,
      run: run ? runView(run, app.gameData) : null,
      eligible,
      reason: eligible ? null : 'location',
      locationId: character.location_id,
      minDanger: EXPEDITION_MIN_DANGER,
    };
  });

  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/expeditions/start',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      if (!config) return reply.status(400).send({ error: 'not_configured' });
      const location = currentLocation(app.gameData, character);
      if (!location) return reply.status(400).send({ error: 'unknown_location' });
      if (location.type === 'city') {
        return reply.status(400).send({ error: 'not_here' });
      }
      if (location.dangerLevel < EXPEDITION_MIN_DANGER) {
        return reply.status(400).send({ error: 'too_safe' });
      }
      if (getActiveExpeditionRun(app.db, character.id)) {
        return reply.status(409).send({ error: 'run_active' });
      }
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }
      if (getActiveRun(app.db)) {
        return reply.status(400).send({ error: 'active_dungeon_run' });
      }
      if (getActiveMissionRun(app.db)) {
        return reply.status(400).send({ error: 'active_mission_run' });
      }
      const body = (req.body ?? {}) as { offerId?: unknown };
      const offerId = typeof body.offerId === 'string' ? body.offerId : '';
      const offers = rollExpeditionOffers({
        character,
        location,
        config,
      });
      const offer = findExpeditionOffer(offers, offerId);
      if (!offer) return reply.status(400).send({ error: 'unknown_offer' });

      const modifiers = config.modifiers.filter((modifier) =>
        offer.modifierIds.includes(modifier.id),
      );
      const setup = pickExpeditionMobs({
        gameData: app.gameData,
        location,
        character,
        modifiers,
        room: 0,
        rng: Math.random,
      });
      const run = createExpeditionRun(app.db, {
        characterId: character.id,
        locationId: location.id,
        modifierIds: offer.modifierIds,
        roomsTotal: offer.rooms,
        rewardMoney: offer.rewardMoney,
      });
      const started = startBattle({
        db: app.db,
        gameData: app.gameData,
        character,
        mobIds: setup.mobIds,
        isElite: setup.isElite,
        isGolden: setup.isGolden,
        lang: resolveLang(req.body, req.query),
        maxMobs: 6,
        skipLevelCheck: true,
        expedition: {
          runId: run.id,
          room: 0,
          rooms: offer.rooms,
          modifiers: offer.modifierIds,
          rewardMoney: offer.rewardMoney,
        },
      });
      if (!started.ok) {
        failExpeditionRun(app.db, run.id);
        return reply.status(400).send({ error: started.error });
      }
      return reply.status(201).send({
        run: runView(run, app.gameData),
        battle: started.state,
      });
    },
  );

  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/expeditions/next',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      if (!config) return reply.status(400).send({ error: 'not_configured' });
      const run = getActiveExpeditionRun(app.db, character.id);
      if (!run) return reply.status(400).send({ error: 'no_run' });
      if (run.locationId !== character.location_id) {
        return reply.status(400).send({ error: 'not_here' });
      }
      if (run.cleared >= run.roomsTotal) {
        return reply.status(400).send({ error: 'run_completed' });
      }
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }
      const location = currentLocation(app.gameData, character);
      if (!location) return reply.status(400).send({ error: 'unknown_location' });
      const modifiers = config.modifiers.filter((modifier) =>
        run.modifierIds.includes(modifier.id),
      );
      const setup = pickExpeditionMobs({
        gameData: app.gameData,
        location,
        character,
        modifiers,
        room: run.cleared,
        rng: Math.random,
      });
      const started = startBattle({
        db: app.db,
        gameData: app.gameData,
        character,
        mobIds: setup.mobIds,
        isElite: setup.isElite,
        isGolden: setup.isGolden,
        lang: resolveLang(req.body, req.query),
        maxMobs: 6,
        skipLevelCheck: true,
        expedition: {
          runId: run.id,
          room: run.cleared,
          rooms: run.roomsTotal,
          modifiers: run.modifierIds,
          rewardMoney: run.rewardMoney,
        },
      });
      if (!started.ok) {
        return reply.status(400).send({ error: started.error });
      }
      return reply.status(201).send({
        run: runView(run, app.gameData),
        battle: started.state,
      });
    },
  );

  app.post('/api/expeditions/exit', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const run = getActiveExpeditionRun(app.db, character.id);
    if (!run) return { ok: true };
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(409).send({ error: 'battle_already_active' });
    }
    failExpeditionRun(app.db, run.id);
    const updated = getExpeditionRun(app.db, run.id) ?? run;
    return { ok: true, run: runView(updated, app.gameData) };
  });
}
