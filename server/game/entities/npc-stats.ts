// v1.57: NPCs use the player's stat-derived formulas.
//
// HP:   hpMax = calcHpMax(end) + hpBonus (flat per-NPC bonus, the NPC analogue
//       of player perk/profession/gear HP bonuses). The migrated data keeps
//       the old HP readings exactly by storing the computed hpBonus.
// AP:   apMax = calcApMax(end) = 15 + 2 * end, same formula as the player.
//       END is chosen by level band and combat role; NPCs may take multiple
//       actions per turn as long as their AP pool covers the action costs.

import type { Mob } from '../../schemas/mobs';
import { calcApMax, calcHpMax } from './derived-formulas';

export type NpcRole = 'normal' | 'brute' | 'boss' | 'fragile';

export const NPC_MIN_END = 1;
export const NPC_MAX_END = 8;

/**
 * END target by level band and role. Roles only shift the band by one step:
 * brutes/bosses are tougher, fragile swarm/support packs are a step softer.
 */
export function npcEndForLevel(level: number, role: NpcRole = 'normal'): number {
  const lvl = Math.max(1, Math.floor(level));
  let end: number;
  if (lvl <= 2) end = 1;
  else if (lvl <= 5) end = 2;
  else if (lvl <= 8) end = 3;
  else if (lvl <= 12) end = 4;
  else if (lvl <= 17) end = 5;
  else if (lvl <= 22) end = 6;
  else end = 7;
  if (role === 'boss' || role === 'brute') end += 1;
  else if (role === 'fragile') end -= 1;
  return Math.max(NPC_MIN_END, Math.min(NPC_MAX_END, end));
}

export function npcRoleFromMob(
  mob: Pick<Mob, 'tags' | 'ai'>,
): NpcRole {
  const tags = mob.tags ?? [];
  if (tags.includes('boss_candidate')) return 'boss';
  if (mob.ai === 'brute') return 'brute';
  if (mob.ai === 'pack') return 'fragile';
  return 'normal';
}

export function npcHpMax(end: number, hpBonus: number): number {
  return Math.max(1, calcHpMax(end) + hpBonus);
}

export function npcHpBonus(hp: number, end: number): number {
  return hp - calcHpMax(end);
}

export function npcApMax(end: number): number {
  return Math.max(1, calcApMax(end));
}

/** Max HP of a mob definition: stats.end + flat hpBonus. */
export function mobNpcHpMax(mob: Pick<Mob, 'hp' | 'hpBonus' | 'stats'>): number {
  const end = mob.stats.end;
  const bonus = mob.hpBonus ?? npcHpBonus(mob.hp, end);
  return npcHpMax(end, bonus);
}

/** AP pool of a mob definition: same formula as the player character. */
export function mobNpcApMax(mob: Pick<Mob, 'stats'>): number {
  return npcApMax(mob.stats.end);
}

/** Keeps `hp` and `hpBonus` consistent after a scaling/multiplier pass. */
export function withNpcHp<T extends Pick<Mob, 'hp' | 'hpBonus' | 'stats'>>(
  mob: T,
  hp: number,
): T {
  const safeHp = Math.max(1, Math.round(hp));
  return {
    ...mob,
    hp: safeHp,
    hpBonus: npcHpBonus(safeHp, mob.stats.end),
  };
}

/** Applies a new END and a target HP to a mob definition. */
export function withNpcEndAndHp<T extends Pick<Mob, 'hp' | 'hpBonus' | 'stats'>>(
  mob: T,
  end: number,
  hp: number,
): T {
  const safeEnd = Math.max(NPC_MIN_END, Math.min(80, Math.round(end)));
  const safeHp = Math.max(1, Math.round(hp));
  return {
    ...mob,
    stats: { ...mob.stats, end: safeEnd },
    hp: safeHp,
    hpBonus: npcHpBonus(safeHp, safeEnd),
  };
}
