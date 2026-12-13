// v0.61: interlude REST surface. Reads are lazy: the current-card endpoint may
// materialise the next offer, the same endpoint the player socket uses.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import {
  applyInterludeChoice,
  declineInterlude,
  maybeOfferInterlude,
  serializeInterlude,
} from '../game/world/interludes';
import { getInterlude } from '../db/interlude-repo';
import { startBattle } from '../game/battle/service';
import type { Lang } from '../i18n';

export async function interludeRoutes(app: FastifyInstance): Promise<void> {
  function resolveLang(body: unknown, query: unknown): Lang {
    const fromBody = (body as { lang?: unknown } | undefined)?.lang;
    const fromQuery = (query as { lang?: unknown } | undefined)?.lang;
    return (fromBody ?? fromQuery) === 'en' ? 'en' : 'ru';
  }

  app.get('/api/interludes/current', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const now = Date.now();
    const event = maybeOfferInterlude({
      db: app.db,
      gameData: app.gameData,
      character,
      now,
    });
    if (!event) return { offer: null, now: new Date(now).toISOString() };
    const fresh = getCharacter(app.db) ?? character;
    const offer = serializeInterlude({
      db: app.db,
      gameData: app.gameData,
      character: fresh,
      event,
      now,
    });
    return { offer, now: new Date(now).toISOString() };
  });

  app.post<{
    Params: { id: string };
    Body: unknown;
    Querystring: { lang?: string };
  }>('/api/interludes/:id/choose', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      return reply.status(404).send({ error: 'not_found' });
    }
    const event = getInterlude(app.db, id);
    if (!event || event.characterId !== character.id) {
      return reply.status(404).send({ error: 'not_found' });
    }
    const body = (req.body ?? {}) as { choiceId?: unknown };
    const choiceId =
      typeof body.choiceId === 'string' ? body.choiceId : '';
    if (!choiceId) return reply.status(400).send({ error: 'unknown_choice' });

    const outcome = applyInterludeChoice({
      db: app.db,
      gameData: app.gameData,
      character,
      event,
      choiceId,
    });
    if (!outcome.ok) {
      return reply
        .status(outcome.error === 'battle_already_active' ? 409 : 400)
        .send({ error: outcome.error });
    }

    const { resolution } = outcome;
    let battleId: string | null = null;
    let battleError: string | null = null;
    if (resolution.battle) {
      const fresh = getCharacter(app.db) ?? character;
      const started = startBattle({
        db: app.db,
        gameData: app.gameData,
        character: fresh,
        mobIds: resolution.battle.mobIds,
        lang: resolveLang(req.body, req.query),
        maxMobs: 8,
        skipLevelCheck: true,
      });
      if (started.ok) battleId = started.state.id;
      else battleError = started.error;
    }

    return reply.send({
      ok: true,
      resultKey: resolution.resultKey,
      report: resolution.report,
      battleId,
      battleError,
      character: getCharacter(app.db),
      offer: null,
    });
  });

  app.post<{ Params: { id: string } }>(
    '/api/interludes/:id/decline',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id < 1) {
        return reply.status(404).send({ error: 'not_found' });
      }
      const event = getInterlude(app.db, id);
      if (!event || event.characterId !== character.id) {
        return reply.status(404).send({ error: 'not_found' });
      }
      if (event.status !== 'offered') {
        return reply.status(400).send({ error: 'not_offered' });
      }
      declineInterlude({ db: app.db, event });
      return { ok: true };
    },
  );

  // Kept for the socket's reconnect flush; the endpoint is read-only.
  app.get<{ Params: { id: string } }>(
    '/api/interludes/:id',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const id = Number(req.params.id);
      const event = Number.isInteger(id) ? getInterlude(app.db, id) : null;
      if (!event || event.characterId !== character.id) {
        return reply.status(404).send({ error: 'not_found' });
      }
      const offer = serializeInterlude({
        db: app.db,
        gameData: app.gameData,
        character,
        event,
      });
      return { offer };
    },
  );
}
