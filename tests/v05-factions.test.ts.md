Pins faction standing, contracts and patrol battles.

- A new character gets one free Soviet weapon and a 0/3 attack contract; standing follows the X4 curve (cap 40, floor -100).
- Killing pays contract progress and loses victim reputation; the third kill pays the reward and resets the contract.
- A locked weapon lot cannot be bought below the reputation threshold; the shop API serves unlocked flags and faction state; attacking starts a patrol battle and defers reputation to victory.
- Alliance pairs exist in the faction table; road patrols roll only on the encounter chance; v1.51 invariant: faction base shops sell starter blueprints, not ready guns; each faction has a free default pistol.

Fixtures: port-0 Fastify (shop+faction routes), :memory: DB, fs-loaded data/i18n.
