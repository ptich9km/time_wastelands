// v1.72: city siege.
//
// A city is a safe zone, so a fight inside it needs an explicit siege. A siege
// is a chain of rooms like a mission: the defenders are the strategic garrison
// spread over the rooms, the city's whole civil population (traders, veterans,
// guards) and at least one patrol group. The last room always holds a level-22
// garrison captain, mirroring the enlistment-office structure.
//
// The roster is rebuilt from the run and the location on every action, so the
// engine and the sync see the same synthetic mobs without extra persistence.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Location } from '../../schemas/world';
import type { Mob } from '../../schemas/mobs';
import type { WorldAgent } from '../../db/agent-repo';
import { listAliveAgentsInLocation } from '../../db/agent-repo';
import { agentToMob } from './agents';
import { buildGarrisonMobs, GARRISON_MAX_SQUAD } from './garrison';
import type { BattleState } from '../battle/state';

export const SIEGE_ROOM_SIZE = 6;
export const SIEGE_CAPTAIN_LEVEL = 22;
export const SIEGE_MAX_ROOMS = 7;

/** Citizens that join the defence in a city siege, in display order. */
const CITY_DEFENDER_ROLES = new Set(['trader', 'veteran', 'guard']);

/**
 * How many rooms a siege has. The garrison is spread over rooms of six like an
 * enlistment-office operation; the population and patrol fill the rest, so a
 * big city always needs at least two rooms (garrison wave, then population).
 */
export function siegeRoomCount(garrisonStrength: number): number {
  const garrisonRooms = Math.max(1, Math.ceil(garrisonStrength / 12));
  return Math.max(2, Math.min(SIEGE_MAX_ROOMS, garrisonRooms + 1));
}

export function siegeMobId(locationId: string, room: number, index: number): string {
  return `siege_${locationId}_${room}_${index + 1}`;
}

/** Living city residents that will fight for the city. */
export function cityDefenders(
  db: Database.Database,
  locationId: string,
): WorldAgent[] {
  return listAliveAgentsInLocation(db, locationId).filter((agent) =>
    CITY_DEFENDER_ROLES.has(agent.role),
  );
}

/** Living patrol group assigned to this city (one group per city). */
export function cityPatrolGroup(
  db: Database.Database,
  locationId: string,
  controllerId: string | null,
): WorldAgent[] {
  const patrols = listAliveAgentsInLocation(db, locationId).filter(
    (agent) =>
      agent.role === 'patrol' &&
      (controllerId === null || agent.factionId === controllerId),
  );
  return patrols.slice(0, 4);
}

/**
 * Builds one siege room. Room 0 is the garrison wave; the middle rooms are the
 * population and the patrol; the last room always has the level-22 captain.
 */
export function buildSiegeRoomMobs(
  db: Database.Database,
  gameData: GameData,
  location: Location,
  controllerId: string | null,
  garrisonStrength: number,
  room: number,
  rooms: number,
): Mob[] {
  const level = Math.max(1, Math.min(22, location.levelRange[1]));
  const garrison = buildGarrisonMobs(gameData, location, controllerId, garrisonStrength);
  const defenders = cityDefenders(db, location.id).map((agent) =>
    siegeAgentMob(agent, gameData),
  );
  const patrol = cityPatrolGroup(db, location.id, controllerId).map((agent) =>
    siegeAgentMob(agent, gameData),
  );
  const population = [...defenders, ...patrol];

  const last = room >= rooms - 1;
  const waves: Mob[][] = [];
  if (garrison.length > 0) {
    for (let start = 0; start < garrison.length; start += SIEGE_ROOM_SIZE) {
      waves.push(garrison.slice(start, start + SIEGE_ROOM_SIZE));
    }
  }
  for (let start = 0; start < population.length; start += SIEGE_ROOM_SIZE) {
    waves.push(population.slice(start, start + SIEGE_ROOM_SIZE));
  }
  if (waves.length === 0) waves.push([]);
  const mobs = (waves[room] ?? waves[waves.length - 1] ?? []).slice();
  if (!last) return mobs;

  // The captain closes the siege regardless of the wave contents.
  const captain = buildSiegeCaptain(
    gameData,
    location,
    controllerId,
    garrisonStrength,
    level,
  );
  return [captain, ...mobs].slice(0, SIEGE_ROOM_SIZE + 1);
}

/** Synthetic mob definitions carry the agent id so sync can credit kills. */
function siegeAgentMob(agent: WorldAgent, gameData: GameData): Mob {
  return agentToMob(agent, gameData.items.items);
}

function buildSiegeCaptain(
  gameData: GameData,
  location: Location,
  controllerId: string | null,
  garrisonStrength: number,
  level: number,
): Mob {
  const base = buildGarrisonMobs(
    gameData,
    location,
    controllerId,
    Math.max(1, garrisonStrength),
  )[0];
  const fallback = gameData.mobs.mobs.find((mob) => mob.id === 'bandit_brute');
  const source = base ?? fallback;
  if (!source) throw new Error('siege captain needs a base mob');
  return {
    ...source,
    id: `siege_captain_${location.id}`,
    descriptionKey: 'ui.siege.captain_desc',
    level: SIEGE_CAPTAIN_LEVEL,
    hp: Math.max(source.hp, 200 + level * 10),
    tags: [
      ...source.tags.filter((tag) => !tag.startsWith('faction:')),
      'human',
      'siege',
      'siege_captain',
      controllerId ? `faction:${controllerId}` : 'neutral',
    ],
    ai: 'aggressive',
    abilities: [],
    spawnLevelRange: [1, 50],
  };
}

/** Rebuilds the current siege room from battle context for actions and sync. */
export function siegeMobsForState(
  db: Database.Database,
  state: BattleState,
  gameData: GameData,
): Mob[] {
  const locationId = state.context.garrisonLocationId;
  const controllerId = state.context.garrisonControllerId;
  const strength = state.context.garrisonStrength;
  const room = state.context.siegeRoom;
  const rooms = state.context.siegeRooms;
  if (!locationId || !controllerId || !strength || room === undefined || !rooms) {
    return [];
  }
  const location = gameData.world.locations.find((entry) => entry.id === locationId);
  if (!location) return [];
  return buildSiegeRoomMobs(
    db,
    gameData,
    location,
    controllerId === 'neutral' ? null : controllerId,
    strength,
    room,
    rooms,
  );
}

export { GARRISON_MAX_SQUAD };
