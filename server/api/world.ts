// Stage 3: world map, location screen and travel REST API.

import type { FastifyInstance } from 'fastify';
import type { WorldFile, Location } from '../schemas/world';
import { getCharacter, type Character } from '../game/entities/character';
import { updateCharacter } from '../db/character-repo';
import { listPresentCharacters } from '../db/presence-repo';
import {
  getVisibleLocations,
  getVisitedLocations,
  getWorldState,
  markVisited,
  openNeighbors,
} from '../db/world-repo';
import { recordCharacterVisit } from '../db/player-stats-repo';
import { canTravel } from '../game/world/travel';
import { getActiveRun } from '../game/entities/dungeon';
import { getActiveMissionRun } from '../game/entities/mission';
import { getCharacterProfessionBonuses } from '../game/entities/profession';
import { rollEncounter, type EncounterRoll } from '../game/world/spawn';
import { getWorldEvent } from '../game/world/events';
import { ensureLocationPois } from '../game/world/poi';
import {
  forcedRoadEncounter,
  getFaction,
  rollRoadEncounter,
} from '../game/entities/faction';
import { getHeat } from '../game/entities/faction-front';
import {
  agentBattlePack,
  agentToMob,
  ensureAgentTick,
  getLocationAgents,
  rollAgentAmbush,
} from '../game/world/agents';
import { getHostHeat, heatAmbushMultiplier } from '../game/world/agent-heat';
import { getActiveBounty, getActiveBountyForAgent, issueGuildBountyIfNeeded } from '../game/world/agent-bounty';
import { recordMetricEvent } from '../game/world/agent-metrics';
import {
  bubbleForLocation,
  ensureStrategyTick,
  getStrategySnapshot,
} from '../game/world/strategy';
import { getLocationStrategy, listLocationStrategies } from '../db/strategy-repo';
import type { LocationStrategy } from '../db/strategy-repo';
import { effectiveControllerId, effectiveLocationControl } from '../game/world/control';
import { getForcedEncounterFactionId } from '../game/economy/contracts';
import {
  applyFactionSupport,
  resolveFactionSupport,
} from '../game/entities/faction-support';
import {
  actorToMob,
  ensureLocationActors,
  getLocationActors,
  materializeLocationControl,
  rollActorAmbush,
  actorAmbushGroup,
} from '../game/entities/location-actor';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { listCaravansAt } from '../game/economy/caravans';
import { listAllActiveCaravans } from '../db/shop-offer-repo';
import { listMineBosses } from '../db/mine-boss-repo';
import { buildBattleState, FIELD_MAP_SIZE } from '../game/battle/start';
import {
  blockadeForLocation,
  getBlockadeStatus,
  markBlockadeSeen,
} from '../game/world/blockades';
import { createBattle, getActiveBattleForParticipant, listActiveBattles, listActiveBattlesInLocation } from '../db/battle-repo';
import { onExplore } from '../game/entities/quest';
import { t, type Lang } from '../i18n';
import { isSafeZoneLocation } from '../game/world/safe-zone';
import {
  buildHostileCityDefenders,
  hostileCityController,
} from '../game/world/hostile-city';
import { isAgentOutlaw, isCharacterOutlaw } from '../game/entities/outlaw';
import { sectorSummaries } from '../game/world/sectors';
import { getCityProsperityView } from '../game/world/city-prosperity';
import {
  actorCanTrade,
  actorNearbyRole,
  agentNearbyRole,
  agentTradeMode,
} from '../game/world/nearby-roles';
import { getEncounterModifiers } from '../game/world/encounter-modifiers';
import { getActiveSiegeRun } from '../db/siege-repo';
import {
  banditMonsterMassFightChance,
  buildTerritoryMassFightMobs,
  territoryMassFightChance,
} from '../game/world/mass-fight';

// Public location shape for the map screen — no description/ambients/art/spawn data.
function toMapLocation(
  app: FastifyInstance,
  loc: Location,
  visible: Set<string>,
  visited: Set<string>,
  battleByLocation: Map<string, ReturnType<typeof listActiveBattles>[number]>,
  strategyByLocation: Map<string, LocationStrategy>,
  pressure: { bossLocationIds: Set<string>; caravanLocationIds: Set<string> } = {
    bossLocationIds: new Set(),
    caravanLocationIds: new Set(),
  },
) {
  // Hidden cells only need enough data to draw fog. Do not leak names,
  // factions, events, services or battle presence for undiscovered locations.
  const sectorId = app.gameData.sectors?.assignments[loc.id] ?? null;
  if (!visible.has(loc.id)) {
    return {
      id: loc.id,
      coords: loc.coords,
      sectorId,
      isVisible: false,
      isVisited: visited.has(loc.id),
    };
  }
  const faction = loc.controllingFaction ? getFaction(loc.controllingFaction) : null;
  const strategy = strategyByLocation.get(loc.id);
  const activeControllerId = strategy
    ? strategy.controllerId
    : loc.controllingFaction ?? null;
  const activeFaction = activeControllerId ? getFaction(activeControllerId) : null;
  const activeEvent = getWorldEvent(app.gameData.worldEvents, loc);
  const battle = battleByLocation.get(loc.id);
  const contracts = app.gameData.contracts?.contracts ?? [];
  const hasDungeon = app.gameData.dungeons.dungeons.some(
    (dungeon) => dungeon.locationId === loc.id,
  );
  const hasWorkshop = loc.type === 'city' || loc.crafting;
  const blockade = blockadeForLocation(app.gameData.blockades, loc.id);
  const blockadeStatus = blockade ? getBlockadeStatus(app.db, blockade.id) : null;
  return {
    id: loc.id,
    type: loc.type,
    nameKey: loc.nameKey,
    sectorId,
    coords: loc.coords,
    dangerLevel: loc.dangerLevel,
    effectiveDangerLevel: Math.min(
      100,
      Math.max(0, loc.dangerLevel + (activeEvent?.event.dangerMod ?? 0)),
    ),
    levelRange: loc.levelRange,
    connections: loc.connections.map((c) => ({ to: c.to, type: c.type })),
    isVisible: visible.has(loc.id),
    isVisited: visited.has(loc.id),
    controllingFaction: loc.controllingFaction ?? null,
    activeControllerId,
    garrison: strategy?.garrison ?? 0,
    unrest: strategy?.unrest ?? 0,
    // v1.72: an active city siege. The location screen offers the next room
    // after a won wave and shows the room counter.
    siege: (() => {
      const run = getActiveSiegeRun(app.db);
      if (!run || run.locationId !== loc.id) return null;
      return { runId: run.id, room: run.currentRoom, rooms: run.rooms };
    })(),
    freeCity: loc.freeCity,
    factionBase: loc.factionBase ?? null,
    contractBoard: loc.contractBoard,
    radiation: loc.radiation ?? null,
    // v0.38: this location hosts one or more paid teleport routes.
    teleport: (app.gameData.teleports?.routes ?? []).some(
      (route) => route.from === loc.id,
    ),
    blockade: blockade
      ? {
          id: blockade.id,
          nameKey: blockade.nameKey,
          descriptionKey: blockade.descriptionKey,
          dangerBand: blockade.dangerBand,
          status: blockadeStatus,
          mobIds: blockadeStatus === 'mobs' || blockadeStatus === 'safe'
            ? blockade.mobIds
            : [],
        }
      : null,
    faction: faction
      ? { id: faction.id, nameKey: faction.nameKey, icon: faction.icon }
      : null,
    activeFaction: activeFaction
      ? { id: activeFaction.id, nameKey: activeFaction.nameKey, icon: activeFaction.icon }
      : null,
    event: activeEvent
      ? {
          ...activeEvent.event,
          windowStart: new Date(activeEvent.windowStart).toISOString(),
          windowEnd: new Date(activeEvent.windowEnd).toISOString(),
        }
      : null,
    // v1.99: map pressure markers. Boss/caravan presence animates the map
    // icons; sieges/blockades animate their existing markers.
    bossHere: pressure.bossLocationIds.has(loc.id),
    caravanHere: pressure.caravanLocationIds.has(loc.id),
    activeBattle: battle
      ? {
          id: battle.id,
          hostName:
            battle.participants.find(
              (participant) =>
                participant.kind === 'player' && participant.id === 'player',
            )?.characterName ?? '',
          players: battle.participants.filter(
            (participant) => participant.kind === 'player',
          ).length,
          mode: battle.context.mode ?? 'solo',
        }
      : null,
    services: {
      shop: Boolean(loc.shopId),
      bank: loc.type === 'city' || loc.bank,
      // v0.26: hospital (rest + paid heal) and arena are city services, same
      // as the bank; the map legend and the location screen read this block.
      hospital: loc.type === 'city',
      contracts:
        loc.contractBoard ||
        contracts.some((contract) => contract.locationId === loc.id),
      workshop: hasWorkshop,
      arena: loc.type === 'city',
      dungeon: hasDungeon,
      npcCount: loc.npcIds.length,
      crafting: loc.crafting,
    },
  };
}

// Picks 2-3 random ambient keys (or fewer if the location has only 1-2).
function pickAmbients(loc: Location): string[] {
  const keys = [...loc.ambientKeys];
  for (let i = keys.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [keys[i], keys[j]] = [keys[j], keys[i]];
  }
  return keys.slice(0, Math.max(2, Math.min(3, keys.length)));
}

function notVisitedResponse() {
  return { error: 'not_visible' };
}

export async function worldRoutes(app: FastifyInstance): Promise<void> {
  const world: WorldFile = app.gameData.world;

  app.get('/api/world', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    // v0.33: lazy world tick for simulated players.
    ensureAgentTick(app.db, app.gameData);
    // v0.46: strategic OOS tick; the player's bubble is excluded from captures.
    ensureStrategyTick(
      app.db,
      app.gameData,
      Date.now(),
      undefined,
      bubbleForLocation(app.gameData, character.location_id),
    );
    const visible = getVisibleLocations(app.db, world, character.location_id);
    const visited = getVisitedLocations(app.db);
    // v0.11: looking at a revealed location reveals its blockade roster for
    // every character. The intel is global, not per-save-slot.
    for (const locationId of visible) {
      const blockade = blockadeForLocation(app.gameData.blockades, locationId);
      if (blockade && getBlockadeStatus(app.db, blockade.id) !== 'safe') {
        markBlockadeSeen(app.db, blockade.id);
      }
    }
    const battleByLocation = new Map(
      listActiveBattles(app.db).map((battle) => [battle.context.locationId, battle]),
    );
    const strategyByLocation = new Map(
      listLocationStrategies(app.db).map((state) => [state.locationId, state]),
    );
    // v1.99: live world pressure for the map markers — mine bosses in the
    // field and caravans on the roads. Both are single cheap reads; the
    // dungeon->location mapping comes from the dungeon catalogue.
    const bossLocationIds = new Set(
      listMineBosses(app.db)
        .map((boss) =>
          app.gameData.dungeons.dungeons.find((d) => d.id === boss.dungeonId)
            ?.locationId,
        )
        .filter((id): id is string => Boolean(id)),
    );
    const caravanLocationIds = new Set(
      listAllActiveCaravans(app.db).map((caravan) => caravan.locationId),
    );
    return {
      size: world.size,
      // v0.10: the TZ map rectangle. Kept explicit because an even 360-wide
      // grid starts at -179, not -180.
      bounds: { minX: -179, minY: -179, maxX: 180, maxY: 180 },
      sectors: sectorSummaries(app.gameData),
      locations: world.locations.map((l) =>
        toMapLocation(app, l, visible, visited, battleByLocation, strategyByLocation, {
          bossLocationIds,
          caravanLocationIds,
        }),
      ),
      visible: [...visible],
      current: character.location_id,
      // v1.96.1: route planning needs the teleport graph and the character
      // level (to flag route steps above the character's tier).
      teleports: (app.gameData.teleports?.routes ?? []).map((route) => ({
        id: route.id,
        from: route.from,
        to: route.to,
        fee: route.fee,
        factionId: route.factionId,
      })),
      characterLevel: character.level,
      strategy: getStrategySnapshot(app.db, app.gameData, visible),
    };
  });

  app.get<{ Params: { id: string } }>('/api/location/:id', async (req, reply) => {
    const character: Character | null = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const loc = world.locations.find((l) => l.id === req.params.id);
    if (!loc) {
      return reply.status(404).send({ error: 'unknown_location' });
    }
    ensureAgentTick(app.db, app.gameData);
    ensureStrategyTick(
      app.db,
      app.gameData,
      Date.now(),
      undefined,
      bubbleForLocation(app.gameData, character.location_id),
    );
    const visible = getVisibleLocations(app.db, world, character.location_id);
    if (!visible.has(loc.id)) {
      return reply.status(403).send(notVisitedResponse());
    }
    const locBlockade = blockadeForLocation(app.gameData.blockades, loc.id);
    if (locBlockade && getBlockadeStatus(app.db, locBlockade.id) !== 'safe') {
      markBlockadeSeen(app.db, locBlockade.id);
    }
    const state = getWorldState(app.db, loc.id);
    ensureLocationActors(
      app.db,
      world,
      character,
      app.gameData.items.items,
      undefined,
      app.gameData.serverConfig?.actors,
    );
    materializeLocationControl(app.db, world, loc.id, app.gameData.items.items);
    const control = effectiveLocationControl(app.db, loc);
    const activeFaction = control.controllerId ? getFaction(control.controllerId) : null;
    const actors = getLocationActors(app.db, loc.id).map((actor) => {
      const faction = getFaction(actor.factionId);
      return {
        id: actor.id,
        nameKey: actor.nameKey,
        factionId: actor.factionId,
        factionNameKey: faction?.nameKey ?? 'ui.faction.neutral',
        icon: faction?.icon ?? '•',
        archetype: actor.archetype,
        profession: actor.profession,
        role: actorNearbyRole(actor),
        trade: actorCanTrade(actor),
        level: actor.level,
        hp: actor.hp,
        hpMax: actor.hpMax,
        isPlayer: false,
        isLan: false,
      };
    });
    // v1.19: high host heat brings a guild bounty hunter to the location.
    const pressureNow = Date.now();
    issueGuildBountyIfNeeded(app.db, app.gameData, character, pressureNow);
    const activeBounty = getActiveBounty(app.db, character.id, pressureNow);
    // v0.33: simulated players are part of the same nearby list.
    const agents = getLocationAgents(app.db, loc.id).map((agent) => {
      const faction = agent.factionId ? getFaction(agent.factionId) : null;
      const bounty = getActiveBountyForAgent(app.db, character.id, agent.id, pressureNow);
      return {
        id: agent.id,
        nameKey: agent.nameKey,
        factionId: agent.factionId ?? 'neutral',
        factionNameKey: faction?.nameKey ?? 'ui.faction.neutral',
        icon: faction?.icon ?? '•',
        archetype: agent.archetype,
        profession: agent.profession,
        role: agentNearbyRole(agent),
        trade: agentTradeMode(agent) !== null,
        level: agent.level,
        hp: agent.hp,
        hpMax: agent.hpMax,
        isPlayer: false,
        isLan: false,
        isAgent: true,
        advanced: agent.level >= 10,
        outlaw: isAgentOutlaw(agent),
        bounty: Boolean(bounty),
        bountyReward: bounty?.reward ?? null,
      };
    });
    // v0.5-fix: the current character is part of "Players nearby" as well. The
    // row is display-only; there is no attack button for yourself. v0.6: real
    // LAN characters in this location are merged into the same list.
    const playerFaction = character.faction_id ? getFaction(character.faction_id) : null;
    const player = loc.id === character.location_id
      ? {
          id: character.id,
          name: character.name,
          factionId: character.faction_id,
          factionNameKey: playerFaction?.nameKey ?? 'ui.faction.neutral',
          icon: playerFaction?.icon ?? '•',
          profession: character.profession,
          level: character.level,
          hp: character.hp_current,
          hpMax: character.hp_max,
          isPlayer: true,
          isLan: false,
          outlaw: isCharacterOutlaw(character),
        }
      : null;
    const lanPlayers = listPresentCharacters(app.db, loc.id, character.id).map((entry) => {
      const faction = entry.faction_id ? getFaction(entry.faction_id) : null;
      return {
        id: entry.id,
        name: entry.name,
        factionId: entry.faction_id,
        factionNameKey: faction?.nameKey ?? 'ui.faction.neutral',
        icon: faction?.icon ?? '•',
        profession: entry.profession,
        level: entry.level,
        hp: entry.hp_current,
        hpMax: entry.hp_max,
        isPlayer: false,
        isLan: true,
      };
    });
    const myBattle = getActiveBattleForParticipant(app.db, character.id);
    const activeBattles = listActiveBattlesInLocation(app.db, loc.id).map((battle) => {
      const myParticipant = battle.participants.find(
        (participant) =>
          participant.kind === 'player' && participant.refId === String(character.id),
      );
      // v1.72: city sieges are visible as such and joinable even though the
      // city is a safe zone; that is the one sanctioned fight in a town.
      const siege = battle.context.siegeRunId !== undefined
        ? {
            runId: battle.context.siegeRunId,
            room: battle.context.siegeRoom ?? 0,
            rooms: battle.context.siegeRooms ?? 1,
          }
        : null;
      return {
        id: battle.id,
        kind: siege ? 'siege' : 'battle',
        siege,
        hostName:
          battle.participants.find(
            (participant) =>
              participant.kind === 'player' && participant.id === 'player',
          )?.characterName ?? '',
        participants: battle.participants
          .filter((participant) => participant.kind === 'player')
          .map((participant) => ({
            id: participant.id,
            characterId: Number(participant.refId),
            name: participant.characterName ?? participant.id,
            side: participant.side ?? 'player',
            hp: participant.hp,
            hpMax: participant.hpMax,
            disconnectedAt: participant.disconnectedAt ?? null,
          })),
        joined: Boolean(myParticipant),
        mySide: myParticipant?.side ?? null,
        canJoin:
          !myParticipant &&
          !myBattle &&
          character.location_id === loc.id &&
          battle.status === 'active',
      };
    });
    // Kept for older clients/tests that only know the singular field.
    const activeBattle = activeBattles[0] ?? null;
    const activeEvent = getWorldEvent(app.gameData.worldEvents, loc);
    const pois = loc.id === character.location_id
      ? ensureLocationPois({
          db: app.db,
          character,
          location: loc,
        }).map((poi) => ({
          id: poi.id,
          siteKey: poi.siteKey,
          titleKey: `poi.site.${poi.siteKey}.title`,
          descriptionKey: `poi.site.${poi.siteKey}.desc`,
        }))
      : [];
    return {
      id: loc.id,
      type: loc.type,
      nameKey: loc.nameKey,
      sectorId: app.gameData.sectors?.assignments[loc.id] ?? null,
      sector:
        sectorSummaries(app.gameData).find(
          (sector) => sector.id === app.gameData.sectors?.assignments[loc.id],
        ) ?? null,
      descriptionKey: loc.descriptionKey,
      ambientKeys: pickAmbients(loc),
      coords: loc.coords,
      dangerLevel: loc.dangerLevel,
      effectiveDangerLevel: Math.min(
        100,
        Math.max(0, loc.dangerLevel + (activeEvent?.event.dangerMod ?? 0)),
      ),
      controllingFaction: loc.controllingFaction ?? null,
      hostileCity: hostileCityController(app.db, app.gameData, character, loc),
      activeControllerId: control.controllerId,
      activeFaction: activeFaction
        ? { id: activeFaction.id, nameKey: activeFaction.nameKey, icon: activeFaction.icon }
        : null,
      garrison: control.garrison,
      unrest: control.unrest,
      freeCity: loc.freeCity,
      factionBase: loc.factionBase ?? null,
      contractBoard: loc.contractBoard,
      radiation: loc.radiation ?? null,
      blockade: locBlockade
        ? {
            id: locBlockade.id,
            nameKey: locBlockade.nameKey,
            descriptionKey: locBlockade.descriptionKey,
            dangerBand: locBlockade.dangerBand,
            status: getBlockadeStatus(app.db, locBlockade.id),
            mobIds: locBlockade.mobIds,
          }
        : null,
      event: activeEvent
        ? {
            ...activeEvent.event,
            windowStart: new Date(activeEvent.windowStart).toISOString(),
            windowEnd: new Date(activeEvent.windowEnd).toISOString(),
          }
        : null,
      levelRange: loc.levelRange,
      connections: loc.connections.map((c) => {
        const target = world.locations.find((l) => l.id === c.to);
        return {
          to: c.to,
          type: c.type,
          nameKey: target?.nameKey ?? c.to,
          locationType: target?.type ?? loc.type,
        };
      }),
      isCurrent: loc.id === character.location_id,
      isVisited: state !== null && state.lastVisitedAt !== null,
      // Stage 7: the client shows "mobs respawn in ~N min" while this is ahead.
      respawnAt: state?.respawnAt ?? null,
      // Stage 8: shop and NPC entry points on the location screen.
      shopId: loc.shopId ?? null,
      npcIds: loc.npcIds,
      // Reused portraits (envoys) need the data path even when the NPC has no
      // id-named runtime file. The client still prefers /assets/npcs/<id>.png.
      npcPortraits: Object.fromEntries(
        loc.npcIds.map((npcId) => [
          npcId,
          app.gameData.npcs.npcs.find((npc) => npc.id === npcId)?.portrait ?? null,
        ]),
      ),
      // v0.6: enlistment office — the client shows the mission entry button and
      // the active operation (if it belongs to this office).
      missionOffice: (app.gameData.missions?.missions ?? []).some(
        (mission) => mission.officeLocationId === loc.id,
      ),
      // v0.26: location services the client uses directly (workbench + bank
      // availability, including the caravan stop trade post).
      crafting: loc.crafting,
      bank: loc.type === 'city' || loc.bank,
      activeMissionRun: getActiveMissionRun(app.db),
      pois,
      caravans: listCaravansAt(app.db, app.gameData, loc.id).map((caravan) => ({
        id: caravan.id,
        itemId: caravan.itemId,
        nameKey: caravan.nameKey,
        expiresAt: caravan.expiresAt,
        guards: caravan.mobIds.length,
      })),
      actors,
      agents,
      player,
      lanPlayers,
      activeBattle,
      activeBattles,
      strategy: getLocationStrategy(app.db, loc.id),
      city: getCityProsperityView(app.db, app.gameData, loc),
      hostHeat: getHostHeat(app.db, character.id, pressureNow).value,
      activeBounty: activeBounty
        ? {
            id: activeBounty.id,
            agentId: activeBounty.agentId,
            guildId: activeBounty.guildId,
            reward: activeBounty.reward,
            expiresAt: activeBounty.expiresAt,
          }
        : null,
    };
  });

  app.post<{ Body: unknown; Querystring: { lang?: string } }>('/api/travel', async (req, reply) => {
    const body = (req.body ?? {}) as { to?: unknown; lang?: unknown };
    const targetId = typeof body.to === 'string' ? body.to : '';
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(400).send({ error: 'no_character' });
    }
    // A battle is instanced too: leaving it used to update location_id and
    // orphan the fight, which then blocked every mission with `active_battle`
    // while no screen could reach it. Close the fight first.
    if (getActiveBattleForParticipant(app.db, character.id)) {
      return reply.status(409).send({ error: 'battle_already_active' });
    }
    // v0.2-C2b-fix: a dungeon run is instanced — leaving it would allow free
    // healing at a city and a resume from anywhere. Exit or finish first.
    if (getActiveRun(app.db)) {
      return reply.status(400).send({ error: 'active_dungeon_run' });
    }
    // v0.6: an accepted mission keeps the squad at the enlistment office until
    // the operation ends, so travel is blocked just like an active dungeon.
    if (getActiveMissionRun(app.db)) {
      return reply.status(400).send({ error: 'active_mission_run' });
    }
    const check = canTravel(world, character, targetId);
    if (!check.ok) {
      return reply.status(400).send({ error: check.error });
    }

    // Stage 7: an encounter may trigger on arrival, before the location update.
    const target = world.locations.find((l) => l.id === targetId)!;

    // v0.72: hostile faction city. Guards and local faction members attack on
    // arrival instead of letting an enemy-faction character walk in freely.
    const hostileController = hostileCityController(app.db, app.gameData, character, target);
    if (hostileController) {
      const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
      const defenders = buildHostileCityDefenders(
        app.db,
        app.gameData,
        character,
        target,
        hostileController,
      );
      const battle = buildBattleState(
        app.db,
        world,
        { ...character, location_id: targetId },
        defenders.mobs,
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
      battle.context.hostileCityId = targetId;
      battle.context.hostileCityFactionId = hostileController;
      battle.context.patrolLevel = defenders.patrolLevel;
      // Guards are the controlling faction's patrol: a won defence counts as a
      // patrol kill for front tokens, contracts and heat.
      battle.context.factionVictimId = hostileController;
      const factionNameKey = getFaction(hostileController)?.nameKey ?? hostileController;
      battle.log.push({
        round: 1,
        actor: 'system',
        type: 'system',
        text: t('battle.log.hostile_city_attack', lang, {
          city: t(target.nameKey, lang),
          faction: t(factionNameKey, lang),
        }),
        meta: { hostileCityId: targetId, factionId: hostileController },
        createdAt: new Date().toISOString(),
      });
      createBattle(app.db, battle);
      const updated = updateCharacter(app.db, { id: character.id, location_id: targetId });
      markVisited(app.db, targetId);
      recordCharacterVisit(app.db, character.id, targetId);
      openNeighbors(app.db, targetId, world);
      onExplore(app.db, targetId, app.gameData.quests.quests);
      return {
        character: updated,
        fromLocationId: character.location_id,
        toLocationId: targetId,
        battle,
        hostileCity: {
          cityId: targetId,
          factionId: hostileController,
          nameKey: target.nameKey,
          factionNameKey,
        },
      };
    }

    // v0.11: fixed blockade. Unlike a random encounter, this is deterministic:
    // the same roster blocks the road until a victory clears it globally.
    const blockade = blockadeForLocation(app.gameData.blockades, targetId);
    if (blockade && getBlockadeStatus(app.db, blockade.id) !== 'safe') {
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }
      const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
      const mobs = blockade.mobIds.map(
        (id) => app.gameData.mobs.mobs.find((mob) => mob.id === id)!,
      );
      const battle = buildBattleState(
        app.db,
        world,
        { ...character, location_id: targetId },
        mobs,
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
        1,
        blockade.id,
        FIELD_MAP_SIZE,
      );
      ensureLocationActors(
        app.db,
        world,
        character,
        app.gameData.items.items,
        undefined,
        app.gameData.serverConfig?.actors,
      );
      createBattle(app.db, battle);
      const updated = updateCharacter(app.db, { id: character.id, location_id: targetId });
      markVisited(app.db, targetId);
      recordCharacterVisit(app.db, character.id, targetId);
      openNeighbors(app.db, targetId, world);
      onExplore(app.db, targetId, app.gameData.quests.quests);
      return {
        character: updated,
        fromLocationId: character.location_id,
        toLocationId: targetId,
        battle,
        blockade: {
          id: blockade.id,
          nameKey: blockade.nameKey,
          dangerBand: blockade.dangerBand,
        },
      };
    }

    const professionBonuses = getCharacterProfessionBonuses(
      app.db,
      app.gameData.professions.professions,
    );
    const targetEvent = getWorldEvent(app.gameData.worldEvents, target);
    const perkBonuses = getCharacterPerkBonuses(app.db, app.gameData.perks.perks);
    const dataContracts = app.gameData.contracts?.contracts ?? [];
    const forcedEncounterFactionId = getForcedEncounterFactionId(app.db, dataContracts);
    const targetIsSafe = isSafeZoneLocation(app.gameData, targetId);
    const encounterModifiers = getEncounterModifiers(app.db, app.gameData, character);
    const encounterBlocked = Boolean(forcedEncounterFactionId) || targetIsSafe;
    const controllerId =
      target.type === 'city' ? null : effectiveControllerId(app.db, target);

    // v0.95: territory owners can field a larger owner patrol on their ground
    // when the character is an enemy of the controller or an outlaw.
    const ownerMassChance = territoryMassFightChance({
      characterFactionId: character.faction_id,
      controllerId,
      outlaw: encounterModifiers.outlaw,
      location: target,
      targetIsSafe,
      forcedEncounter: Boolean(forcedEncounterFactionId),
    });
    if (controllerId && ownerMassChance > 0 && Math.random() < ownerMassChance) {
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }
      const fight = buildTerritoryMassFightMobs(controllerId, target, Math.random);
      if (fight) {
        const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
        const battle = buildBattleState(
          app.db,
          world,
          { ...character, location_id: targetId },
          fight.mobs,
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
        battle.context.patrolLevel = fight.patrolLevel;
        // The owner patrol is a real patrol kill: pay enemy-faction tokens,
        // advance their contracts and add heat on victory.
        battle.context.factionVictimId = controllerId;
        battle.context.massFight = {
          kind: 'territory_owners',
          factionId: controllerId,
          count: fight.mobs.length,
        };
        const factionNameKey = getFaction(controllerId)?.nameKey ?? controllerId;
        battle.log.push({
          round: 1,
          actor: 'system',
          type: 'system',
          text: t('battle.log.mass_fight', lang, {
            enemy: t(factionNameKey, lang),
            count: fight.mobs.length,
          }),
          meta: { massFightKind: 'territory_owners', factionId: controllerId },
          createdAt: new Date().toISOString(),
        });
        ensureLocationActors(
          app.db,
          world,
          character,
          app.gameData.items.items,
          undefined,
          app.gameData.serverConfig?.actors,
        );
        createBattle(app.db, battle);
        const updated = updateCharacter(app.db, { id: character.id, location_id: targetId });
        markVisited(app.db, targetId);
        recordCharacterVisit(app.db, character.id, targetId);
        openNeighbors(app.db, targetId, world);
        onExplore(app.db, targetId, app.gameData.quests.quests);
        return {
          character: updated,
          fromLocationId: character.location_id,
          toLocationId: targetId,
          battle,
          massFight: {
            kind: 'territory_owners',
            factionId: controllerId,
            count: fight.mobs.length,
          },
        };
      }
    }

    let roll: EncounterRoll = rollEncounter({
      location: target,
      worldState: getWorldState(app.db, targetId),
      config: app.gameData.battleConfig.spawn,
      mobs: app.gameData.mobs.mobs,
      rng: Math.random,
      encounterReduction: professionBonuses.encounterReduction,
      dangerMod: targetEvent?.event.dangerMod ?? 0,
      goldenBonus: perkBonuses.goldenChanceBonus,
      packSizeMult: perkBonuses.encounterSizeMult,
      massFightChance: encounterBlocked
        ? 0
        : banditMonsterMassFightChance(target, {
            targetIsSafe,
            forcedEncounter: Boolean(forcedEncounterFactionId),
          }),
    });
    if (forcedEncounterFactionId || targetIsSafe) roll = { encounter: false };
    if (roll.encounter) {
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }
      const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
      const mobs = roll.mobIds.map((id) => app.gameData.mobs.mobs.find((m) => m.id === id)!);
      const battle = buildBattleState(
        app.db,
        world,
        { ...character, location_id: targetId },
        mobs,
        lang,
        app.gameData.items.items,
        roll.isElite,
        app.gameData.battleConfig,
        getCharacterPerkBonuses(app.db, app.gameData.perks.perks).initiativeBonusFlat,
        roll.isGolden,
        undefined,
        undefined,
        undefined,
        app.gameData.armorSets,
        undefined,
        undefined,
        FIELD_MAP_SIZE,
      );
      ensureLocationActors(
        app.db,
        world,
        character,
        app.gameData.items.items,
        undefined,
        app.gameData.serverConfig?.actors,
      );
      const support = resolveFactionSupport(app.db, character, {
        locationId: targetId,
      });
      if (support) applyFactionSupport(battle, support, lang);
      if (roll.massFight) {
        battle.context.massFight = {
          kind: 'bandits_monsters',
          count: roll.mobIds.length,
        };
        battle.log.push({
          round: 1,
          actor: 'system',
          type: 'system',
          text: t('battle.log.mass_fight', lang, {
            enemy: t('battle.log.mass_fight.group', lang),
            count: roll.mobIds.length,
          }),
          meta: { massFightKind: 'bandits_monsters' },
          createdAt: new Date().toISOString(),
        });
      }
      createBattle(app.db, battle);
      const updated = updateCharacter(app.db, { id: character.id, location_id: targetId });
      markVisited(app.db, targetId);
      recordCharacterVisit(app.db, character.id, targetId);
      openNeighbors(app.db, targetId, world);
      onExplore(app.db, targetId, app.gameData.quests.quests);
      return {
        character: updated,
        fromLocationId: character.location_id,
        toLocationId: targetId,
        battle,
        ...(roll.massFight
          ? {
              massFight: {
                kind: 'bandits_monsters',
                count: roll.mobIds.length,
              },
            }
          : {}),
      };
    }

    const updated = updateCharacter(app.db, { id: character.id, location_id: targetId });
    markVisited(app.db, targetId);
    recordCharacterVisit(app.db, character.id, targetId);
    openNeighbors(app.db, targetId, world);
    onExplore(app.db, targetId, app.gameData.quests.quests);

    ensureLocationActors(
      app.db,
      world,
      character,
      app.gameData.items.items,
      undefined,
      app.gameData.serverConfig?.actors,
    );
    const ambush =
      forcedEncounterFactionId || targetIsSafe
        ? null
        : rollActorAmbush(
            app.db,
            target,
            Math.random,
            encounterModifiers.raiderMultiplier,
            character.level,
          );
    if (ambush && !getActiveBattleForParticipant(app.db, character.id)) {
      const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
      const group = [ambush, ...actorAmbushGroup(app.db, ambush, character.level)];
      const battle = buildBattleState(
        app.db,
        world,
        { ...character, location_id: targetId },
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
        locationId: targetId,
        attackerFactionId: ambush.factionId,
      });
      if (support) applyFactionSupport(battle, support, lang);
      createBattle(app.db, battle);
      return {
        character: updated,
        fromLocationId: character.location_id,
        toLocationId: targetId,
        battle,
        ambush: {
          actorId: ambush.id,
          nameKey: ambush.nameKey,
          factionId: ambush.factionId,
        },
      };
    }

    // v0.33: a hostile simulated killer may jump the player on arrival.
    // v1.19: host heat raises the chance, guild bounty hunters are dispatched
    // first, and same-location killers/miners coordinate as a pack.
    const pressureNow = Date.now();
    let heat = getHostHeat(app.db, character.id, pressureNow).value;
    if (!forcedEncounterFactionId && !targetIsSafe) {
      issueGuildBountyIfNeeded(
        app.db,
        app.gameData,
        { ...character, location_id: targetId },
        pressureNow,
      );
      heat = getHostHeat(app.db, character.id, pressureNow).value;
    }
    const agentAmbush =
      forcedEncounterFactionId || targetIsSafe
        ? null
        : rollAgentAmbush(
            app.db,
            targetId,
            Math.random,
            character.id,
            encounterModifiers.raiderMultiplier * heatAmbushMultiplier(heat),
            character.level,
          );
    if (agentAmbush && !getActiveBattleForParticipant(app.db, character.id)) {
      const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
      const pack = agentBattlePack(app.db, agentAmbush, heat);
      const battle = buildBattleState(
        app.db,
        world,
        { ...character, location_id: targetId },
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
      if (agentAmbush.factionId) battle.context.factionVictimId = agentAmbush.factionId;
      createBattle(app.db, battle);
      recordMetricEvent(app.db, 'ambush', pressureNow);
      if (pack.length > 1) recordMetricEvent(app.db, 'pack_ambush', pressureNow);
      const bounty = getActiveBountyForAgent(app.db, character.id, agentAmbush.id, pressureNow);
      return {
        character: updated,
        fromLocationId: character.location_id,
        toLocationId: targetId,
        battle,
        agentAmbush: {
          agentId: agentAmbush.id,
          nameKey: agentAmbush.nameKey,
          factionId: agentAmbush.factionId,
          allyIds: pack.slice(1).map((entry) => entry.id),
          count: pack.length,
          bounty: Boolean(bounty),
        },
      };
    }

    return {
      character: updated,
      fromLocationId: character.location_id,
      toLocationId: targetId,
      battle: null,
      npcEncounter: forcedEncounterFactionId
        ? forcedRoadEncounter(forcedEncounterFactionId)
        : rollRoadEncounter(
            Math.random,
            getHeat(app.db),
            target,
            encounterModifiers.raiderMultiplier,
            character.faction_id,
          ),
    };
  });
}
