# psi.ts

Psi energy (v0.5-fix): a separate resource. The profession only affects the per-level cap; the current value lives on the character row so it survives battles and reloads.

## Exports
- `PSI_PER_LEVEL = 15`, `PSIONIK_PSI_PER_LEVEL = 21`.
- `PsiCharacter { level, profession, psi_awakened? }`.
- `psiMaxFor(character, extra?)` — level * per-level rate + extra.
- `clampPsi(current, character, extra?)` — clamps to [0, max].

## Gotchas
- Psi abilities additionally require the psi awakening quest (`ability.ts`); the cap here is only the resource pool.
- Out-of-battle psi regen (5%/min) lives in `regeneration.ts`.
