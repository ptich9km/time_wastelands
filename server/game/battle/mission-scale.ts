// v1.36: enlistment-office operations scale with an overleveled character.
// Mission bands stay authored ranges, but a character above maxLevel can
// repeat lower-band work to earn missing military rank; its monsters rise by
// the band overshoot so every level has a level-appropriate office task.

import type { Mob } from '../../schemas/mobs';
import type { Mission } from '../../schemas/missions';
import { npcEndForLevel, npcRoleFromMob, withNpcEndAndHp } from '../entities/npc-stats';

export const MAX_MISSION_MOB_LEVEL = 22;
const STAT_CAP = 50;

/** Levels above the mission's authored maxLevel; 0 while inside the band. */
export function missionScaleDelta(
  mission: Pick<Mission, 'maxLevel'> | null | undefined,
  characterLevel: number,
): number {
  if (!mission) return 0;
  const level = Math.max(
    1,
    Math.min(MAX_MISSION_MOB_LEVEL, Math.floor(characterLevel)),
  );
  return Math.max(0, level - mission.maxLevel);
}

/**
 * Shifts a mission mob template upward by `delta` levels, preserving each
 * mob's relative level inside the room. HP and damage use the same curve as
 * scaled faction patrols; stats are clamped to the character stat cap and the
 * level is capped at 22 (already stronger reserve/high-level mobs never drop).
 */
export function scaleMobForMission(mob: Mob, delta: number): Mob {
  const shift = Math.max(0, Math.floor(delta));
  if (shift <= 0) return mob;
  const target = Math.max(
    mob.level,
    Math.min(MAX_MISSION_MOB_LEVEL, mob.level + shift),
  );
  if (target <= mob.level) return mob;
  const mult = target / Math.max(1, mob.level);
  const stat = (value: number) => Math.min(STAT_CAP, Math.round(value * mult));
  const attack = (value: number) =>
    Math.max(0, Math.round(value * mult ** 0.9));
  const scaled: Mob = {
    ...mob,
    level: target,
    stats: {
      str: stat(mob.stats.str),
      agi: stat(mob.stats.agi),
      int: stat(mob.stats.int),
      end: mob.stats.end,
      per: stat(mob.stats.per),
      intel: stat(mob.stats.intel),
    },
    attack: {
      ...mob.attack,
      min: attack(mob.attack.min),
      max: attack(mob.attack.max),
      pen: Math.min(100, mob.attack.pen + Math.round((target - mob.level) * 1.5)),
    },
  };
  return withNpcEndAndHp(
    scaled,
    npcEndForLevel(target, npcRoleFromMob(mob)),
    Math.max(1, Math.round(mob.hp * mult ** 1.15)),
  );
}
