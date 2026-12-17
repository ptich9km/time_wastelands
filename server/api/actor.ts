// v0.5: player-initiated attack on a generated location actor.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { buildBattleState, FIELD_MAP_SIZE } from '../game/battle/start';
import { createBattle, getActiveBattleForParticipant } from '../db/battle-repo';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getActor, actorToMob, rollActorHelpers } from '../game/entities/location-actor';
import { getActiveMissionRun } from '../game/entities/mission';
import {
  applyFactionSupport,
  resolveFactionSupport,
} from '../game/entities/faction-support';
import type { Lang } from '../i18n';
import { isSafeZoneLocation } from '../game/world/safe-zone';
import { getInventory } from '../db/inventory-repo';
import { addItem } from '../db/inventory-repo';
import { updateCharacter } from '../db/character-repo';
import { canFitEntries } from '../game/items/capacity';
import {
  actorNearbyRole,
  actorTradeMode,
} from '../game/world/nearby-roles';
import {
  actorTradeOffers,
  consumeActorTradeOffer,
  playerResourceSellItems,
  sellResourceToMiner,
  serializeTradeOffer,
} from '../game/world/nearby-trade';

export async function actorRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { id: string }; Body: unknown; Querystring: { lang?: string } }>(
    '/api/actors/:id/attack',
    async (req, reply) => {
      const actorId = Number(req.params.id);
      if (!Number.isInteger(actorId) || actorId <= 0) {
        return reply.status(404).send({ error: 'not_found' });
      }
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const actor = getActor(app.db, actorId);
      if (!actor || actor.status !== 'alive') {
        return reply.status(404).send({ error: 'not_found' });
      }
      if (actor.locationId !== character.location_id) {
        return reply.status(400).send({ error: 'not_in_location' });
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
      // v0.6: a faction victim can call same-faction mates into the fight.
      const group = [actor, ...rollActorHelpers(app.db, actor)];
      const battle = buildBattleState(
        app.db,
        app.gameData.world,
        character,
        group.map((entry) => actorToMob(entry, app.gameData.items.items)),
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
      const support = resolveFactionSupport(app.db, character, {
        locationId: actor.locationId,
        attackerFactionId: actor.factionId === 'neutral' ? null : actor.factionId,
      });
      if (support) applyFactionSupport(battle, support, lang);
      // Reputation is settled by service.ts after a victory, not on start.
      if (actor.factionId !== 'neutral') battle.context.factionVictimId = actor.factionId;
      // v0.89: corsairs are city criminals; defeating them lowers city crime.
      const actorLocation = app.gameData.world.locations.find(
        (entry) => entry.id === actor.locationId,
      );
      if (actor.archetype === 'corsair' && actorLocation?.type === 'city') {
        battle.context.crimeCityId = actor.locationId;
      }
      createBattle(app.db, battle);
      return reply.status(201).send({
        battleId: battle.id,
        factionId: actor.factionId,
      });
    },
  );

  // v0.95: nearby actors with a trade role. Traders sell ammo and medicine,
  // miners sell resources and buy resource stacks at a good price.
  app.get<{ Params: { id: string } }>('/api/actors/:id/trade', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const actor = getActor(app.db, Number(req.params.id));
    if (!actor || actor.status !== 'alive') {
      return reply.status(404).send({ error: 'not_found' });
    }
    if (actor.locationId !== character.location_id) {
      return reply.status(400).send({ error: 'not_in_location' });
    }
    const mode = actorTradeMode(actor);
    if (!mode) return reply.status(400).send({ error: 'not_trader' });
    const items = app.gameData.items.items;
    const offers = actorTradeOffers(app.db, actor, items).map((offer) =>
      serializeTradeOffer(
        items.find((entry) => entry.id === offer.itemId),
        offer.itemId,
        offer,
        character.money,
      ),
    );
    return {
      actorId: actor.id,
      nameKey: actor.nameKey,
      level: actor.level,
      role: actorNearbyRole(actor),
      mode,
      offers,
      sellItems: mode === 'miner' ? playerResourceSellItems(app.db, app.gameData) : [],
    };
  });

  app.post<{ Params: { id: string }; Body: unknown }>(
    '/api/actors/:id/trade/buy',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const actor = getActor(app.db, Number(req.params.id));
      if (!actor || actor.status !== 'alive') {
        return reply.status(404).send({ error: 'not_found' });
      }
      if (actor.locationId !== character.location_id) {
        return reply.status(400).send({ error: 'not_in_location' });
      }
      const mode = actorTradeMode(actor);
      if (!mode) return reply.status(400).send({ error: 'not_trader' });
      const body = (req.body ?? {}) as { itemId?: unknown };
      const itemId = typeof body.itemId === 'string' ? body.itemId : '';
      const items = app.gameData.items.items;
      const offer = actorTradeOffers(app.db, actor, items).find(
        (entry) => entry.itemId === itemId,
      );
      if (!offer || offer.qty <= 0) {
        return reply.status(404).send({ error: 'not_found' });
      }
      if (character.money < offer.price) {
        return reply.status(400).send({ error: 'not_enough_money' });
      }
      const item = items.find((entry) => entry.id === itemId);
      if (!item) return reply.status(404).send({ error: 'not_found' });
      const fit = canFitEntries(app.db, [{ itemId, qty: 1 }], items);
      if (!fit.ok) return reply.status(400).send({ error: fit.error });
      const sold = app.db.transaction(() => {
        if (!consumeActorTradeOffer(app.db, actor, itemId)) return false;
        updateCharacter(app.db, {
          id: character.id,
          money: character.money - offer.price,
        });
        addItem(
          app.db,
          itemId,
          1,
          null,
          app.gameData.quests.quests,
          item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack',
        );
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

  app.post<{ Params: { id: string }; Body: unknown }>(
    '/api/actors/:id/trade/sell',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const actor = getActor(app.db, Number(req.params.id));
      if (!actor || actor.status !== 'alive') {
        return reply.status(404).send({ error: 'not_found' });
      }
      if (actor.locationId !== character.location_id) {
        return reply.status(400).send({ error: 'not_in_location' });
      }
      if (actorTradeMode(actor) !== 'miner') {
        return reply.status(400).send({ error: 'not_miner' });
      }
      const body = (req.body ?? {}) as { inventoryId?: unknown; qty?: unknown };
      const inventoryId = Number(body.inventoryId);
      const qty = body.qty === undefined ? 1 : Number(body.qty);
      if (!Number.isInteger(inventoryId) || inventoryId <= 0) {
        return reply.status(400).send({ error: 'not_found' });
      }
      const result = sellResourceToMiner(app.db, app.gameData, inventoryId, qty);
      if (!result.ok) {
        const status = result.error === 'no_character' ? 404 : 400;
        return reply.status(status).send({ error: result.error });
      }
      return result;
    },
  );
}
