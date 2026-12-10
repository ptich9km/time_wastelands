// v0.5-fix: psi energy is a separate resource. The profession only affects the
// per-level cap; the current value is stored on the character row so it
// survives battles and reloads.

export const PSI_PER_LEVEL = 15;
export const PSIONIK_PSI_PER_LEVEL = 21;

export interface PsiCharacter {
  level: number;
  profession: string | null;
  psi_awakened?: number | boolean;
}

export function psiMaxFor(character: PsiCharacter, extra = 0): number {
  const perLevel = character.profession === 'psionik'
    ? PSIONIK_PSI_PER_LEVEL
    : PSI_PER_LEVEL;
  return Math.max(0, character.level * perLevel + extra);
}

export function clampPsi(current: number, character: PsiCharacter, extra = 0): number {
  return Math.max(0, Math.min(psiMaxFor(character, extra), Math.trunc(current)));
}
