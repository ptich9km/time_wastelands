# abilities.ts

Zod schemas for data/abilities.json: declarative active abilities
(psi + profession). The battle engine receives plain `Ability`
objects, so a new ability never needs a new engine action type.

Exports:
- `AbilitySchema` — one ability: targeting (`self/participant/hex`),
  AP/psi costs, range/radius, cooldown, optional damage/heal ranges,
  cure list, status `effect` (burn, stun, shield, poison, panic...,
  with optional apPenalty/apGain/healMultiplier), optional `terrain`
  (barricade placement with TTL and LOS/move/melee flags).
- `AbilitiesFileSchema` — top-level file: rejects duplicate ids,
  verifies `requiresAbility` points at an existing ability whose
  unlockLevel is not higher, requires at least one ability.
- Types `Ability`, `AbilitiesFile`, `AbilitySource`.

Cross-checks (superRefine): an ability must do something (damage,
heal, cure, effect or terrain); profession source requires a
profession id; hex targeting requires radius >= 1; psi abilities
must cost psi.
