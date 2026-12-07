// v0.10: out-of-battle HP regeneration ported from TimeZero.
//
// The original influence heals `2 x level` HP every turn/minute. Our port is
// deliberately doubled for a faster out-of-battle recovery (`4 x level`). In our game
// regeneration is out-of-battle only: the online client polls GET /api/character
// once a minute, and this module grants at most one tick per 60 seconds. A
// closed tab stops polling, so offline time never accumulates.

import type Database from 'better-sqlite3';
import type { CharacterRow } from '../../db/character-repo';
import { updateCharacter } from '../../db/character-repo';
import { getActiveBattleForParticipant } from '../../db/battle-repo';
import type { Perk } from '../../schemas/perks';
import type { RadiationRange } from '../../schemas/world';
import type { Item } from '../../schemas/items';
import type { ArmorSetsFile } from '../../schemas/armor-sets';
import { getCharacterPerks, getPerkBonuses } from './perk';
import { radiationDamage } from './radiation';
import { clampPsi, psiMaxFor } from './psi';
import { effectiveHpMax } from '../items/effective-character';

export const REGEN_INTERVAL_MS = 60_000;
// A gap longer than two intervals means the tab was closed or suspended; that
// time is offline and must not pay a tick. The client polls every 60 seconds, so
// a normal online session stays well below this threshold.
export const REGEN_ONLINE_GAP_MS = 2 * REGEN_INTERVAL_MS;
export const REGEN_BASE_PER_LEVEL = 4;

/** Heal per online minute: 4 x level, improved by the Restoration chain. */
export function regenPerMinute(level: number, multiplier = 1): number {
  return Math.max(1, Math.floor(REGEN_BASE_PER_LEVEL * level * multiplier));
}

/** v0.16: psi recovers slowly out of battle, 5% of the pool per minute. */
export function psiRegenPerMinute(psiMax: number): number {
  return Math.max(1, Math.floor(psiMax * 0.05));
}

export interface OnlineRegenResult {
  character: CharacterRow;
  healed: number;
  perMinute: number;
  multiplier: number;
  psiRestored: number;
  psiPerMinute: number;
  radiationDamage: number;
  radiationProtection: number;
  radiationRange: RadiationRange | undefined;
}

export interface OnlinePulseOptions {
  radiation?: RadiationRange;
  radiationProtection?: number;
  rng?: () => number;
  // v0.21: gear/armor-set END and flat HP raise the healing ceiling.
  items?: Item[];
  armorSets?: ArmorSetsFile;
}

function parseDbTime(value: string): number {
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  return Date.parse(normalized);
}

/**
 * Applies one online regeneration tick when the previous one is at least a
 * minute old. The timestamp advances even when the character is full, dead or
 * in an active battle, so none of those states store up a burst later.
 */
export function applyOnlineRegen(
  db: Database.Database,
  character: CharacterRow,
  perks: Perk[],
  now = Date.now(),
  options: OnlinePulseOptions = {},
): OnlineRegenResult {
  const taken = getCharacterPerks(db, character.id);
  const multiplier = getPerkBonuses(taken, perks).regenMult;
  const perMinute = regenPerMinute(character.level, multiplier);
  const stamp = new Date(now).toISOString();
  const radiationProtection = Math.max(0, Math.min(100, options.radiationProtection ?? 0));
  const psiMax = (character.profession === 'psionik' || character.psi_awakened === 1)
    ? psiMaxFor(character)
    : 0;
  const psiPerMinute = psiMax > 0 ? psiRegenPerMinute(psiMax) : 0;
  const empty = {
    healed: 0,
    perMinute,
    multiplier,
    psiRestored: 0,
    psiPerMinute,
    radiationDamage: 0,
    radiationProtection,
    radiationRange: options.radiation,
  };

  // First sight of an old save: start the clock, do not heal retroactively.
  if (!character.last_regen_at) {
    const updated = updateCharacter(db, { id: character.id, last_regen_at: stamp });
    return { character: updated, ...empty };
  }

  const last = parseDbTime(character.last_regen_at);
  if (!Number.isFinite(last)) {
    const updated = updateCharacter(db, { id: character.id, last_regen_at: stamp });
    return { character: updated, ...empty };
  }
  if (now - last < REGEN_INTERVAL_MS) {
    return { character, ...empty };
  }
  if (now - last > REGEN_ONLINE_GAP_MS) {
    // Offline gap: restart the clock without banking the missed minutes.
    const updated = updateCharacter(db, { id: character.id, last_regen_at: stamp });
    return { character: updated, ...empty };
  }

  // HP is owned by BattleState while a fight is active; never write the DB
  // behind it. The timestamp still moves so the fight cannot bank a tick.
  const inBattle = getActiveBattleForParticipant(db, character.id) !== null;
  const hpMax = effectiveHpMax(db, character, options.items ?? [], options.armorSets);
  const canHeal =
    !inBattle &&
    character.hp_current > 0 &&
    character.hp_current < hpMax;
  const healed = canHeal
    ? Math.min(perMinute, hpMax - character.hp_current)
    : 0;
  // v0.16: the psi pool recovers online and out of battle as well. It is not
  // touched while a battle owns the participant state.
  const canRestorePsi = !inBattle && character.psi_current < psiMax;
  const psiRestored = canRestorePsi
    ? Math.min(psiPerMinute, psiMax - character.psi_current)
    : 0;
  // Radiation is an out-of-battle hazard. It can take HP down to the floor of
  // 1, never to 0; a downed character is not further damaged by the zone.
  const damage = !inBattle && character.hp_current > 0
    ? radiationDamage(options.radiation, radiationProtection, options.rng)
    : 0;
  const nextHp = damage > 0
    ? Math.min(hpMax, Math.max(1, character.hp_current + healed - damage))
    : character.hp_current + healed;
  const updated = updateCharacter(db, {
    id: character.id,
    hp_current: nextHp,
    psi_current: clampPsi(character.psi_current + psiRestored, character),
    last_regen_at: stamp,
  });
  return {
    character: updated,
    healed,
    perMinute,
    multiplier,
    psiRestored,
    psiPerMinute,
    radiationDamage: damage,
    radiationProtection,
    radiationRange: options.radiation,
  };
}
