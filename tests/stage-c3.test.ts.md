Pins world.json content: the map graph and city roles.

- 23 locations (11 new) laid out on the 360x360 map; unique ids/coordinates; all connections bidirectional; road links form a non-grid layout; the graph is BFS-connected from the start town.
- Spawn/shop references resolve; every new location has ru/en name/description plus ambient keys with matching key sets.
- City roles: rusty_key is a shop city, caravan_stop is the full capital, hunter_camp stays a camp; danger and level ranges rise with distance.

Fixtures: pure data/fs suite via loadGameData/crossValidate.
