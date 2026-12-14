// v0.33: player-initiated attack on a simulated player (world agent).

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { buildBattleState, FIELD_MAP_SIZE } from '../game/battle/start';
import { createBattle, getActiveBattleForParticipant } from '../db/battle-repo';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getActiveMissionRun } from '../game/entities/mission';
import { getAgent, saveAgent } from '../db/agent-repo';
import {
  ADVANCED_LEVEL,
  agentToMob,
  agentTradeOffers,
  isAdvancedAgent,
} from '../game/world/agents';
import { addItem, getInventory } from '../db/inventory-repo';
import { takeAgentItem } from '../db/agent-item-repo';
import { canFitEntries } from '../game/items/capacity';
import { updateCharacter } from '../db/character-repo';
import type { Lang } from '../i18n';
import { isSafeZoneLocation } from '../game/world/safe-zone';
import { isAgentOutlaw } from '../game/entities/outlaw';

export async function agentRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { id: string }; Body: unknown; Querystring: { lang?: string } }>(
    '/api/agents/:id/attack',
    async (req, reply) => {
      const agentId = Number(req.params.id);
      if (!Number.isInteger(agentId) || agentId <= 0) {
        return reply.status(404).send({ error: 'not_found' });
      }
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const agent = getAgent(app.db, agentId);
      if (!agent || agent.deadAt) {
        return reply.status(404).send({ error: 'not_found' });
      }
      if (agent.locationId !== character.location_id) {
        return reply.status(400).send({
          error: 'agent_moved',
          locationId: agent.locationId,
          locationNameKey: `location.${agent.locationId}.name`,
        });
      }
      if (isSafeZoneLocation(app.gameData, character.location_id)) {
        return reply.status(400).send({ error: 'safe_zone' });
      }
      if (getActiveMissionRun(app.db)) {
        return reply.status(400).send({ error: 'active_mission_run' });
      }
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }

      const body = (req.body ?? {}) as { lang?: unknown };
      const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
      const battle = buildBattleState(
        app.db,
        app.gameData.world,
        character,
        [agentToMob(agent, app.gameData.items.items)],
        lang,
        app.gameData.items.items,
        [],
        app.gameData.battleConfig,
        getCharacterPerkBonuses(app.db, app.gameData.perks.perks).initiativeBonusFlat,
        [],
        undefined,
        undefined,
        undefined,
        app.gameData.armorSets,
        undefined,
        undefined,
        FIELD_MAP_SIZE,
      );
      // v0.72: an outlaw agent may be attacked freely — no faction/heat
      // penalty is attached to the battle context.
      const outlaw = isAgentOutlaw(agent);
      if (agent.factionId && !outlaw) battle.context.factionVictimId = agent.factionId;
      createBattle(app.db, battle);
      return reply.status(201).send({
        battleId: battle.id,
        agentId: agent.id,
        factionId: agent.factionId,
        outlaw,
      });
    },
  );

  // v0.34: advanced agents trade — four items at double the base price.
  app.get<{ Params: { id: string } }>('/api/agents/:id/trade', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const agent = getAgent(app.db, Number(req.params.id));
    if (!agent || agent.deadAt) return reply.status(404).send({ error: 'not_found' });
    if (agent.locationId !== character.location_id) {
      return reply.status(400).send({ error: 'not_in_location' });
    }
    if (!isAdvancedAgent(agent)) {
      return reply.status(400).send({ error: 'not_advanced' });
    }
    const offers = agentTradeOffers(app.db, agent, app.gameData.items.items).map((offer) => {
      const item = app.gameData.items.items.find((entry) => entry.id === offer.itemId);
      return {
        itemId: offer.itemId,
        nameKey: item?.nameKey ?? `item.${offer.itemId}.name`,
        ...(item?.iconImage ? { iconImage: item.iconImage } : {}),
        type: item?.type ?? 'misc',
        price: offer.price,
        qty: offer.qty,
        canBuy: character.money >= offer.price && offer.qty > 0,
      };
    });
    return {
      agentId: agent.id,
      nameKey: agent.nameKey,
      level: agent.level,
      advancedFrom: ADVANCED_LEVEL,
      offers,
    };
  });

  app.post<{ Params: { id: string }; Body: unknown }>(
    '/api/agents/:id/trade/buy',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const agent = getAgent(app.db, Number(req.params.id));
      if (!agent || agent.deadAt) return reply.status(404).send({ error: 'not_found' });
      if (agent.locationId !== character.location_id) {
        return reply.status(400).send({ error: 'not_in_location' });
      }
      if (!isAdvancedAgent(agent)) {
        return reply.status(400).send({ error: 'not_advanced' });
      }
      const body = (req.body ?? {}) as { itemId?: unknown };
      const itemId = typeof body.itemId === 'string' ? body.itemId : '';
      const offer = agentTradeOffers(app.db, agent, app.gameData.items.items).find(
        (entry) => entry.itemId === itemId,
      );
      if (!offer || offer.qty <= 0) return reply.status(404).send({ error: 'not_found' });
      if (character.money < offer.price) {
        return reply.status(400).send({ error: 'not_enough_money' });
      }
      const item = app.gameData.items.items.find((entry) => entry.id === itemId)!;
      const fit = canFitEntries(app.db, [{ itemId, qty: 1 }], app.gameData.items.items);
      if (!fit.ok) return reply.status(400).send({ error: fit.error });
      const sold = app.db.transaction(() => {
        const fresh = getAgent(app.db, agent.id);
        if (!fresh || fresh.deadAt) return false;
        if (takeAgentItem(app.db, agent.id, itemId, 1) <= 0) return false;
        updateCharacter(app.db, { id: character.id, money: character.money - offer.price });
        addItem(
          app.db,
          itemId,
          1,
          null,
          app.gameData.quests.quests,
          item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack',
        );
        fresh.wealth += offer.price;
        saveAgent(app.db, fresh);
        return true;
      })();
      if (!sold) return reply.status(409).send({ error: 'out_of_stock' });
      return {
        character: getCharacter(app.db),
        inventory: getInventory(app.db),
        itemId,
        price: offer.price,
      };
    },
  );
}
