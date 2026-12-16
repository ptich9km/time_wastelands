// v0.95: nearby list roles. Role badges tell the player what an actor is good
// for before they click: raiders/corsairs are a fight, traders sell ammo and
// medicine, miners buy and sell resources.

import type { LocationActor } from '../entities/location-actor';
import type { WorldAgent } from '../../db/agent-repo';

export type NearbyRole = 'raider' | 'corsair' | 'trader' | 'miner';

/** World agents at this level remain generic traders even outside a role. */
export const NEARBY_ADVANCED_LEVEL = 10;

export function actorNearbyRole(
  actor: Pick<LocationActor, 'archetype' | 'profession'>,
): NearbyRole | null {
  if (actor.archetype === 'corsair') return 'corsair';
  if (actor.profession === 'trader') return 'trader';
  if (actor.profession === 'scavenger') return 'miner';
  return null;
}

export function agentNearbyRole(
  agent: Pick<WorldAgent, 'archetype' | 'profession'>,
): NearbyRole | null {
  if (agent.archetype === 'killer') return 'raider';
  if (agent.archetype === 'miner') return 'miner';
  if (agent.archetype === 'producer' || agent.profession === 'trader') return 'trader';
  return null;
}

export type ActorTradeMode = 'trader' | 'miner';

export function actorTradeMode(
  actor: Pick<LocationActor, 'archetype' | 'profession'>,
): ActorTradeMode | null {
  const role = actorNearbyRole(actor);
  return role === 'trader' || role === 'miner' ? role : null;
}

export function actorCanTrade(
  actor: Pick<LocationActor, 'archetype' | 'profession'>,
): boolean {
  return actorTradeMode(actor) !== null;
}

export type AgentTradeMode = 'trader' | 'miner' | 'generic';

export function agentTradeMode(
  agent: Pick<WorldAgent, 'archetype' | 'profession' | 'level'>,
): AgentTradeMode | null {
  const role = agentNearbyRole(agent);
  if (role === 'miner') return 'miner';
  if (role === 'trader') return 'trader';
  return agent.level >= NEARBY_ADVANCED_LEVEL ? 'generic' : null;
}
