// v0.5: attacking a faction patrol met on the road. The battle is a normal
// battle against a faction patrol mob; reputation is settled immediately.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { updateCharacter } from '../db/character-repo';
import {
  REPUTATION_MAX,
  addGuildMembership,
  getGuildMembershipIds,
  getMembership,
  isGuildMember,
  setMembership,
} from '../db/faction-repo';
import { buildBattleState, FIELD_MAP_SIZE } from '../game/battle/start';
import { createBattle, getActiveBattleForParticipant } from '../db/battle-repo';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getActiveMissionRun } from '../game/entities/mission';
import {
  FACTIONS,
  GUILD_JOIN_COST,
  findRoadEncounterNpc,
  getFaction,
  getFactionStates,
  getPatrolMob,
} from '../game/entities/faction';
import { getCharacterQuestStatus, onJoinFaction } from '../game/entities/quest';
import { addItem, getInventory } from '../db/inventory-repo';
import { canFitEntries } from '../game/items/capacity';
import {
  getFrontTokens,
  getHeat,
  heatPackSize,
  spendFrontTokens,
} from '../game/entities/faction-front';
import type { Lang } from '../i18n';
import { isSafeZoneLocation } from '../game/world/safe-zone';

function blueprintMaterials(app: FastifyInstance, recipeId: string) {
  const recipe = app.gameData.recipes.recipes.find((row) => row.id === recipeId);
  if (!recipe) return [];
  return recipe.inputs.map((input) => {
    const material = app.gameData.items.items.find((item) => item.id === input.itemId);
    return {
      itemId: input.itemId,
      qty: input.qty,
      nameKey: material?.nameKey ?? `item.${input.itemId}.name`,
    };
  });
}

/**
 * v0.32: faction blueprints the character could buy. Every offer carries the
 * reason it is locked so the screen never shows a dead button without a text.
 */
function serializeBlueprints(app: FastifyInstance): unknown[] {
  const character = getCharacter(app.db);
  if (!character) return [];
  const tokens = getFrontTokens(app.db);
  const membership = getMembership(app.db);
  const reputation = new Map(
    getFactionStates(app.db).map((faction) => [faction.id, faction.reputation]),
  );
  return (app.gameData.factionBlueprints?.offers ?? []).map((offer) => {
    const faction = getFaction(offer.factionId);
    const scroll = app.gameData.items.items.find((item) => item.id === offer.itemId);
    const outputId = offer.weaponId ?? offer.armorId ?? '';
    const output = app.gameData.items.items.find((item) => item.id === outputId);
    const requirements = output && 'requirements' in output ? output.requirements : undefined;
    const owned = tokens[offer.factionId] ?? 0;
    const standing = reputation.get(offer.factionId) ?? 0;
    const atBase = Boolean(faction && character.location_id === faction.baseLocationId);

    let reason: string | undefined;
    if (!atBase) reason = 'not_at_base';
    else if (membership !== offer.factionId) reason = 'not_member';
    else if (standing < offer.reputation) reason = 'reputation';
    else if (owned < offer.tokenPrice) reason = 'front_tokens';

    const base = {
      factionId: offer.factionId,
      itemId: offer.itemId,
      recipeId: offer.recipeId,
      ...(offer.weaponId ? { weaponId: offer.weaponId } : {}),
      ...(offer.armorId ? { armorId: offer.armorId } : {}),
      tier: offer.tier,
      tokenPrice: offer.tokenPrice,
      reputation: offer.reputation,
      nameKey: scroll?.nameKey ?? `item.${offer.itemId}.name`,
      weaponNameKey: output?.nameKey ?? `item.${outputId}.name`,
      outputNameKey: output?.nameKey ?? `item.${outputId}.name`,
      type: output?.type ?? null,
      ...(requirements ? { requirements } : {}),
      requiredLevel: requirements?.level ?? offer.tier,
      materials: blueprintMaterials(app, offer.recipeId),
      ...(scroll?.iconImage ? { iconImage: scroll.iconImage } : {}),
      ...(output?.iconImage ? { weaponIconImage: output.iconImage } : {}),
      ...(output?.iconImage ? { outputIconImage: output.iconImage } : {}),
      ownedTokens: owned,
      standing,
      atBase,
      canBuy: reason === undefined,
      ...(reason ? { reason } : {}),
    };
    if (output?.type === 'weapon') {
      return {
        ...base,
        weaponCategory: output.weaponCategory,
        ammoType: output.ammoType ?? null,
        damage: output.damage,
        burst: output.burst,
        pellets: output.pellets ?? 1,
        range: output.range,
        apCost: output.apCost,
        tags: output.tags,
      };
    }
    if (output?.type === 'armor') {
      return {
        ...base,
        armor: output.armor,
        energyArmor: output.energyArmor,
        radiationProtection: output.radiationProtection,
        armorLevel: output.level,
        slot: output.slot,
        tags: output.tags,
      };
    }
    return base;
  });
}

export async function factionRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/faction', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    return {
      membership: getMembership(app.db),
      guildMemberships: getGuildMembershipIds(app.db),
      guildJoinCost: GUILD_JOIN_COST,
      factions: getFactionStates(app.db),
      reputationMax: REPUTATION_MAX,
      // v0.31: front tokens are earned by killing the faction's enemy; heat is
      // how hard that faction hunts the character.
      frontTokens: getFrontTokens(app.db),
      heat: getHeat(app.db),
      blueprints: serializeBlueprints(app),
      available: FACTIONS.map((faction) => ({
        id: faction.id,
        kind: faction.kind,
        nameKey: faction.nameKey,
        icon: faction.icon,
        allyId: faction.allyId,
        defaultWeaponId: faction.defaultWeaponId,
        starterWeaponId: faction.starterWeaponId,
        baseLocationId: faction.baseLocationId,
        joinQuestId: faction.joinQuestId,
        shopId: faction.shopId ?? null,
      })),
    };
  });

  app.post<{ Body: unknown }>('/api/faction/join', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { factionId?: unknown };
    const factionId = typeof body.factionId === 'string' ? body.factionId : '';
    const faction = getFaction(factionId);
    if (!faction) return reply.status(400).send({ error: 'unknown_faction' });
    if (faction.kind === 'guild') {
      if (isGuildMember(app.db, factionId)) {
        return reply.status(400).send({ error: 'guild_already_member' });
      }
      if (character.money < GUILD_JOIN_COST) {
        return reply.status(400).send({ error: 'not_enough_money' });
      }
      app.db.transaction(() => {
        addGuildMembership(app.db, factionId);
        updateCharacter(app.db, {
          id: character.id,
          money: character.money - GUILD_JOIN_COST,
        });
      })();
      return {
        character: getCharacter(app.db),
        factions: getFactionStates(app.db),
        membership: getMembership(app.db),
        guildMemberships: getGuildMembershipIds(app.db),
        guildJoinCost: GUILD_JOIN_COST,
        reputationMax: REPUTATION_MAX,
      };
    }
    if (getMembership(app.db)) return reply.status(400).send({ error: 'already_member' });
    if (character.location_id !== faction.baseLocationId) {
      return reply.status(400).send({ error: 'not_at_base' });
    }
    if (getCharacterQuestStatus(app.db, faction.joinQuestId) !== 'turned_in') {
      return reply.status(400).send({ error: 'join_quest' });
    }
    setMembership(app.db, factionId);
    onJoinFaction(app.db, factionId, app.gameData.quests.quests);
    return {
      character: getCharacter(app.db),
      factions: getFactionStates(app.db),
      membership: factionId,
      reputationMax: REPUTATION_MAX,
    };
  });

  app.post('/api/faction/leave', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    setMembership(app.db, null);
    return {
      character: getCharacter(app.db),
      factions: getFactionStates(app.db),
      membership: null,
      reputationMax: REPUTATION_MAX,
    };
  });

  // v0.32: buy a one-use faction blueprint for front tokens.
  app.post<{ Body: unknown }>('/api/faction/blueprints/buy', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { itemId?: unknown };
    const itemId = typeof body.itemId === 'string' ? body.itemId : '';
    const offer = (app.gameData.factionBlueprints?.offers ?? []).find(
      (entry) => entry.itemId === itemId,
    );
    if (!offer) return reply.status(404).send({ error: 'not_found' });

    const faction = getFaction(offer.factionId);
    if (!faction) return reply.status(404).send({ error: 'not_found' });
    if (character.location_id !== faction.baseLocationId) {
      return reply.status(400).send({ error: 'not_at_base' });
    }
    if (getMembership(app.db) !== offer.factionId) {
      return reply.status(400).send({ error: 'not_member' });
    }
    const standing =
      getFactionStates(app.db).find((entry) => entry.id === offer.factionId)?.reputation ?? 0;
    if (standing < offer.reputation) {
      return reply.status(400).send({ error: 'reputation' });
    }
    const owned = getFrontTokens(app.db)[offer.factionId] ?? 0;
    if (owned < offer.tokenPrice) {
      return reply.status(400).send({ error: 'front_tokens' });
    }
    const fit = canFitEntries(app.db, [{ itemId, qty: 1 }], app.gameData.items.items);
    if (!fit.ok) return reply.status(400).send({ error: fit.error });

    const spent = spendFrontTokens(app.db, offer.factionId, offer.tokenPrice);
    if (!spent) return reply.status(400).send({ error: 'front_tokens' });
    addItem(app.db, itemId, 1, null, [], false);

    return {
      itemId,
      frontTokens: getFrontTokens(app.db),
      inventory: getInventory(app.db),
      character: getCharacter(app.db),
      blueprints: serializeBlueprints(app),
    };
  });
  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/faction/attack',
    async (req, reply) => {
      const body = (req.body ?? {}) as { npcId?: unknown; lang?: unknown };
      const npcId = typeof body.npcId === 'string' ? body.npcId : '';
      const entry = findRoadEncounterNpc(npcId);
      if (!entry) return reply.status(404).send({ error: 'not_found' });

      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      if (isSafeZoneLocation(app.gameData, character.location_id)) {
        return reply.status(400).send({ error: 'safe_zone' });
      }
      if (getActiveMissionRun(app.db)) {
        return reply.status(400).send({ error: 'active_mission_run' });
      }
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }

      // v0.35: the patrol matches the zone the character stands in.
      const location = app.gameData.world.locations.find(
        (row) => row.id === character.location_id,
      );
      const patrolLevel = location
        ? Math.max(1, Math.min(22, location.levelRange[1]))
        : undefined;
      const mob = getPatrolMob(entry.npc.mobId, patrolLevel);
      if (!mob) return reply.status(404).send({ error: 'not_found' });

      const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
      // v0.31: the harder the faction is hunting the character, the bigger the
      // patrol that answers the fight.
      const pack = heatPackSize(getHeat(app.db)[entry.faction.id] ?? 0);
      const patrol = Array.from({ length: pack }, () => mob);
      const battle = buildBattleState(
        app.db,
        app.gameData.world,
        character,
        patrol,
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
      // Reputation is settled by service.ts after a victory, not on start.
      battle.context.factionVictimId = entry.faction.id;
      if (patrolLevel !== undefined) battle.context.patrolLevel = patrolLevel;
      createBattle(app.db, battle);
      return reply.status(201).send({
        battleId: battle.id,
        factionId: entry.faction.id,
      });
    },
  );
}
