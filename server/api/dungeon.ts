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
  moveDungeonRoom,
  retreatDungeon,
} from '../game/entities/dungeon';
import { getActiveMissionRun } from '../game/entities/mission';
import { startBattle, type StartBattleError } from '../game/battle/service';
import { mineBossPack, minePack } from '../game/battle/mine';
import { getMineBoss } from '../db/mine-boss-repo';
import { ensureMineBossTick } from '../game/world/mine-boss-tick';
import type { Lang } from '../i18n';

function resolveLang(body: unknown, query: unknown): Lang {
  const fromBody = (body as { lang?: unknown } | undefined)?.lang;
  const fromQuery = (query as { lang?: unknown } | undefined)?.lang;
  return (fromBody ?? fromQuery) === 'en' ? 'en' : 'ru';
}

export async function dungeonRoutes(app: FastifyInstance): Promise<void> {
  const dungeons = app.gameData.dungeons.dungeons;

  // v0.2-C2b-fix: room list for the client without exposing mobs or loot.
  app.get('/api/dungeons', async () => {
    ensureMineBossTick(app.db, dungeons);
    return {
    dungeons: dungeons.map((dungeon) => {
      const boss = dungeon.rooms[dungeon.rooms.length - 1];
      const mineBoss = getMineBoss(app.db, dungeon.id);
      const bossRoom =
        mineBoss !== null ? dungeon.rooms[mineBoss.roomIndex] : undefined;
      return {
        id: dungeon.id,
        nameKey: dungeon.nameKey,
        descriptionKey: dungeon.descriptionKey,
        locationId: dungeon.locationId,
        minLevel: dungeon.minLevel,
        kind: dungeon.kind,
        roomsCount: dungeon.rooms.length,
        bossNameKey:
          dungeon.kind === 'mine'
            ? dungeon.mine?.boss?.nameKey
            : boss?.nameKey,
        // A mine boss is global to the mine and can appear in any eligible
        // cell. The UI uses this to warn the player without revealing the map.
        activeBoss: mineBoss
          ? {
              roomIndex: mineBoss.roomIndex,
              roomNumber: bossRoom?.number ?? mineBoss.roomIndex + 1,
              nameKey:
                dungeon.mine?.boss?.nameKey ?? bossRoom?.nameKey ?? 'ui.dungeon.boss_room',
              spawnedAt: mineBoss.spawnedAt,
            }
          : null,
        // Mine navigation needs the graph, but never the mob roster or loot.
        rooms: dungeon.rooms.map((room, index) => ({
          index,
          type: room.type,
          nameKey: room.nameKey,
          depth: room.depth,
          neighbors: room.neighbors,
          ...(room.number !== undefined ? { number: room.number } : {}),
          ...(room.gridX !== undefined ? { gridX: room.gridX } : {}),
          ...(room.gridY !== undefined ? { gridY: room.gridY } : {}),
        })),
      };
    }),
    };
  });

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
    const mineBoss = getMineBoss(app.db, dungeon.id);
    let rewards: { items: { itemId: string; qty: number }[]; xp: number; money: number } | null =
      null;
    if (run.status === 'completed') {
      // Classic dungeons replay the last room's loot; mines replay the loot
      // recorded when their dynamic boss was actually killed.
      const items =
        dungeon.kind === 'mine'
          ? run.bossLoot
          : (dungeon.rooms[dungeon.rooms.length - 1]?.guaranteedLoot ?? []);
      rewards = { items, xp: 0, money: 0 };
    }
    return {
      run,
      room,
      rewards,
      activeBoss: mineBoss
        ? {
            roomIndex: mineBoss.roomIndex,
            roomNumber:
              dungeon.rooms[mineBoss.roomIndex]?.number ?? mineBoss.roomIndex + 1,
            nameKey:
              dungeon.mine?.boss?.nameKey ??
              dungeon.rooms[mineBoss.roomIndex]?.nameKey ??
              'ui.dungeon.boss_room',
            spawnedAt: mineBoss.spawnedAt,
          }
        : null,
    };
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
      // Mines are walked cell by cell through POST /api/dungeon/move.
      if (dungeon.kind === 'mine') {
        return reply.status(400).send({ error: 'use_move' });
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

  // v0.6: walk one edge of the mine graph. Entering an uncleared combat cell
  // starts its battle immediately; safe/cleared cells are free to traverse.
  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/dungeon/move',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const run = getActiveRun(app.db);
      if (!run) return reply.status(400).send({ error: 'no_active_run' });
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(400).send({ error: 'active_battle' });
      }
      const dungeon = getDungeon(run.dungeonId, dungeons);
      if (!dungeon) return reply.status(400).send({ error: 'not_found' });
      if (dungeon.kind !== 'mine' || !dungeon.mine) {
        return reply.status(400).send({ error: 'not_a_mine' });
      }
      const body = (req.body ?? {}) as { room?: unknown };
      const roomIndex = Number(body.room);
      if (!Number.isInteger(roomIndex) || roomIndex < 0 || roomIndex >= dungeon.rooms.length) {
        return reply.status(400).send({ error: 'not_found' });
      }
      const current = dungeon.rooms[run.currentRoom];
      if (!current || !current.neighbors.includes(roomIndex)) {
        return reply.status(400).send({ error: 'not_adjacent' });
      }
      const target = dungeon.rooms[roomIndex];
      const cleared = run.clearedRooms.includes(roomIndex);
      // A spawned boss overrides the cell's normal pack and stays hostile even
      // when this run has already cleared the cell.
      const boss = getMineBoss(app.db, dungeon.id);
      const bossHere = boss?.roomIndex === roomIndex;
      const needsFight =
        bossHere ||
        (target.type !== 'safe' && !cleared && target.mobIds.length > 0);

      if (needsFight) {
        const lang = resolveLang(req.body, req.query);
        const spawnConfig = app.gameData.battleConfig.spawn;
        const packScale = {
          multiplier: spawnConfig.packSizeMultiplier ?? 1,
          max: spawnConfig.maxPackSize ?? 12,
        };
        const mobIds = bossHere && boss
          ? mineBossPack(boss, packScale)
          : minePack(target, packScale);
        const started = startBattle({
          db: app.db,
          gameData: app.gameData,
          character,
          mobIds,
          lang,
          maxMobs: Math.min(
            spawnConfig.maxPackSize ?? 12,
            Math.max(dungeon.mine.maxMobs, mobIds.length),
          ),
          skipLevelCheck: true,
          mine: { depth: target.depth, config: dungeon.mine },
          dungeonRun: { id: run.id, room: roomIndex, dungeonId: run.dungeonId },
        });
        if (!started.ok) {
          return reply.status(400).send({ error: started.error as StartBattleError });
        }
        const moved = moveDungeonRoom(app.db, run, roomIndex) ?? run;
        return { run: moved, room: target, battle: started.state };
      }

      const moved = moveDungeonRoom(app.db, run, roomIndex);
      if (!moved) return reply.status(400).send({ error: 'no_active_run' });
      return { run: moved, room: target, battle: null };
    },
  );

  // TZ mines are left through the entrance. Retreat keeps already cleared
  // cells; only the current position changes.
  app.post('/api/dungeon/retreat', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const run = getActiveRun(app.db);
    if (!run) return reply.status(400).send({ error: 'no_active_run' });
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(400).send({ error: 'active_battle' });
    }
    const dungeon = getDungeon(run.dungeonId, dungeons);
    if (!dungeon) return reply.status(400).send({ error: 'not_found' });
    if (dungeon.kind !== 'mine') return reply.status(400).send({ error: 'not_a_mine' });
    const updated = retreatDungeon(app.db, run);
    if (!updated) return reply.status(400).send({ error: 'no_active_run' });
    return { run: updated, room: dungeon.rooms[0] ?? null };
  });

  app.post('/api/dungeon/exit', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const run = getActiveRun(app.db);
    if (!run) {
      return reply.status(400).send({ error: 'no_active_run' });
    }
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(400).send({ error: 'active_battle' });
    }
    const dungeon = getDungeon(run.dungeonId, dungeons);
    if (!dungeon) return reply.status(400).send({ error: 'not_found' });
    if (dungeon.kind === 'mine' && run.currentRoom !== 0) {
      return reply.status(400).send({ error: 'not_at_entrance' });
    }
    const bossCleared = dungeon.kind === 'mine' && run.bossKilled;
    const closed = exitDungeon(app.db, run, bossCleared ? 'completed' : 'failed');
    // HP is intentionally untouched and no loot is granted on exit. The mine
    // boss payout is replayed for the result screen; it was granted on kill.
    const rewards = bossCleared
      ? { items: closed.bossLoot, xp: 0, money: 0 }
      : null;
    return { character: getCharacter(app.db), completed: bossCleared, rewards };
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
