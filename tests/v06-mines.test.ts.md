Pins mines: data schema, depth scaling, run graph, battlefield crates and API.

- Data: 10x10 graph with a safe entrance and increasing packs; asymmetric graphs and missing safe entrances are rejected by the schema.
- Depth scaling raises level/hp/damage without touching the base template; a cell pool expands to the requested pack size.
- Runs: enter at cell 0, moving into an uncleared cell starts its fight; the deepest cell can field eight scaled NPCs; retreat returns to cell 0 keeping cleared cells.
- Crates: spawn only on a roll, pay loot only after being opened, and cannot be opened from range.
- API: the catalog hides mob ids; /next is refused for mines (move instead); a mine cannot be exited away from cell 0; cleared cells persist.

Fixtures: port-0 Fastify (dungeon routes), :memory: DB, real startBattle/processBattleAction, fs-loaded data/i18n.
