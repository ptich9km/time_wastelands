// v0.16: the single gate for active abilities. Data stays declarative; this
// module decides what a concrete character may cast. Both the API and the
// battle service use it, so a client cannot cast a locked ability by posting
// its id directly.

import type { Ability } from '../../schemas/abilities';

export type AbilityLockReason = 'level' | 'profession' | 'psi' | 'requires';

export interface AbilityCharacter {
  level: number;
  profession: string | null;
  psi_awakened?: number | boolean;
}

// v1.49: psi powers (and the psi tab) require the psi_awakening quest for
// every class. The old psionik profession bypass let a player unlock abilities
// without doing the hermit's quest; psionik now has to awaken like everyone.
function psiUnlocked(character: AbilityCharacter): boolean {
  return character.psi_awakened === 1 || character.psi_awakened === true;
}

/**
 * Why the character cannot cast this ability, or null when it is available.
 * Prerequisites are checked recursively against the same character.
 */
export function abilityLockReason(
  ability: Ability,
  character: AbilityCharacter,
  all: Ability[],
  seen: Set<string> = new Set(),
): AbilityLockReason | null {
  if (character.level < ability.unlockLevel) return 'level';
  if (ability.source === 'psi' && !psiUnlocked(character)) return 'psi';
  if (
    ability.source === 'profession' &&
    (!ability.profession || character.profession !== ability.profession)
  ) {
    return 'profession';
  }
  if (ability.requiresAbility) {
    // A cycle would be a data bug, but do not hang on it.
    if (seen.has(ability.id)) return 'requires';
    seen.add(ability.id);
    const prerequisite = all.find((entry) => entry.id === ability.requiresAbility);
    if (!prerequisite) return 'requires';
    if (abilityLockReason(prerequisite, character, all, seen) !== null) return 'requires';
  }
  return null;
}

/** Every ability the character may see and cast, in data order. */
export function unlockedAbilities(
  all: Ability[],
  character: AbilityCharacter,
): Ability[] {
  return all.filter((ability) => abilityLockReason(ability, character, all) === null);
}
