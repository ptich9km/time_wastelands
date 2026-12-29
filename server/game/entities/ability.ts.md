# ability.ts

Single gate for active abilities (v0.16): decides what a concrete character may cast. Both the API and the battle service call it, so a client cannot cast a locked ability by posting its id.

## Exports
- `AbilityLockReason` — 'level' | 'profession' | 'psi' | 'requires'.
- `abilityLockReason(ability, character, all, seen?)` — null when available; checks unlock level, psi awakening, profession match and `requiresAbility` recursively (cycle-safe via `seen`).
- `unlockedAbilities(all, character)` — every ability with no lock reason, in data order.

## Gotchas
- v1.49: psi powers require the `psi_awakened` flag (quest) for every class; the old psionik profession bypass is gone.
- Data stays declarative in `data/abilities.json`; all gating logic lives here.
