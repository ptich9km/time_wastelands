Pins quest content volume and the previousQuest chain graph.

- 53 quests with the originals retained; previousQuests references exist, have no self-references or cycles; the schema and crossValidate reject dangling/cyclic chains.
- The Silent Hour institute chain gates step by step (reason `previous` until the prior quest is turned in).
- Content references: every giver NPC, objective target, item reward and i18n key exists in ru/en.

Fixtures: pure data/fs suite via the loader; no DB. Content-integrity contract for the quest catalogue.
