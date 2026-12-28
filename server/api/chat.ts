// v1.90: player chat (EVE-like local and faction channels). Sending goes
// over REST where the normal auth hook and rate limits run; delivery is the
// /ws/player push channel. AI-bot lines never hit this route.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import {
  addChatMessage,
  listChatMessages,
  type ChatChannel,
  type ChatRow,
} from '../db/chat-repo';
import { fanoutChat } from '../game/world/chat-fanout';

export const CHAT_MAX_LENGTH = 200;
const CHANNELS: ChatChannel[] = ['local', 'faction'];

function serialize(row: ChatRow): Record<string, unknown> {
  return {
    id: row.id,
    channel: row.channel,
    locationId: row.locationId,
    factionId: row.factionId,
    fromCharacterId: row.fromCharacterId,
    fromName: row.fromName,
    body: row.body,
    createdAt: row.createdAt,
  };
}

export async function chatRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/chat', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const query = (req.query ?? {}) as { channel?: string; limit?: string };
    const channel = query.channel as ChatChannel | undefined;
    if (!channel || !CHANNELS.includes(channel)) {
      return reply.status(400).send({ error: 'invalid_channel' });
    }
    const messages = listChatMessages(
      app.db,
      channel,
      {
        locationId: character.location_id,
        factionId: character.faction_id,
      },
      query.limit ? Number(query.limit) : 50,
    );
    return { messages: messages.map(serialize) };
  });

  app.post('/api/chat', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { channel?: string; body?: string };
    const channel = body.channel as ChatChannel | undefined;
    if (!channel || !CHANNELS.includes(channel)) {
      return reply.status(400).send({ error: 'invalid_channel' });
    }
    const text = typeof body.body === 'string' ? body.body.trim() : '';
    if (text.length === 0) return reply.status(400).send({ error: 'empty_message' });
    if (text.length > CHAT_MAX_LENGTH) {
      return reply.status(400).send({ error: 'message_too_long' });
    }
    if (channel === 'faction' && !character.faction_id) {
      return reply.status(400).send({ error: 'not_member' });
    }
    const row = addChatMessage(app.db, {
      channel,
      locationId: channel === 'local' ? character.location_id : null,
      factionId: channel === 'faction' ? character.faction_id : null,
      fromCharacterId: character.id,
      fromName: character.name,
      body: text,
    });
    const listeners = fanoutChat(app.db, {
      id: row.id,
      channel,
      locationId: row.locationId,
      factionId: row.factionId,
      fromCharacterId: row.fromCharacterId,
      fromName: row.fromName,
      body: row.body,
      createdAt: row.createdAt,
    });
    return { message: serialize(row), listeners };
  });
}
