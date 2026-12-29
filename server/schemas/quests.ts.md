# quests.ts

Zod schemas for data/quests.json (v0.2-C1a). Structural checks
live here; targetId references are checked by
`createQuestsFileSchema`, keeping the schema testable standalone.

Exports:
- `QuestRequirementsSchema` — mirrors RequirementsSchema plus
  `previousQuests` chain list.
- `QuestObjectiveSchema` — kill/fetch/explore/talk/join_faction,
  targetId, count, i18n description, optional `consume` (removes
  held items on turn-in; craft tutorials leave it unset).
- `QuestRewardsSchema` — xp/money/reputation/items plus `recipes`
  taught on turn-in (recipes needed to finish go in
  `startRecipes`).
- `QuestChoiceSchema`/`QuestChoiceOptionSchema` — branching on
  accept: each option grants `recipeIds` and can redirect the
  objective.
- `QuestSchema` — giver NPC, optional factionId + `gate`
  (member/any) + reputationFactionId, `unlocksPsi` (opens the psi
  perk tab), `interludeOnly` (v1.49), startRecipes, 1..3
  objectives.
- `QuestsFileSchema` — unique ids, no self-references, previous
  quests exist, chain is acyclic via `findPreviousQuestCycle`
  (returns the id path of the first cycle).
- `targetsForType(type, refs)` — maps an objective type to the
  matching id set.
- `createQuestsFileSchema(refs)` — loader variant: every targetId
  must exist in the set for its objective type.
