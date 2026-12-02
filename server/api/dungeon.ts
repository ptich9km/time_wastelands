// v0.2-C2a: dungeon REST API — enter, read current, next room and exit.
// No UI here (that is C2b); rooms start normal battles through the shared
// service and after a victory the player advances manually.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getActiveBattleForParticipant, getBattle } from '../db/battle-repo';
import {
  enterDungeon,
  exitDungeon,
  getActiveRun,
  getDungeon,
  getLatestRun,
} from '../game/entities/dungeon';
import { getActiveMissionRun } from '../game/entities/mission';
import { startBattle, type StartBattleError } from '../game/battle/service';
import type { Lang } from '../i18n';

function resolveLang(body: unknown, query: unknown): Lang {
  const fromBody = (body as { lang?: unknown } | undefined)?.lang;
  const fromQuery = (query as { lang?: unknown } | undefined)?.lang;
  return (fromBody ?? fromQuery) === 'en' ? 'en' : 'ru';
}

export async function dungeonRoutes(app: FastifyInstance): Promise<void> {
  const dungeons = app.gameData.dungeons.dungeons;

  // v0.2-C2b-fix: room list for the client without exposing mobs or loot.
  app.get('/api/dungeons', async () => ({
    dungeons: dungeons.map((dungeon) => {
      const boss = dungeon.rooms[dungeon.rooms.length - 1];
      return {
        id: dungeon.id,
        nameKey: dungeon.nameKey,
        descriptionKey: dungeon.descriptionKey,
        locationId: dungeon.locationId,
        minLevel: dungeon.minLevel,
        roomsCount: dungeon.rooms.length,
        bossNameKey: boss?.nameKey,
      };
    }),
  }));

  app.get('/api/dungeon/current', async (_req, reply) => {
    // v0.2-C2b-fix: the newest run of any status, so a just-completed run can
    // report `completed` and its boss loot; rules still use getActiveRun.
    const run = getLatestRun(app.db);
    if (!run) {
      // Explicit JSON null so the client can distinguish "no run" from 404.
      return reply.type('application/json; charset=utf-8').send('null');
    }
    const dungeon = getDungeon(run.dungeonId, dungeons);
    if (!dungeon) {
      return reply.type('application/json; charset=utf-8').send('null');
    }
    const room = dungeon.rooms[run.currentRoom] ?? null;
    let rewards: { items: { itemId: string; qty: number }[]; xp: number; money: number } | null =
      null;
    if (run.status === 'completed') {
      // Already paid out by completeDungeon; replayed here for the result screen.
      const boss = dungeon.rooms[dungeon.rooms.length - 1];
      rewards = { items: boss.guaranteedLoot ?? [], xp: 0, money: 0 };
    }
    return { run, room, rewards };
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
      // v0.6: a mission run is also instanced; finish or abort it first.
      if (getActiveMissionRun(app.db)) {
        return reply.status(400).send({ error: 'active_mission_run' });
      }
      const result = enterDungeon(app.db, character, dungeonId, dungeons);
      if (!result.ok) {
        const status = result.error === 'not_found' ? 404 : 400;
        return reply.status(status).send({ error: result.error });
      }
      return { run: result.run, room: result.room };
    },
  );

  // v0.2-C2b-fix: the run already advanced in sync, so "next" only starts the
  // battle for the room the run currently points at. No clear heuristic.
  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/dungeon/next',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) {
        return reply.status(404).send({ error: 'no_character' });
      }
      const run = getActiveRun(app.db);
      if (!run) {
        const latest = getLatestRun(app.db);
        const error = latest?.status === 'completed' ? 'already_completed' : 'no_active_run';
        return reply.status(400).send({ error });
      }
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(400).send({ error: 'active_battle' });
      }
      const dungeon = getDungeon(run.dungeonId, dungeons);
      if (!dungeon) {
        return reply.status(400).send({ error: 'not_found' });
      }
      const room = dungeon.rooms[run.currentRoom];
      if (!room) {
        return reply.status(400).send({ error: 'not_found' });
      }
      const lang = resolveLang(req.body, req.query);
      const started = startBattle({
        db: app.db,
        gameData: app.gameData,
        character,
        mobIds: room.mobIds,
        lang,
        maxMobs: 5,
        dungeonRun: { id: run.id, room: run.currentRoom, dungeonId: run.dungeonId },
      });
      if (!started.ok) {
        return reply.status(400).send({ error: started.error as StartBattleError });
      }
      return { run, room, battle: started.state };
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
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const run = getActiveRun(app.db);
    if (!run) {
      return reply.status(404).send({ error: 'no_active_run' });
    }
    const state = getActiveBattleForParticipant(app.db, character.id);
    if (!state) {
      return reply.status(404).send({ error: 'no_active_battle' });
    }
    return { state };
  });
}
