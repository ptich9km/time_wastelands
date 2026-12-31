// v0.6: enlistment-office missions — list, apply, next room and abort.
// The client never resolves a mission: the server starts a normal battle for
// the current room and advances the run inside battle sync.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getActiveBattleForParticipant } from '../db/battle-repo';
import {
  acceptMission,
  canAcceptMission,
  failMissionRun,
  getActiveMissionRun,
  getLatestMissionRun,
  getMission,
  getMissionCompletions,
  getMissionCooldownUntil,
  missionMoneyReward,
  missionXpReward,
} from '../game/entities/mission';
import { startBattle, type StartBattleError } from '../game/battle/service';
import { missionRoomMobIds } from '../game/battle/mission-random';
import { syncMilitaryRanks } from '../game/entities/military';
import type { Lang } from '../i18n';
import type { Mission } from '../schemas/missions';
import { getMissionTokens } from '../game/entities/mission-currency';
import { buyMissionStoreOffer, missionStoreOffers } from '../game/entities/mission-store';
import {
  buyOfficeBlueprint,
  listOfficeBlueprints,
  officeBlueprintPool,
  officeBlueprintTier,
} from '../game/entities/office-blueprints';

function resolveLang(body: unknown, query: unknown): Lang {
  const fromBody = (body as { lang?: unknown } | undefined)?.lang;
  const fromQuery = (query as { lang?: unknown } | undefined)?.lang;
  return (fromBody ?? fromQuery) === 'en' ? 'en' : 'ru';
}

function serializeItemEntry(
  app: FastifyInstance,
  entry: { itemId: string; qty: number },
) {
  const item = app.gameData.items.items.find((row) => row.id === entry.itemId);
  return {
    ...entry,
    nameKey: item?.nameKey ?? `item.${entry.itemId}.name`,
    ...(item?.icon ? { icon: item.icon } : {}),
    ...(item?.iconImage ? { iconImage: item.iconImage } : {}),
  };
}

/** Display shape: no mobs, no internal ids beyond what the screen needs. */
function serializeMission(
  app: FastifyInstance,
  mission: Mission,
  completions: Map<string, number>,
  character: NonNullable<ReturnType<typeof getCharacter>>,
  militaryRank: number,
) {
  const check = canAcceptMission(app.db, character, mission, militaryRank);
  const cooldownUntil = getMissionCooldownUntil(app.db, mission.id);
  return {
    id: mission.id,
    nameKey: mission.nameKey,
    descriptionKey: mission.descriptionKey,
    officeLocationId: mission.officeLocationId,
    battleLocationId: mission.battleLocationId,
    factionId: mission.factionId,
    minLevel: mission.minLevel,
    maxLevel: mission.maxLevel,
    ...(mission.profession ? { profession: mission.profession } : {}),
    minRank: mission.minRank,
    fee: mission.fee,
    roomsCount: mission.rooms.length,
    roomNameKeys: mission.rooms.map((room) => room.nameKey),
    // v1.36: lower-band missions become level-appropriate via mob scaling.
    ...(character.level > mission.maxLevel
      ? { scaledToLevel: Math.min(22, Math.floor(character.level)) }
      : {}),
    kit: mission.kit.map((entry) => serializeItemEntry(app, entry)),
    objective: mission.objective
      ? {
          type: mission.objective.type,
          ...(mission.objective.rounds !== undefined
            ? { rounds: mission.objective.rounds }
            : {}),
        }
      : { type: 'eliminate' },
    rewards: {
      ...mission.rewards,
      money: missionMoneyReward(mission, character.level),
      xp: missionXpReward(mission, character.level),
      // v1.45: restore authored mission rewards in full (no smart-loot rotation).
      items: mission.rewards.items.map((entry) => serializeItemEntry(app, entry)),
    },
    completions: completions.get(mission.id) ?? 0,
    cooldownUntil,
    canAccept: check.ok,
    ...(check.ok ? {} : { reason: check.error }),
  };
}

function serializeBlueprint(
  app: FastifyInstance,
  offer: ReturnType<typeof listOfficeBlueprints>[number],
) {
  const item = app.gameData.items.items.find((entry) => entry.id === offer.itemId);
  const recipeId = item && 'recipeId' in item && typeof item.recipeId === 'string'
    ? item.recipeId
    : undefined;
  const recipe = recipeId
    ? app.gameData.recipes.recipes.find((entry) => entry.id === recipeId)
    : undefined;
  const outputItem = recipe
    ? app.gameData.items.items.find((entry) => entry.id === recipe.output.itemId)
    : undefined;
  const outputRequirements = outputItem && 'requirements' in outputItem
    ? outputItem.requirements
    : recipe?.requirements;
  const requiredLevel = outputRequirements?.level
    ?? (item && 'requirements' in item ? item.requirements.level : undefined)
    ?? (item && 'level' in item && typeof item.level === 'number' ? item.level : 1);
  const materials = (recipe?.inputs ?? []).map((input) => {
    const material = app.gameData.items.items.find((entry) => entry.id === input.itemId);
    return {
      itemId: input.itemId,
      qty: input.qty,
      nameKey: material?.nameKey ?? `item.${input.itemId}.name`,
    };
  });
  let output: Record<string, unknown> | undefined;
  if (outputItem) {
    output = {
      itemId: outputItem.id,
      nameKey: outputItem.nameKey,
      // v1.99.5: the blueprint tooltip explains what the crafted item does.
      ...(outputItem.descriptionKey ? { descriptionKey: outputItem.descriptionKey } : {}),
      type: outputItem.type,
      ...('requirements' in outputItem ? { requirements: outputItem.requirements } : {}),
      requiredLevel: outputRequirements?.level ?? null,
    };
    if (outputItem.type === 'weapon') {
      Object.assign(output, {
        weaponCategory: outputItem.weaponCategory,
        ammoType: outputItem.ammoType ?? null,
        damage: outputItem.damage,
        burst: outputItem.burst,
        pellets: outputItem.pellets ?? 1,
        range: outputItem.range,
        apCost: outputItem.apCost,
        tags: outputItem.tags,
      });
    } else if (outputItem.type === 'armor') {
      Object.assign(output, {
        armor: outputItem.armor,
        energyArmor: outputItem.energyArmor,
        radiationProtection: outputItem.radiationProtection,
        armorLevel: outputItem.level,
        slot: outputItem.slot,
      });
    } else if (outputItem.type === 'backpack') {
      Object.assign(output, { backpack: outputItem.backpack, level: outputItem.level });
    }
  }
  return {
    id: offer.id,
    itemId: offer.itemId,
    nameKey: item?.nameKey ?? `item.${offer.itemId}.name`,
    tier: officeBlueprintTier(app.gameData, offer.itemId),
    requiredLevel,
    materials,
    ...(output ? { output } : {}),
    priceMoney: offer.priceMoney,
    priceTokens: offer.priceTokens,
    expiresAt: offer.expiresAt,
    ...(item?.icon ? { icon: item.icon } : {}),
    ...(item?.iconImage ? { iconImage: item.iconImage } : {}),
  };
}

export async function missionRoutes(app: FastifyInstance): Promise<void> {
  const missions = app.gameData.missions?.missions ?? [];

  app.get('/api/missions', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const completions = getMissionCompletions(app.db);
    const military = syncMilitaryRanks(
      app.db,
      app.gameData.militaryRanks?.ranks ?? [],
    );
    const militaryRank = military.rank?.rank ?? 0;
    const officeLocationId =
      missions.find((mission) => mission.officeLocationId === character.location_id)
        ?.officeLocationId ?? null;
    return {
      officeLocationId,
      missions: missions.map((mission) =>
        serializeMission(app, mission, completions, character, militaryRank),
      ),
      military,
      tokens: getMissionTokens(app.db),
      money: character.money,
      blueprints: officeLocationId
        ? listOfficeBlueprints(app.db, app.gameData, officeLocationId).map((offer) =>
            serializeBlueprint(app, offer),
          )
        : [],
      blueprintPoolSize: officeBlueprintPool(app.gameData).length,
      store: missionStoreOffers(app.gameData).map((offer) => {
        const item = app.gameData.items.items.find((entry) => entry.id === offer.itemId);
        return {
          ...offer,
          nameKey: item?.nameKey ?? `item.${offer.itemId}.name`,
          ...(item?.descriptionKey ? { descriptionKey: item.descriptionKey } : {}),
          ...(item?.icon ? { icon: item.icon } : {}),
          ...(item?.iconImage ? { iconImage: item.iconImage } : {}),
        };
      }),
      run: getActiveMissionRun(app.db),
      latestRun: getLatestMissionRun(app.db),
    };
  });

  app.post<{ Body: unknown }>('/api/missions/store/buy', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { offerId?: unknown };
    const offerId = typeof body.offerId === 'string' ? body.offerId : '';
    const result = buyMissionStoreOffer(app.db, app.gameData, offerId);
    if (!result.ok) return reply.status(400).send({ error: result.error });
    return {
      itemId: result.offer.itemId,
      qty: result.offer.qty,
      tokens: result.tokens,
      character: getCharacter(app.db),
    };
  });

  app.post<{ Body: unknown }>('/api/missions/blueprints/buy', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { offerId?: unknown };
    const offerId = typeof body.offerId === 'number' ? body.offerId : Number(body.offerId);
    if (!Number.isInteger(offerId) || offerId < 1) {
      return reply.status(400).send({ error: 'not_found' });
    }
    const result = buyOfficeBlueprint(app.db, app.gameData, offerId);
    if (!result.ok) return reply.status(400).send({ error: result.error });
    return {
      itemId: result.offer.itemId,
      money: result.money,
      tokens: result.tokens,
      character: getCharacter(app.db),
    };
  });

  app.post<{ Body: unknown }>('/api/missions/accept', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { missionId?: unknown };
    const missionId = typeof body.missionId === 'string' ? body.missionId : '';
    const mission = getMission(missionId, missions);
    if (!mission) return reply.status(404).send({ error: 'not_found' });

    const military = syncMilitaryRanks(
      app.db,
      app.gameData.militaryRanks?.ranks ?? [],
    );
    const militaryRank = military.rank?.rank ?? 0;
    const result = acceptMission(
      app.db,
      character,
      mission,
      militaryRank,
      app.gameData.items.items,
    );
    if (!result.ok) {
      const status = result.error === 'not_found' ? 404 : 400;
      return reply.status(status).send({ error: result.error });
    }
    const completions = getMissionCompletions(app.db);
    return {
      run: result.run,
      mission: serializeMission(
        app,
        mission,
        completions,
        getCharacter(app.db)!,
        militaryRank,
      ),
    };
  });

  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/missions/next',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const run = getActiveMissionRun(app.db);
      if (!run) return reply.status(400).send({ error: 'no_active_run' });
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(400).send({ error: 'active_battle' });
      }
      const mission = getMission(run.missionId, missions);
      if (!mission) return reply.status(400).send({ error: 'not_found' });
      // The squad applies and returns to its own office; a room battle never
      // moves the character, so a different location cannot continue the run.
      if (character.location_id !== mission.officeLocationId) {
        return reply.status(400).send({ error: 'not_in_location' });
      }
      const room = mission.rooms[run.currentRoom];
      if (!room) return reply.status(400).send({ error: 'not_found' });

      const lang = resolveLang(req.body, req.query);
      const started = startBattle({
        db: app.db,
        gameData: app.gameData,
        character,
        mobIds: missionRoomMobIds({
          gameData: app.gameData,
          mission,
          runId: run.id,
          roomIndex: run.currentRoom,
        }),
        lang,
        maxMobs: 5,
        requireWeapon: true,
        mission: {
          id: mission.id,
          runId: run.id,
          room: run.currentRoom,
          locationId: mission.battleLocationId,
        },
      });
      if (!started.ok) {
        return reply.status(400).send({ error: started.error as StartBattleError });
      }
      return { run, room: { nameKey: room.nameKey }, battle: started.state };
    },
  );

  app.post('/api/missions/exit', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const run = getActiveMissionRun(app.db);
    if (!run) return reply.status(400).send({ error: 'no_active_run' });
    // Leaving the battlefield itself is not allowed; only between rooms.
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(400).send({ error: 'active_battle' });
    }
    failMissionRun(app.db, run.id);
    return { character: getCharacter(app.db) };
  });
}
