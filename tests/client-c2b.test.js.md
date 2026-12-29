# client-c2b.test.js — companion

Node-only client suite pinning v0.2-C2b dungeon helpers (pure functions, no
DOM). The catalog now comes from `GET /api/dungeons`; only the client-side
pure parts are tested.

- `availableDungeons`: level filtering is per dungeon (a location with two
  dungeons can show both at sufficient level, one, or none), and other
  locations' dungeons never leak in.
- Lookup: `dungeonsAt` returns all dungeons of a location; `dungeonNameKey`
  resolves a failed run's dungeonId; unknown ids return null.
- Error codes: `DUNGEON_ERRORS` contains `no_character` and
  `already_completed`.

Gotchas: test names/headers contain historical Cyrillic-era strings in code
comments — assertions are on exported pure helpers only.
