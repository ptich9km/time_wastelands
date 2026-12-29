# quest.ts

Quest framework (v0.2-C1a): availability, starting, objective progress, reward claiming, and progress hooks used by battles, inventory, travel and NPC dialogue. Hooks never throw — a quest bug must not break its caller.

## Exports
- `QuestStatus` ('active'|'completed'|'turned_in'), `CharacterQuest` (progress map by objective index, branch `choiceId`, timestamps).
- `getQuest`, `questChoiceOption`, `resolvedObjectives(quest, choiceId)` — branch-aware objective list.
- `getCharacterQuests(db)`, `getCharacterQuestStatus`, `getAvailableQuests` — availability with reasons (level/previous/faction). v1.96: while the character runs one faction's enlistment chain (`lockedFactionId`: membership or an active/completed intro/oath row), other factions' chain quests are hidden from offers.
- `startQuest(db, quest, opts)` — gates incl. `choice_required`/`invalid_choice` and `fromInterlude` (interlude-only quests). v1.96: starting another faction's chain while locked returns `other_chain`; leaving the faction re-opens every chain.
- `updateProgress(db, type, targetId, amount)`, `getQuestProgress`, `progressByObjective` — hook-side progress recording.
- Claim path (`QuestClaimDeps`/`QuestClaimRewards`) — pays xp/items/recipes/reputation/money with capacity checks and `applyLevelUp`.

## Gotchas
- Recipe rewards insert into known recipes; quest-started recipes count as learnable sources in the reachability audit.
- Character id from AsyncLocalStorage context; everything idempotent-safe against double claims.
