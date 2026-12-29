# quests.js

Quest log screen plus the shared quest taxonomy used by the log, the right-rail tracker and the NPC dialog. Data from `GET /api/quests`; start/claim/abandon re-render from the server reply.

Exports (helpers consumed by quest-tracker.js and location screen):
- Taxonomy: `questKind` (story/profession/null, via fixed id sets + faction links), `questCategory` (0 prologue → 1 story/workshop → 2 faction → 3 side), `questKindKey`, `questLevel`, `isQuestLocal`, `splitQuestGroups` (the API lumps completed/turned_in together; this splits them), `questChainInfo` (walk `previousQuests` to the root, 1-based step), `nextQuestsInChain`/`nextQuestInChain`.
- Sorting: `sortQuests` — the only sort for log and tracker (next chain step → takeable → local → category → completion ratio (active) → level → chain step → name); `compareNpcQuests` for NPC dialog order (claim first).
- Text: `questErrorText`, `questLockedText` (concrete reasons: level/previous names/faction), `questProgress` (first objective only), `objectiveIcon` (talk/explore/kill/fetch/join_faction art), `rewardsText`.

Screen: `renderQuests(root, options)` — options `onBack`, `onCharacterUpdated`, `onQuestsChanged`, `focusQuestId` (from a tracker click: selects the owning tab, highlights + scrolls once), `onShowOnMap`, `initialState { tab, filter }`, `onStateChange`. Tabs by status with counts; the available tab has filters can/cannot/all (default `can`). Chain continuation: after claiming, the next steps are pinned to the top of the available tab with a banner; if none are takeable yet the filter auto-widens. Keyboard: arrows/Home/End cycle tabs. Take requires a chosen option when the quest has a branching `choice`; abandon is two-click confirm and hidden for quests with permanent grants (choice or start recipes).

Gotchas:
- The story/profession/faction id sets are client-side mirrors of server data — a new story quest must be added to `STORY_QUESTS` here or it sorts as a side job.
- `startQuest(questId, choiceId)`; missing choice keeps the take button disabled with `ui.quest.choice.required`.
- Claim messages append city-gain info when `res.data.city.points > 0`.
