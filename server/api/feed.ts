// v0.6: read-only world chronicle. Combines live world state (location events,
// active mine bosses, active battles) with the append-only GM feed.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getVisibleLocations } from '../db/world-repo';
import { listMineBosses } from '../db/mine-boss-repo';
import { ensureMineBossTick } from '../game/world/mine-boss-tick';
import { ensureAgentTick } from '../game/world/agents';
import { evaluateAchievements } from '../game/world/achievements';
import { getAgentMetrics } from '../game/world/agent-metrics';
import { issueGuildBountyIfNeeded } from '../game/world/agent-bounty';
import {
  bubbleForLocation,
  ensureStrategyTick,
  getStrategySnapshot,
} from '../game/world/strategy';
import { listFeedEvents } from '../db/feed-repo';
import { listActiveBattles } from '../db/battle-repo';
import { getWorldEvent } from '../game/world/events';
import { ensureShopOffers } from '../game/economy/shop-offers';
import { listAllCaravans } from '../game/economy/caravans';
import type { Location } from '../schemas/world';

interface WorldFeedGroup {
  event: ReturnType<typeof getWorldEvent>;
  locations: Array<{ id: string; nameKey: string }>;
}

export async function feedRoutes(app: FastifyInstance): Promise<void> {
  const world = app.gameData.world;
  const dungeons = app.gameData.dungeons.dungeons;

  app.get('/api/feed', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const visible = getVisibleLocations(app.db, world, character.location_id);
    const groups = new Map<string, WorldFeedGroup>();
    for (const location of world.locations) {
      if (!visible.has(location.id)) continue;
      const active = getWorldEvent(app.gameData.worldEvents, location);
      if (!active) continue;
      const key = `${active.event.id}:${active.windowEnd}`;
      const group = groups.get(key) ?? { event: active, locations: [] };
      group.locations.push({ id: location.id, nameKey: location.nameKey });
      groups.set(key, group);
    }

    ensureMineBossTick(app.db, dungeons);
    ensureAgentTick(app.db, app.gameData);
    issueGuildBountyIfNeeded(app.db, app.gameData, character);
    // v1.76: lazy achievement evaluation rides the chronicle poll (15 s), so
    // unlocks reach the feed without the player opening the screen.
    evaluateAchievements(app.db, app.gameData, character.id);
    ensureStrategyTick(
      app.db,
      app.gameData,
      Date.now(),
      undefined,
      bubbleForLocation(app.gameData, character.location_id),
    );
    const bosses = listMineBosses(app.db)
      .map((boss) => {
        const dungeon = dungeons.find((entry) => entry.id === boss.dungeonId);
        if (!dungeon) return null;
        return {
          dungeonId: dungeon.id,
          dungeonNameKey: dungeon.nameKey,
          bossNameKey: dungeon.mine?.boss?.nameKey ?? null,
          spawnedAt: boss.spawnedAt,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    // v0.6 economy: the scenario master generates high-tier offers lazily from
    // the world heartbeat as well as from a shop visit.
    for (const shop of app.gameData.shops.shops) {
      ensureShopOffers(app.db, app.gameData, shop);
    }
    const caravans = listAllCaravans(app.db, app.gameData).map((caravan) => {
      const location = world.locations.find((entry) => entry.id === caravan.locationId);
      return {
        id: caravan.id,
        itemId: caravan.itemId,
        nameKey: caravan.nameKey,
        locationId: caravan.locationId,
        locationNameKey: location?.nameKey ?? caravan.locationId,
        expiresAt: caravan.expiresAt,
      };
    });

    const battles = listActiveBattles(app.db)
      .map((state) => {
        const location: Location | undefined = world.locations.find(
          (entry) => entry.id === state.context.locationId,
        );
        const players = state.participants.filter(
          (participant) => participant.kind === 'player',
        );
        const host =
          players.find((participant) => participant.id === 'player') ?? players[0];
        return {
          id: state.id,
          locationId: state.context.locationId ?? null,
          locationNameKey: location?.nameKey ?? null,
          hostName: host?.characterName ?? '',
          players: players.length,
          mode: state.context.mode ?? 'solo',
          createdAt: state.createdAt,
        };
      })
      .slice(0, 10);

    return {
      now: new Date().toISOString(),
      world: [...groups.values()]
        .filter((group) => group.event !== null)
        .map((group) => ({
          event: {
            id: group.event!.event.id,
            nameKey: group.event!.event.nameKey,
            descriptionKey: group.event!.event.descriptionKey,
            tone: group.event!.event.tone,
            dangerMod: group.event!.event.dangerMod,
            shopPriceMult: group.event!.event.shopPriceMult,
          },
          windowEnd: new Date(group.event!.windowEnd).toISOString(),
          locations: group.locations,
        }))
        .slice(0, 10),
      bosses,
      caravans,
      battles,
      events: listFeedEvents(app.db, 40),
      strategy: getStrategySnapshot(app.db, app.gameData, visible),
      agentMetrics: getAgentMetrics(app.db, app.gameData, {
        now: Date.now(),
        characterId: character.id,
      }),
    };
  });
}
