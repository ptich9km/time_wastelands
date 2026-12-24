// v0.38: paid teleport network. A route is available only from its `from`
// location; the fee is charged in army tags and the character lands at `to`,
// which the data loader keeps 3-5 graph steps away from the faction base.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { updateCharacter } from '../db/character-repo';
import { getActiveBattleForParticipant } from '../db/battle-repo';
import { getActiveRun } from '../game/entities/dungeon';
import { getActiveMissionRun } from '../game/entities/mission';
import { markVisited, openNeighbors } from '../db/world-repo';
import { recordCharacterVisit } from '../db/player-stats-repo';
import { onExplore } from '../game/entities/quest';

export async function teleportRoutes(app: FastifyInstance): Promise<void> {
  const routesAt = (locationId: string) =>
    (app.gameData.teleports?.routes ?? []).filter((route) => route.from === locationId);

  app.get('/api/teleports', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const locations = new Map(
      app.gameData.world.locations.map((location) => [location.id, location]),
    );
    return {
      locationId: character.location_id,
      money: character.money,
      routes: routesAt(character.location_id).map((route) => {
        const target = locations.get(route.to);
        return {
          id: route.id,
          to: route.to,
          nameKey: target?.nameKey ?? `location.${route.to}.name`,
          factionId: route.factionId,
          fee: route.fee,
          canAfford: character.money >= route.fee,
          isCurrent: route.to === character.location_id,
        };
      }),
    };
  });

  app.post<{ Body: unknown }>('/api/teleport', async (req, reply) => {
    const body = (req.body ?? {}) as { routeId?: unknown };
    const routeId = typeof body.routeId === 'string' ? body.routeId : '';
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    if (getActiveRun(app.db)) {
      return reply.status(400).send({ error: 'active_dungeon_run' });
    }
    if (getActiveMissionRun(app.db)) {
      return reply.status(400).send({ error: 'active_mission_run' });
    }
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(409).send({ error: 'battle_already_active' });
    }
    const route = routesAt(character.location_id).find((entry) => entry.id === routeId);
    if (!route) {
      return reply.status(400).send({ error: 'not_at_teleport' });
    }
    if (character.money < route.fee) {
      return reply.status(400).send({ error: 'not_enough_money', cost: route.fee });
    }
    const fromLocationId = character.location_id;
    const updated = app.db.transaction(() => {
      const next = updateCharacter(app.db, {
        id: character.id,
        money: character.money - route.fee,
        location_id: route.to,
      });
      markVisited(app.db, route.to);
      recordCharacterVisit(app.db, character.id, route.to);
      openNeighbors(app.db, route.to, app.gameData.world);
      onExplore(app.db, route.to, app.gameData.quests.quests);
      return next;
    })();
    return {
      character: updated,
      fromLocationId,
      toLocationId: route.to,
      fee: route.fee,
    };
  });
}
