Pins the boot-time data and i18n foundation: `loadGameData`/`crossValidate` and the i18n dictionary loader.

- `t()` substitutes parameters and returns `[missing:key]` for unknown keys.
- `crossValidate()` accepts the real `data/` files and rejects dangling references (unknown `mobId` in a spawn table).
- `loadI18n()` fails on differing ru/en key sets and loads matching dictionaries.

Fixtures: no DB or server; data is fs-loaded from `data/` through the schema loader. Gotcha: failures here mean the data files themselves are invalid, not the game logic.
