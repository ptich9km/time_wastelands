Pins hand-in fetch quests that consume the required items.

- radio_deal removes the rare_crystal on turn-in; quarry_supply consumes both electronics and the crystal.
- Craft tutorials keep the crafted item (non-consuming); consumption rolls back when the reward does not fit.
- The data marks hand-in quests as consuming and craft tutorials as non-consuming.

Fixtures: :memory: DB, inventory + quest helpers, fs-loaded data; no HTTP server.
