# server/api/abilities.ts

## Purpose
Active-abilities API (v0.16). Abilities are gated by level, profession and
prerequisites; the reply carries the unlocked list plus a short summary of
locked entries (no full tree leak).

## Exports
- `abilityRoutes(app: FastifyInstance)` — registers `GET /api/abilities`.

## Behavior
- Unlocked list from `unlockedAbilities`, locked entries with `abilityLockReason`.
- If the character sits in an active battle, psi / psiMax / cooldowns come from
  the live participant row instead of the static character row.

## Interactions
- `battle-repo.getActiveBattleForParticipant`, `psi.psiMaxFor`,
  `armor-set.getArmorSetBonuses` (flat psiMax bonus).

## Gotchas
- The battle participant lookup is matched by `kind === 'player'` and
  `refId === String(character.id)` — the same convention used everywhere.
