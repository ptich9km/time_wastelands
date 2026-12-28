// v0.6: scenario-master activities REST API. Reads are lazy: the generator
// ensures a solo activity at the current location and one server-wide event.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getActiveBattleForParticipant } from '../db/battle-repo';
import {
  claimActivity,
  getActivity,
  releaseActivity,
} from '../db/activity-repo';
import { addFeedEvent } from '../db/feed-repo';
import { listMineBosses } from '../db/mine-boss-repo';
import {
  createActivityFromTemplate,
  ensureWorldActivities,
} from '../game/world/activities';
import { startBattle, type StartBattleError } from '../game/battle/service';
import { EVENT_PACK_MAX } from '../game/world/pack-size';
import type { Lang } from '../i18n';
import { isSafeZoneLocation } from '../game/world/safe-zone';

function resolveLang(body: unknown, query: unknown): Lang {
  const fromBody = (body as { lang?: unknown } | undefined)?.lang;
  const fromQuery = (query as { lang?: unknown } | undefined)?.lang;
  return (fromBody ?? fromQuery) === 'en' ? 'en' : 'ru';
}

function activityMobs(mobIds: string[], packSize: number): string[] {
  if (mobIds.length === 0) return [];
  return Array.from(
    { length: Math.max(1, packSize) },
    (_, index) => mobIds[index % mobIds.length],
  );
}

export async function activityRoutes(app: FastifyInstance): Promise<void> {
  const world = app.gameData.world;

  app.get('/api/activities', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const activities = ensureWorldActivities({
      db: app.db,
      character,
      world,
      data: app.gameData.activities,
    });
    const visible = activities
      .filter(
        (activity) =>
          activity.scope === 'server' ||
          activity.locationId === character.location_id,
      )
      .map((activity) => {
        const location = world.locations.find(
          (entry) => entry.id === activity.locationId,
        );
        return {
          id: activity.id,
          kind: activity.kind,
          scope: activity.scope,
          locationId: activity.locationId,
          locationNameKey: location?.nameKey ?? activity.locationId,
          titleKey: activity.titleKey,
          descriptionKey: activity.descriptionKey,
          packSize: activity.packSize,
          createdAt: activity.createdAt,
          expiresAt: activity.expiresAt,
        };
      })
      .sort((a, b) => {
        if (a.scope !== b.scope) return a.scope === 'solo' ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
    const bosses = listMineBosses(app.db)
      .map((boss) => {
        const dungeon = app.gameData.dungeons.dungeons.find(
          (entry) => entry.id === boss.dungeonId,
        );
        if (!dungeon) return null;
        return {
          dungeonId: dungeon.id,
          dungeonNameKey: dungeon.nameKey,
          bossNameKey: dungeon.mine?.boss?.nameKey ?? null,
          spawnedAt: boss.spawnedAt,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
    return { activities: visible, bosses, now: new Date().toISOString() };
  });

  // External scenario master / MCP hook. Hidden unless the operator sets a
  // token; the route chooses a known template instead of free-form prose.
  app.post<{ Body: unknown }>('/api/gm/activities', async (req, reply) => {
    const token = process.env.GM_API_TOKEN;
    if (!token) return reply.status(404).send({ error: 'not_found' });
    if (req.headers['x-gm-token'] !== token) {
      return reply.status(401).send({ error: 'unauthorized' });
    }
    const body = (req.body ?? {}) as {
      templateId?: unknown;
      locationId?: unknown;
    };
    const templateId = typeof body.templateId === 'string' ? body.templateId : '';
    const locationId = typeof body.locationId === 'string' ? body.locationId : '';
    const template = (app.gameData.activities?.templates ?? []).find(
      (entry) => entry.id === templateId,
    );
    if (!template) return reply.status(400).send({ error: 'unknown_template' });
    const location = world.locations.find((entry) => entry.id === locationId);
    if (!location) return reply.status(400).send({ error: 'unknown_location' });
    return reply.status(201).send({
      activity: createActivityFromTemplate(app.db, template, location),
    });
  });

  app.post<{ Params: { id: string }; Body: unknown; Querystring: { lang?: string } }>(
    '/api/activities/:id/join',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id < 1) {
        return reply.status(404).send({ error: 'not_found' });
      }
      const activity = getActivity(app.db, id);
      if (
        !activity ||
        activity.status !== 'active' ||
        activity.kind !== 'solo_battle' ||
        activity.scope !== 'solo' ||
        activity.locationId !== character.location_id ||
        activity.expiresAt <= new Date().toISOString()
      ) {
        return reply.status(400).send({ error: 'activity_unavailable' });
      }
      if (isSafeZoneLocation(app.gameData, activity.locationId)) {
        return reply.status(400).send({ error: 'safe_zone' });
      }
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }
      const claimed = claimActivity(
        app.db,
        activity.id,
        character.id,
        new Date().toISOString(),
      );
      if (!claimed) {
        return reply.status(409).send({ error: 'activity_claimed' });
      }
      const lang = resolveLang(req.body, req.query);
      const template = (app.gameData.activities?.templates ?? []).find(
        (entry) => entry.id === claimed.templateId,
      );
      // v1.93: a "rescue" may be fake (template.trapChance). A trapped
      // activity has no allies and a few extra enemies waiting in cover.
      const trapChance = template?.trapChance ?? 0;
      const trapped = trapChance > 0 && Math.random() < trapChance;
      const packSize = trapped
        ? Math.min(EVENT_PACK_MAX, claimed.packSize + (template?.trapExtraMobs ?? 2))
        : claimed.packSize;
      const mobIds = activityMobs(claimed.mobIds, packSize);
      const started = startBattle({
        db: app.db,
        gameData: app.gameData,
        character,
        mobIds,
        allyIds: trapped ? [] : template?.allyMobIds ?? [],
        openingLog: trapped
          ? { key: 'battle.log.activity_trap' }
          : undefined,
        lang,
        maxMobs: EVENT_PACK_MAX,
        skipLevelCheck: true,
      });
      if (!started.ok) {
        releaseActivity(app.db, claimed.id, character.id);
        return reply
          .status(400)
          .send({ error: started.error as StartBattleError });
      }
      const location = world.locations.find(
        (entry) => entry.id === claimed.locationId,
      );
      addFeedEvent(app.db, 'activity_joined', {
        activityId: claimed.id,
        characterName: character.name,
        titleKey: claimed.titleKey,
        locationId: claimed.locationId,
        locationNameKey: location?.nameKey ?? null,
      });
      return { activity: claimed, battle: started.state };
    },
  );
}
