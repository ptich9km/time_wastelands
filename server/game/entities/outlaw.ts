// v0.72: murderer/outlaw marking. A character or simulated player who kills a
// human NPC (or another player) becomes an outlaw for a while. Outlaws flash
// dark in the chronicle and may be attacked without a reputation/heat penalty.

import type Database from 'better-sqlite3';
import type { WorldAgent } from '../../db/agent-repo';
import type { Mob } from '../../schemas/mobs';
import type { BattleState } from '../battle/state';
import { sideOf } from '../battle/state';
import { addFeedEvent } from '../../db/feed-repo';

export const OUTLAW_DURATION_MS = 60 * 60 * 1000;

export function isOutlawUntil(
  until: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!until) return false;
  const stamp = Date.parse(until);
  return Number.isFinite(stamp) && stamp > now;
}

export function markCharacterOutlaw(
  db: Database.Database,
  characterId: number,
  now: number = Date.now(),
): string {
  const until = new Date(now + OUTLAW_DURATION_MS).toISOString();
  db.prepare('UPDATE characters SET outlaw_until = ? WHERE id = ?').run(until, characterId);
  return until;
}

export function clearCharacterOutlaw(db: Database.Database, characterId: number): void {
  db.prepare('UPDATE characters SET outlaw_until = NULL WHERE id = ?').run(characterId);
}

export function isCharacterOutlaw(
  character: { outlaw_until?: string | null } | null | undefined,
  now: number = Date.now(),
): boolean {
  return isOutlawUntil(character?.outlaw_until, now);
}

/** Marks a simulated player and keeps the in-memory row in sync for saveAgent. */
export function markAgentOutlaw(
  db: Database.Database,
  agent: WorldAgent,
  now: number = Date.now(),
): string {
  const until = new Date(now + OUTLAW_DURATION_MS).toISOString();
  agent.outlawUntil = until;
  db.prepare('UPDATE world_agents SET outlaw_until = ? WHERE id = ?').run(until, agent.id);
  return until;
}

export function clearAgentOutlaw(db: Database.Database, agent: WorldAgent): void {
  agent.outlawUntil = null;
  db.prepare('UPDATE world_agents SET outlaw_until = NULL WHERE id = ?').run(agent.id);
}

export function isAgentOutlaw(
  agent: { outlawUntil?: string | null } | null | undefined,
  now: number = Date.now(),
): boolean {
  return isOutlawUntil(agent?.outlawUntil, now);
}

interface DefeatedPerson {
  participants: number;
  targetNameKey?: string;
  targetName?: string;
}

/**
 * Finds defeated people in a finished battle. Ordinary human-tagged mobs
 * (bandits, cultists, marauders) are hostile wildlife of the wasteland and
 * killing them in a normal fight is not murder; location actors, simulated
 * players (agents), faction patrols/garrisons and enemy players are people.
 */
export function defeatedPeople(
  state: BattleState,
  mobs: Mob[],
): DefeatedPerson {
  let count = 0;
  let targetNameKey: string | undefined;
  let targetName: string | undefined;
  for (const participant of state.participants) {
    if (participant.hp > 0) continue;
    if (sideOf(participant) !== 'enemy') continue;
    if (participant.kind === 'player') {
      count += 1;
      if (!targetName) targetName = participant.characterName ?? 'player';
      continue;
    }
    if (participant.kind !== 'mob') continue;
    const refId = participant.refId ?? '';
    const isPerson =
      refId.startsWith('actor_') ||
      refId.startsWith('agent_') ||
      refId.startsWith('garrison_') ||
      refId.endsWith('_patrol');
    if (!isPerson) continue;
    const mob = mobs.find((entry) => entry.id === participant.refId);
    count += 1;
    if (!targetName && !targetNameKey && mob?.nameKey) targetNameKey = mob.nameKey;
  }
  return { participants: count, targetNameKey, targetName };
}

/**
 * Records a won battle in which the given player character killed at least one
 * person: marks the character as an outlaw and appends a chronicle kill line.
 */
export function recordPlayerMurders(
  db: Database.Database,
  character: { id: number; name: string },
  state: BattleState,
  mobs: Mob[],
  locationId: string,
  now: number = Date.now(),
): boolean {
  if (state.status !== 'victory') return false;
  const victims = defeatedPeople(state, mobs);
  if (victims.participants === 0) return false;
  markCharacterOutlaw(db, character.id, now);
  addFeedEvent(db, 'player_kill', {
    killerId: character.id,
    killerName: character.name,
    ...(victims.targetNameKey ? { targetNameKey: victims.targetNameKey } : {}),
    ...(victims.targetName ? { targetName: victims.targetName } : {}),
    count: victims.participants,
    locationId,
    locationNameKey: `location.${locationId}.name`,
  });
  return true;
}
