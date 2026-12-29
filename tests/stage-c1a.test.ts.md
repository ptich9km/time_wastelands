Pins the quest system: schema, lifecycle, progress hooks and REST API.

- data/quests.json: schema rejects dangling target ids, duplicate ids and unknown giver NPCs; i18n parity.
- startQuest gating (level, already taken, unknown) and availability reasons.
- Progress hooks: kill, fetch (items already owned count), explore, talk; off-target progress is ignored; the fetch hook recomputes from the backpack.
- claimQuest pays xp/money/items once, triggers levelup; battle victory, travel and NPC dialog all advance quests through syncAfterBattle; quest REST routes.

Fixtures: port-0 Fastify (quest+world+npc routes), :memory: DB, fs-loaded data.
