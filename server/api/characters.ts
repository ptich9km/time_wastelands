// v0.4: character list — up to six characters per account, selection and
// deletion. The legacy single-character routes stay in character.ts.

import type { FastifyInstance } from 'fastify';
import {
  MAX_CHARACTERS_PER_ACCOUNT,
  createCharacter,
  getCharacter,
} from '../game/entities/character';
import { deleteCharacter, listCharacters } from '../db/character-repo';
import { getCharacterPortrait } from '../db/portrait-repo';
import { setSessionCharacter } from '../auth/accounts';
import { recordCharacterVisit } from '../db/player-stats-repo';

export async function charactersRoutes(app: FastifyInstance): Promise<void> {
  function accountId(req: { account: unknown }): number | null {
    const account = req.account as { id: number } | null;
    return account?.id ?? null;
  }

  app.get('/api/characters', async (req) => {
    const id = accountId(req);
    return {
      characters: listCharacters(app.db, id),
      activeCharacterId: req.characterId,
      limit: MAX_CHARACTERS_PER_ACCOUNT,
    };
  });

  app.get<{ Params: { id: string } }>('/api/characters/:id/portrait', async (req, reply) => {
    const id = accountId(req);
    const characterId = Number(req.params.id);
    const owned = listCharacters(app.db, id).find((c) => c.id === characterId);
    if (!owned) return reply.status(404).send({ error: 'not_found' });
    const image = getCharacterPortrait(app.db, characterId);
    if (!image) return reply.status(404).send({ error: 'not_found' });
    return reply
      .header('Content-Type', 'image/png')
      .header('Cache-Control', 'private, no-store')
      .send(image);
  });

  app.post<{ Body: unknown }>('/api/characters', async (req, reply) => {
    const body = (req.body ?? {}) as {
      name?: unknown;
      gender?: unknown;
      stats?: unknown;
      portrait?: unknown;
      customPortrait?: unknown;
    };
    const id = accountId(req);
    const existing = listCharacters(app.db, id);
    if (existing.length >= MAX_CHARACTERS_PER_ACCOUNT) {
      return reply.status(409).send({ error: 'character_limit' });
    }
    const name = typeof body.name === 'string' ? body.name.trim() : body.name;
    if (existing.some((c) => c.name.toLowerCase() === String(name ?? '').toLowerCase())) {
      return reply.status(409).send({ error: 'name_taken' });
    }
    try {
      const character = createCharacter(app.db, {
        name,
        startLocationId: app.gameData.world.startLocationId,
        items: app.gameData.items?.items ?? [],
        accountId: id,
        gender: body.gender,
        stats: body.stats,
        portrait: body.portrait,
        customPortrait: body.customPortrait,
        newGame: true,
      });
      recordCharacterVisit(app.db, character.id, character.location_id);
      if (req.sessionToken) setSessionCharacter(app.db, req.sessionToken, character.id);
      return reply.status(201).send({
        character,
        characters: listCharacters(app.db, id),
        activeCharacterId: req.sessionToken ? character.id : null,
      });
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'invalid_name') return reply.status(400).send({ error: 'invalid_name' });
      if (
        msg === 'invalid_gender' ||
        msg === 'invalid_stats' ||
        msg === 'invalid_portrait' ||
        msg === 'invalid_portrait_image'
      ) {
        return reply.status(400).send({ error: msg });
      }
      if (msg === 'character_limit') return reply.status(409).send({ error: 'character_limit' });
      throw err;
    }
  });

  app.post<{ Params: { id: string } }>('/api/characters/:id/select', async (req, reply) => {
    const id = accountId(req);
    const characterId = Number(req.params.id);
    const owned = listCharacters(app.db, id).find((c) => c.id === characterId);
    if (!owned) return reply.status(404).send({ error: 'not_found' });
    if (req.sessionToken) setSessionCharacter(app.db, req.sessionToken, characterId);
    req.characterId = characterId;
    return { character: getCharacter(app.db, characterId), activeCharacterId: characterId };
  });

  app.delete<{ Params: { id: string } }>('/api/characters/:id', async (req, reply) => {
    const id = accountId(req);
    const characterId = Number(req.params.id);
    const owned = listCharacters(app.db, id).find((c) => c.id === characterId);
    if (!owned) return reply.status(404).send({ error: 'not_found' });
    if (req.sessionToken && req.characterId === characterId) {
      setSessionCharacter(app.db, req.sessionToken, null);
    }
    deleteCharacter(app.db, characterId);
    const characters = listCharacters(app.db, id);
    return {
      characters,
      activeCharacterId: req.sessionToken ? null : (characters[0]?.id ?? null),
    };
  });
}
