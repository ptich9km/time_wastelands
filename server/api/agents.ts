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
  agentBattlePack,
  agentOffersForMode,
  agentToMob,
  ensureAgentTraderStock,
} from '../game/world/agents';
import { getHostHeat } from '../game/world/agent-heat';
import { getAgentMetrics } from '../game/world/agent-metrics';
import { getActiveBountyForAgent } from '../game/world/agent-bounty';
import { agentNearbyRole, agentTradeMode } from '../game/world/nearby-roles';
import {
  playerResourceSellItems,
  sellResourceToMiner,
  serializeTradeOffer,
} from '../game/world/nearby-trade';
import { addItem, getInventory } from '../db/inventory-repo';
import { takeAgentItem } from '../db/agent-item-repo';
import { canFitEntries } from '../game/items/capacity';
import { updateCharacter } from '../db/character-repo';
import type { Lang } from '../i18n';
import { isSafeZoneLocation } from '../game/world/safe-zone';
import { isAgentOutlaw } from '../game/entities/outlaw';

export async function agentRoutes(app: FastifyInstance): Promise<void> {
  // v1.19: pressure telemetry for the chronicle / debug clients.
  app.get('/api/agents/metrics', async () => {
    const character = getCharacter(app.db);
    return getAgentMetrics(app.db, app.gameData, {
      now: Date.now(),
      characterId: character?.id,
    });
  });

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
      const heat = getHostHeat(app.db, character.id).value;
      const pack = agentBattlePack(app.db, agent, heat);
      const battle = buildBattleState(
        app.db,
        app.gameData.world,
        character,
        pack.map((entry) => agentToMob(entry, app.gameData.items.items)),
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
      const bounty = getActiveBountyForAgent(app.db, character.id, agent.id);
      return reply.status(201).send({
        battleId: battle.id,
        agentId: agent.id,
        factionId: agent.factionId,
        outlaw,
        allyIds: pack.slice(1).map((entry) => entry.id),
        bounty: Boolean(bounty),
      });
    },
  );

  // v0.34: advanced agents trade — real stock at double the base price.
  // v0.95: trader-role agents sell ammo/medicine, miners trade resources at a
  // good price and buy resource stacks from the character.
  app.get<{ Params: { id: string } }>('/api/agents/:id/trade', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const agent = getAgent(app.db, Number(req.params.id));
    if (!agent || agent.deadAt) return reply.status(404).send({ error: 'not_found' });
    if (agent.locationId !== character.location_id) {
      return reply.status(400).send({ error: 'not_in_location' });
    }
    const mode = agentTradeMode(agent);
    if (!mode) {
      return reply.status(400).send({ error: 'not_advanced' });
    }
    if (mode === 'trader') {
      ensureAgentTraderStock(app.db, agent, app.gameData.items.items);
    }
    const items = app.gameData.items.items;
    const offers = agentOffersForMode(app.db, agent, items, mode).map((offer) =>
      serializeTradeOffer(
        items.find((entry) => entry.id === offer.itemId),
        offer.itemId,
        offer,
        character.money,
      ),
    );
    return {
      agentId: agent.id,
      nameKey: agent.nameKey,
      level: agent.level,
      role: agentNearbyRole(agent),
      mode,
      advancedFrom: ADVANCED_LEVEL,
      offers,
      sellItems: mode === 'miner' ? playerResourceSellItems(app.db, app.gameData) : [],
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
      const mode = agentTradeMode(agent);
      if (!mode) {
        return reply.status(400).send({ error: 'not_advanced' });
      }
      if (mode === 'trader') {
        ensureAgentTraderStock(app.db, agent, app.gameData.items.items);
      }
      const body = (req.body ?? {}) as { itemId?: unknown };
      const itemId = typeof body.itemId === 'string' ? body.itemId : '';
      const offer = agentOffersForMode(
        app.db,
        agent,
        app.gameData.items.items,
        mode,
      ).find((entry) => entry.itemId === itemId);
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

  // v0.95: miners buy resource stacks from the player at a good price.
  app.post<{ Params: { id: string }; Body: unknown }>(
    '/api/agents/:id/trade/sell',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const agent = getAgent(app.db, Number(req.params.id));
      if (!agent || agent.deadAt) return reply.status(404).send({ error: 'not_found' });
      if (agent.locationId !== character.location_id) {
        return reply.status(400).send({ error: 'not_in_location' });
      }
      if (agentTradeMode(agent) !== 'miner') {
        return reply.status(400).send({ error: 'not_miner' });
      }
      const body = (req.body ?? {}) as { inventoryId?: unknown; qty?: unknown };
      const inventoryId = Number(body.inventoryId);
      const qty = body.qty === undefined ? 1 : Number(body.qty);
      if (!Number.isInteger(inventoryId) || inventoryId <= 0) {
        return reply.status(400).send({ error: 'not_found' });
      }
      const result = sellResourceToMiner(
        app.db,
        app.gameData,
        inventoryId,
        qty,
      );
      if (!result.ok) {
        const status = result.error === 'no_character' ? 404 : 400;
        return reply.status(status).send({ error: result.error });
      }
      return result;
    },
  );
}
