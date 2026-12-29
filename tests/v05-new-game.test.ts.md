Pins the new-game experience chain.

- A new character starts with no inventory and no money; wake_up grants jacket/pipe/bandages; arena_trial pays no tags; the four faction starter pistols cost 50 tags.
- The workshop training catalog does not duplicate the four weapon-choice recipes; the chosen weapon recipe is granted and the workshop quest completes.
- The Arena is repeatable in the start city with an equipped weapon and no active trial required.

Fixtures: port-0 Fastify (battle routes) for the arena part, otherwise entity-level quests/craft/inventory on :memory: DB, fs-loaded data/i18n.
