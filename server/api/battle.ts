// Battle REST API — start, read, highlights, actions and stage 6a sync.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { battleHighlight } from '../game/battle/engine';
import { ActionSchema, type Action } from '../game/battle/actions';
import { getBattle, getActiveBattleForCharacter } from '../db/battle-repo';
import {
  abandonBattle,
  getBattleRewards,
  processBattleAction,
  startBattle,
} from '../game/battle/service';
import { closeBattleRoom } from '../ws/battle';
import { countAccounts } from '../auth/accounts';
import { getCharacterQuestStatus } from '../game/entities/quest';
import type { Lang } from '../i18n';

// v0.5: the Arena is the only manual battle start. It is a one-time trial,
// not a farm: the quest must be active, the player must stand in Zarya and
// carry an equipped weapon. Legacy (no-account) mode keeps the old dev route.
const ARENA_MOB_ID = 'pipe_rat';
const ARENA_LOCATION_ID = 'zarya';
const ARENA_COOLDOWN_MS = 30_000;

function resolveLang(query: unknown, body?: unknown): Lang {
  const fromBody = (body as { lang?: unknown } | undefined)?.lang;
  const fromQuery = (query as { lang?: unknown } | undefined)?.lang;
  const lang = fromBody ?? fromQuery;
  return lang === 'en' ? 'en' : 'ru';
}

export async function battleRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/battle/start',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) {
        return reply.status(404).send({ error: 'no_character' });
      }
      const body = (req.body ?? {}) as { mobIds?: unknown; isElite?: unknown; isGolden?: unknown };
      const mobIds = Array.isArray(body.mobIds)
        ? body.mobIds.filter((m): m is string => typeof m === 'string')
        : [];
      // Stage 7: optional elite flags from rollEncounter; absent = all normal.
      if (mobIds.length < 1 || mobIds.length > 3) {
        return reply.status(400).send({ error: 'invalid_mob_ids' });
      }
      const isElite = Array.isArray(body.isElite) ? body.isElite.map(Boolean) : [];
      const isGolden = Array.isArray(body.isGolden) ? body.isGolden.map(Boolean) : [];

      // v0.5: account saves get the real Arena rules. The zero-account legacy
      // mode stays permissive so the pre-v0.4 test/dev fixtures keep working.
      const accountMode = countAccounts(app.db) > 0;
      if (accountMode) {
        if (
          mobIds.length !== 1 ||
          mobIds[0] !== ARENA_MOB_ID ||
          isElite.some(Boolean) ||
          isGolden.some(Boolean)
        ) {
          return reply.status(400).send({ error: 'invalid_arena_mob' });
        }
        if (character.location_id !== ARENA_LOCATION_ID) {
          return reply.status(400).send({ error: 'not_in_arena' });
        }
        if (getCharacterQuestStatus(app.db, 'arena_trial') !== 'active') {
          return reply.status(400).send({ error: 'arena_unavailable' });
        }
        if (getActiveBattleForCharacter(app.db)) {
          return reply.status(409).send({ error: 'battle_already_active' });
        }
        const cooldownKey = `arena_last_start_at:${character.id}`;
        const lastStart = app.db
          .prepare('SELECT value FROM meta WHERE key = ?')
          .get(cooldownKey) as { value: string } | undefined;
        const elapsed = lastStart ? Date.now() - Date.parse(lastStart.value) : Infinity;
        if (Number.isFinite(elapsed) && elapsed < ARENA_COOLDOWN_MS) {
          return reply.status(400).send({ error: 'arena_cooldown' });
        }
      }

      const result = startBattle({
        db: app.db,
        gameData: app.gameData,
        character,
        mobIds,
        lang: resolveLang(req.query),
        isElite,
        // v0.4: dev endpoint parity with the elite flags.
        isGolden,
        requireWeapon: accountMode,
      });
      if (!result.ok) {
        const status = result.error === 'battle_already_active' ? 409 : 400;
        return reply.status(status).send({ error: result.error });
      }
      if (accountMode) {
        app.db
          .prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)')
          .run(`arena_last_start_at:${character.id}`, new Date().toISOString());
      }
      return reply.status(201).send({ battleId: result.state.id, state: result.state });
    },
  );

  app.get<{ Params: { id: string } }>('/api/battle/active', async (_req, reply) => {
    const state = getActiveBattleForCharacter(app.db);
    if (!state) {
      return reply.status(404).send({ error: 'no_active_battle' });
    }
    return { state };
  });

  app.get<{ Params: { id: string } }>('/api/battle/:id', async (req, reply) => {
    const state = getBattle(app.db, req.params.id);
    if (!state) {
      return reply.status(404).send({ error: 'battle_not_found' });
    }
    if (state.status !== 'active') {
      return { state, rewards: getBattleRewards(app.db, state.id) };
    }
    return { state };
  });

  // Stage 5d-fix: leaving the battle screen must not leave a dangling active
  // battle behind. This only closes the session — HP/XP/loot/inventory stay
  // untouched (the fight is simply abandoned, not won or lost).
  app.post<{
    Params: { id: string };
    Querystring: { lang?: string };
  }>('/api/battle/:id/abandon', async (req, reply) => {
    const state = getBattle(app.db, req.params.id);
    if (!state) {
      return reply.status(404).send({ error: 'battle_not_found' });
    }
    if (state.status !== 'active') {
      return reply.status(400).send({ error: 'battle_finished' });
    }

    const lang = resolveLang(req.query);
    const { state: newState, rewards } = abandonBattle({
      db: app.db,
      gameData: app.gameData,
      state,
      lang,
    });
    closeBattleRoom(state.id, newState, rewards);
    return { state: newState, rewards };
  });

  app.get<{
    Params: { id: string };
    Querystring: { action?: string };
  }>('/api/battle/:id/highlight', async (req, reply) => {
    const state = getBattle(app.db, req.params.id);
    if (!state) {
      return reply.status(404).send({ error: 'battle_not_found' });
    }
    const action = req.query.action === 'shoot' ? 'shoot' : 'move';
    const result = battleHighlight({
      state,
      action,
      config: app.gameData.battleConfig,
      items: app.gameData.items.items,
    });
    return result;
  });

  app.post<{
    Params: { id: string };
    Body: unknown;
    Querystring: { lang?: string };
  }>('/api/battle/:id/action', async (req, reply) => {
    const state = getBattle(app.db, req.params.id);
    if (!state) {
      return reply.status(404).send({ error: 'battle_not_found' });
    }
    if (state.status !== 'active') {
      return reply.status(409).send({ ok: false, error: 'battle_finished' });
    }
    if (state.phase === 'enemy_turn') {
      return reply.status(400).send({ ok: false, error: 'not_your_turn' });
    }
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }

    const body = (req.body ?? {}) as { action?: unknown; lang?: unknown };
    const parsed = ActionSchema.safeParse(body.action);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ ok: false, error: 'invalid_action', issues: parsed.error.issues });
    }
    const action: Action = parsed.data;
    const lang = resolveLang(req.query, body);

    const result = processBattleAction({
      db: app.db,
      gameData: app.gameData,
      state,
      action,
      lang,
    });
    if (!result.ok) {
      const status = result.error === 'battle_finished' ? 409 : 400;
      return reply.status(status).send({ ok: false, error: result.error, message: result.message });
    }

    if (result.state.status !== 'active') {
      closeBattleRoom(state.id, result.state, result.rewards);
    }
    return { ok: true, state: result.state, logEntries: result.logEntries, rewards: result.rewards };
  });
}
