# interludes.ts

Zod schemas for data/interludes.json (v0.61): authored situation
cards pushed into a player's session (robbers, patrol, trapped
stalker). Not battles or quests — the player picks 2-4 answers and
the server applies consequences. The selector in
server/game/world/interludes.ts is pure and testable.

Exports:
- `FactionRefSchema` — a faction id or the runtime keywords
  `controller` / `own`.
- `InterludeRequirementSchema` — money/level/item/rep gates.
- `InterludeBattleSchema` — fixed mobIds or a `patrolFaction`
  (patrols are code-level, not in mobs.json); at least one of the
  two.
- `InterludeEffectSchema` — typed recursively (`z.lazy`): money,
  resourcePercent, consumeItem, reputation, heat, item grants,
  `openPoi`, `loseOwnedLocation` (mutiny), `startQuest`, battle,
  plus hidden `chance` + `chanceEffects` riders (v1.72, never shown
  to the player).
- `InterludeConditionsSchema` — when the card may appear
  (location types, sectors, safeZone, danger, controller, heat,
  carried value, mine depth, unrest, caravan proximity).
- `InterludeTemplateSchema` / `InterludesFileSchema` — 2..4 choices
  with unique ids, danger range sanity, unique template ids.

Types: `InterludeTemplate`, `InterludeChoice`, `InterludeEffect`, ...
