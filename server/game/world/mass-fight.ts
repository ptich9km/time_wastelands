// v0.95: mass-fight encounter rolls. Bandit/monster packs can escalate into a
// larger mixed group on travel, and non-city territory owned by a hostile
// faction (or by anyone when the player is an outlaw) can field a larger owner
// patrol instead of a single road checkpoint.

import type { Location } from '../../schemas/world';
import type { Mob } from '../../schemas/mobs';
import { getPatrolMob } from '../entities/faction';
import { isFactionHostile } from './hostile-city';

export const TERRITORY_MASS_FIGHT_CHANCE = 0.18;
export const BANDIT_MASS_FIGHT_CHANCE = 0.22;
export const BANDIT_MASS_FIGHT_DANGER_BONUS_CAP = 0.15;
export const MASS_FIGHT_DANGER_FACTOR = 0.002;
export const OWNER_MASS_FIGHT_MIN_MOBS = 3;

export function territoryMassFightChance(params: {
  characterFactionId: string | null | undefined;
  controllerId: string | null | undefined;
  outlaw: boolean;
  location: Pick<Location, 'type'>;
  targetIsSafe: boolean;
  forcedEncounter: boolean;
}): number {
  const { characterFactionId, controllerId, outlaw, location } = params;
  if (params.targetIsSafe || params.forcedEncounter) return 0;
  if (!controllerId || location.type === 'city') return 0;
  const ownOrAlly =
    Boolean(characterFactionId) && !isFactionHostile(characterFactionId ?? null, controllerId);
  // v1.48: your own faction and its allies never send an owner patrol after
  // you, not even when you are marked an outlaw. Only a hostile controller (or
  // a neutral outlaw) can field the territory-owner mass fight.
  if (ownOrAlly) return 0;
  if (!outlaw && !isFactionHostile(characterFactionId ?? null, controllerId)) return 0;
  return TERRITORY_MASS_FIGHT_CHANCE;
}

export function banditMonsterMassFightChance(
  location: Pick<Location, 'type' | 'dangerLevel'>,
  params: { targetIsSafe: boolean; forcedEncounter: boolean },
): number {
  if (params.targetIsSafe || params.forcedEncounter) return 0;
  if (location.type === 'city') return 0;
  const danger = Math.max(0, Number(location.dangerLevel) || 0);
  return Math.min(
    0.4,
    BANDIT_MASS_FIGHT_CHANCE +
      Math.min(BANDIT_MASS_FIGHT_DANGER_BONUS_CAP, danger * MASS_FIGHT_DANGER_FACTOR),
  );
}

export function buildTerritoryMassFightMobs(
  controllerId: string,
  location: Pick<Location, 'levelRange' | 'type'>,
  rng: () => number = Math.random,
): { patrolLevel: number; mobs: Mob[] } | null {
  if (location.type === 'city') return null;
  const [minLevel, maxLevel] = location.levelRange;
  const patrolLevel = Math.max(1, Math.min(22, maxLevel || minLevel || 1));
  const guard = getPatrolMob(`${controllerId}_patrol`, patrolLevel);
  if (!guard) return null;
  const count = OWNER_MASS_FIGHT_MIN_MOBS + (rng() < 0.45 ? 1 : 0);
  return { patrolLevel, mobs: Array.from({ length: count }, () => guard) };
}
