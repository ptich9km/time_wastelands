// v0.66: stealth approach for assassination missions. Enemy mobs start
// unaware, every one carries an aggro radius, and crouching halves it. The
// engine only asks for the radius; the numbers live here so the start, the
// waves and the client overlay read the same contract.

import type { Mob } from '../../schemas/mobs';
import type { Participant } from './state';
import { hexDistance, type HexCoord } from './hex';

/** Gunfire and explosions pull every mob inside this radius out of stealth. */
export const STEALTH_NOISE_RADIUS = 6;

/**
 * Perception range in hexes. A melee animal still notices a standing player
 * two cells away; a marksman watches further because its weapon reaches
 * further. The cap keeps a sniper from seeing the whole 32x16 field.
 */
export function aggroRadiiForMob(mob: Mob): {
  aggroRadius: number;
  aggroRadiusCrouch: number;
} {
  const base = Math.max(2, Math.min(7, Math.ceil(mob.attack.range) + 1));
  return {
    aggroRadius: base,
    aggroRadiusCrouch: Math.max(1, Math.ceil(base / 2)),
  };
}

/** Active detection range against a player in the given stance. */
export function detectionRadius(
  mob: Participant,
  position: string | undefined,
): number {
  const standing = mob.aggroRadius ?? 2;
  if (position === 'crouch') {
    return mob.aggroRadiusCrouch ?? Math.max(1, Math.ceil(standing / 2));
  }
  return standing;
}

/** Puts one freshly spawned enemy into the unaware state. */
export function markMobUnaware(mob: Participant, def: Mob): void {
  const radii = aggroRadiiForMob(def);
  mob.aware = false;
  mob.aggroRadius = radii.aggroRadius;
  mob.aggroRadiusCrouch = radii.aggroRadiusCrouch;
}

/**
 * Initializes every enemy currently on the field. Ally-side NPCs are left
 * alone: they are on the player's team and do not need perception.
 */
export function markStealthEnemies(
  participants: Participant[],
  mobs: Mob[],
): void {
  for (const participant of participants) {
    if (participant.kind !== 'mob') continue;
    if ((participant.side ?? 'enemy') !== 'enemy') continue;
    const def = mobs.find((mob) => mob.id === participant.refId);
    if (def) markMobUnaware(participant, def);
  }
}

/**
 * A loud action wakes the direct target and everyone close enough to hear it —
 * from the shooter's position or from the victim's position. The second center
 * matters at long range: guards standing around the victim hear the hit and
 * the scream even when the shooter is far outside their perception.
 * Melee and gunfire use the same rule; psi/support actions stay silent.
 */
export function alertStealthMobs(params: {
  participants: Participant[];
  center: HexCoord;
  targetId?: string;
  radius?: number;
}): void {
  const radius = params.radius ?? STEALTH_NOISE_RADIUS;
  const target = params.targetId
    ? params.participants.find((participant) => participant.id === params.targetId)
    : undefined;
  const centers: HexCoord[] = [params.center];
  if (target && target.hp > 0) centers.push(target.hex);
  for (const participant of params.participants) {
    if (participant.kind !== 'mob') continue;
    if ((participant.side ?? 'enemy') !== 'enemy') continue;
    if (participant.hp <= 0) continue;
    if (participant.aware === true) continue;
    if (
      participant.id === params.targetId ||
      centers.some((center) => hexDistance(participant.hex, center) <= radius)
    ) {
      participant.aware = true;
    }
  }
}
