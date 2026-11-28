// v0.2-C2a: dungeon REST API — enter, read current, next room and exit.
// No UI here (that is C2b); rooms start normal battles through the shared
// service and after a victory the player advances manually.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getActiveBattleForCharacter, getBattle } from '../db/battle-repo';
import {
  enterDungeon,
  exitDungeon,
  getActiveRun,
  getDungeon,
  isRoomCleared,
  nextRoom,
} from '../game/entities/dungeon';
import { startBattle, type StartBattleError } from '../game/battle/service';
import type { Lang } from '../i18n';

function resolveLang(body: unknown, query: unknown): Lang {
  const fromBody = (body as { lang?: unknown } | undefined)?.lang;
  const fromQuery = (query as { lang?: unknown } | undefined)?.lang;
  return (fromBody ?? fromQuery) === 'en' ? 'en' : 'ru';
}

export async function dungeonRoutes(app: FastifyInstance): Promise<void> {
  const dungeons = app.gameData.dungeons.dungeons;

  app.get('/api/dungeon/current', async (_req, reply) => {
    const run = getActiveRun(app.db);
    if (!run) {
      // Explicit JSON null so the client can distinguish "no run" from 404.
      return reply.type('application/json; charset=utf-8').send('null');
    }
    const dungeon = getDungeon(run.dungeonId, dungeons);
    if (!dungeon) {
      return reply.type('application/json; charset=utf-8').send('null');
    }
    const room = dungeon.rooms[run.currentRoom] ?? null;
    return { run, room };
  });

  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/dungeon/enter',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) {
        return reply.status(404).send({ error: 'no_character' });
      }
      const body = (req.body ?? {}) as { dungeonId?: unknown };
      const dungeonId = typeof body.dungeonId === 'string' ? body.dungeonId : '';
      const result = enterDungeon(app.db, character, dungeonId, dungeons);
      if (!result.ok) {
        const status = result.error === 'not_found' ? 404 : 400;
        return reply.status(status).send({ error: result.error });
      }
      return { run: result.run, room: result.room };
    },
  );

  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/dungeon/next',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) {
        return reply.status(404).send({ error: 'no_character' });
      }
      const run = getActiveRun(app.db);
      if (!run) {
        return reply.status(400).send({ error: 'no_active_run' });
      }
      if (getActiveBattleForCharacter(app.db)) {
        return reply.status(400).send({ error: 'active_battle' });
      }
      const dungeon = getDungeon(run.dungeonId, dungeons);
      if (!dungeon) {
        return reply.status(400).send({ error: 'not_found' });
      }
      const lang = resolveLang(req.body, req.query);
      const startError = (error: StartBattleError, currentRoom: number) => {
        // Roll the room advance back so the player can retry the same room.
        app.db
          .prepare('UPDATE dungeon_runs SET current_room = ? WHERE id = ?')
          .run(currentRoom, run.id);
        return reply.status(400).send({ error });
      };

      // First press in a room: start its battle without advancing. The run
      // advances only after a victory in the current room.
      if (!isRoomCleared(app.db, run)) {
        const room = dungeon.rooms[run.currentRoom];
        if (!room) {
          return reply.status(400).send({ error: 'not_found' });
        }
        const started = startBattle({
          db: app.db,
          gameData: app.gameData,
          character,
          mobIds: room.mobIds,
          lang,
          maxMobs: 5,
          dungeonRun: { id: run.id, room: run.currentRoom },
        });
        if (!started.ok) {
          return reply.status(400).send({ error: started.error });
        }
        return { run, room, battle: started.state };
      }

      const result = nextRoom(app.db, run, dungeons);
      if (!result.ok) {
        return reply.status(400).send({ error: result.error });
      }
      if ('completed' in result) {
        return { run: result.run, completed: true, rewards: result.rewards };
      }

      const started = startBattle({
        db: app.db,
        gameData: app.gameData,
        character,
        mobIds: result.room.mobIds,
        lang,
        maxMobs: 5,
        dungeonRun: { id: run.id, room: result.run.currentRoom },
      });
      if (!started.ok) {
        return startError(started.error, run.currentRoom);
      }
      return { run: result.run, room: result.room, battle: started.state };
    },
  );

  app.post('/api/dungeon/exit', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const run = getActiveRun(app.db);
    if (!run) {
      return reply.status(400).send({ error: 'no_active_run' });
    }
    exitDungeon(app.db, run, 'failed');
    // HP is intentionally untouched and no loot is granted on exit.
    return { character: getCharacter(app.db) };
  });

  // Small read helper for the C2b UI: the active run's current battle, if any.
  app.get('/api/dungeon/battle', async (_req, reply) => {
    const run = getActiveRun(app.db);
    if (!run) {
      return reply.status(404).send({ error: 'no_active_run' });
    }
    const state = getActiveBattleForCharacter(app.db);
    if (!state) {
      return reply.status(404).send({ error: 'no_active_battle' });
    }
    return { state };
  });
}
