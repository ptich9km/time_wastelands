// MCP-only control API for deterministic browser testing.
//
// These routes are registered by server/index.ts only when MCP_TEST_API=1.
// They deliberately bypass gameplay restrictions (Arena-only start, location
// adjacency), so they must never be enabled on a normal or public server.

import type { FastifyInstance } from 'fastify';
import { countAccounts } from '../auth/accounts';
import { isLoopbackHost } from '../auth/locality';
import { getActiveBattleForCharacter, getActiveBattleForParticipant } from '../db/battle-repo';
import { updateCharacter } from '../db/character-repo';
import { getInventory } from '../db/inventory-repo';
import { markVisited, openNeighbors } from '../db/world-repo';
import { getCharacter } from '../game/entities/character';
import { getActiveRun } from '../game/entities/dungeon';
import { startBattle } from '../game/battle/service';
import { createActivityFromTemplate } from '../game/world/activities';
import type { Lang } from '../i18n';

const REST_COOLDOWN_MS = 5 * 60 * 1000;

/**
 * v0.92: test-only routes are refused on a non-loopback bind unless the
 * operator explicitly opts in with MCP_TEST_API_ALLOW_REMOTE=1.
 */
export function testingApiAllowed(
  host: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.MCP_TEST_API !== '1') return false;
  if (isLoopbackHost(host)) return true;
  return env.MCP_TEST_API_ALLOW_REMOTE === '1';
}

function readMeta(app: FastifyInstance, key: string): string | null {
  const row = app.db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

function remainingMs(value: string | null, cooldownMs: number, now: number): number {
  if (!value) return 0;
  const elapsed = now - Date.parse(value);
  if (!Number.isFinite(elapsed) || elapsed >= cooldownMs) return 0;
  return Math.max(0, Math.ceil(cooldownMs - elapsed));
}

function battleSummary(state: ReturnType<typeof getActiveBattleForCharacter>) {
  if (!state) return null;
  return {
    id: state.id,
    round: state.round,
    status: state.status,
    phase: state.phase,
    currentActorId: state.currentActorId,
    participants: state.participants.map((participant) => ({
      id: participant.id,
      kind: participant.kind,
      refId: participant.refId,
      hp: participant.hp,
      hpMax: participant.hpMax,
      hex: participant.hex,
    })),
  };
}

function statusPayload(app: FastifyInstance) {
  const character = getCharacter(app.db);
  if (!character) return null;
  const now = Date.now();
  const active = character
    ? getActiveBattleForParticipant(app.db, character.id)
    : getActiveBattleForCharacter(app.db);
  return {
    mode: 'mcp-test',
    dbFile: process.env.GAME_DB ?? 'game.db',
    accountMode: countAccounts(app.db) > 0,
    character: {
      id: character.id,
      name: character.name,
      level: character.level,
      xp: character.xp,
      hp: character.hp_current,
      hpMax: character.hp_max,
      apMax: character.ap_max,
      money: character.money,
      locationId: character.location_id,
      factionId: character.faction_id,
    },
    activeBattle: battleSummary(active),
    serverConfig: {
      version: app.gameData.serverConfig?.version ?? 'default',
      maxMobs: app.gameData.serverConfig?.load.maxMobs ?? 3,
      arenaCooldownSeconds: app.gameData.serverConfig?.load.arenaCooldownSeconds ?? 30,
      disconnectedSkipSeconds: app.gameData.serverConfig?.load.disconnectedSkipSeconds ?? 30,
      spawn: app.gameData.battleConfig.spawn,
    },
    dungeonRun: getActiveRun(app.db)?.id ?? null,
    cooldowns: {
      arenaRemainingMs: remainingMs(
        readMeta(app, `arena_last_start_at:${character.id}`),
        (app.gameData.serverConfig?.load.arenaCooldownSeconds ?? 30) * 1000,
        now,
      ),
      restRemainingMs: remainingMs(character.last_rest_at, REST_COOLDOWN_MS, now),
    },
    counts: {
      accounts: countAccounts(app.db),
      inventoryRows: getInventory(app.db).length,
      items: app.gameData.items.items.length,
      mobs: app.gameData.mobs.mobs.length,
      locations: app.gameData.world.locations.length,
    },
  };
}

export async function testingRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/testing/status', async (_req, reply) => {
    const payload = statusPayload(app);
    if (!payload) return reply.status(404).send({ error: 'no_character' });
    return payload;
  });

  // Teleporting is intentionally not travel: it skips encounters and the
  // adjacency check, but keeps fog-of-war state coherent for the map screen.
  app.post<{ Body: unknown }>('/api/testing/teleport', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(409).send({ error: 'battle_already_active' });
    }
    if (getActiveRun(app.db)) {
      return reply.status(409).send({ error: 'active_dungeon_run' });
    }

    const body = (req.body ?? {}) as { locationId?: unknown };
    const locationId = typeof body.locationId === 'string' ? body.locationId : '';
    const location = app.gameData.world.locations.find((entry) => entry.id === locationId);
    if (!location) return reply.status(400).send({ error: 'unknown_location' });

    const updated = updateCharacter(app.db, {
      id: character.id,
      location_id: location.id,
    });
    markVisited(app.db, location.id);
    openNeighbors(app.db, location.id, app.gameData.world);
    return {
      character: updated,
      location: { id: location.id, type: location.type, nameKey: location.nameKey },
    };
  });

  // Combat, rest and begging cooldowns are the most common reasons a repeat
  // scenario stalls. Clear all three for the current character at once.
  app.post('/api/testing/cooldowns/clear', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });

    const remove = app.db.prepare('DELETE FROM meta WHERE key = ?');
    remove.run(`arena_last_start_at:${character.id}`);
    remove.run(`last_beggar_at:${character.id}`);
    const updated = updateCharacter(app.db, {
      id: character.id,
      last_rest_at: null,
    });
    return {
      character: updated,
      cleared: ['arena', 'rest', 'beggar'],
    };
  });

  // MCP hook: materialize a scenario-master activity template directly. This
  // is test-only because it bypasses the lazy generator's cooldown/eligibility.
  app.post<{ Body: unknown }>('/api/testing/activity', async (req, reply) => {
    const body = (req.body ?? {}) as { templateId?: unknown; locationId?: unknown };
    const templateId = typeof body.templateId === 'string' ? body.templateId : '';
    const template = (app.gameData.activities?.templates ?? []).find(
      (entry) => entry.id === templateId,
    );
    if (!template) return reply.status(400).send({ error: 'unknown_template' });
    const locationId =
      typeof body.locationId === 'string' ? body.locationId : '';
    const location = app.gameData.world.locations.find(
      (entry) => entry.id === locationId,
    );
    if (!location) return reply.status(400).send({ error: 'unknown_location' });
    return reply.status(201).send({
      activity: createActivityFromTemplate(app.db, template, location),
    });
  });

  // Starts a normal battle with arbitrary mobs, bypassing the Arena-only
  // production route. Level limits and the one-active-battle rule still apply.
  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/testing/battle',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });

      const body = (req.body ?? {}) as {
        mobIds?: unknown;
        isElite?: unknown;
        isGolden?: unknown;
        maxMobs?: unknown;
        lang?: unknown;
      };
      const mobIds = Array.isArray(body.mobIds)
        ? body.mobIds.filter((id): id is string => typeof id === 'string')
        : [];
      const isElite = Array.isArray(body.isElite) ? body.isElite.map(Boolean) : [];
      const isGolden = Array.isArray(body.isGolden) ? body.isGolden.map(Boolean) : [];
      const configuredMax = app.gameData.serverConfig?.load.maxMobs ?? 3;
      const maxMobs =
        typeof body.maxMobs === 'number' && Number.isInteger(body.maxMobs)
          ? Math.max(1, Math.min(configuredMax, body.maxMobs))
          : configuredMax;
      const rawLang = body.lang ?? req.query.lang;
      const lang: Lang = rawLang === 'en' ? 'en' : 'ru';

      const result = startBattle({
        db: app.db,
        gameData: app.gameData,
        character,
        mobIds,
        lang,
        isElite,
        isGolden,
        maxMobs,
        requireWeapon: false,
      });
      if (!result.ok) {
        const status = result.error === 'battle_already_active' ? 409 : 400;
        return reply.status(status).send({ error: result.error });
      }
      return reply.status(201).send({ battleId: result.state.id, state: result.state });
    },
  );
}
