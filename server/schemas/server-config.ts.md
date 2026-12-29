# server-config.ts

Zod schemas for the INI tuning file data/config/server.conf:
server (port/host/logLevel, secureCookies, trustProxy,
registration open/closed), `balance` and `spawn` (deep-partial
battle-config overlays), `load` (maxMobs, arena cooldown,
disconnected skip) and `actors` (world-agent counts + reseed).

Exports:
- `ServerConfigSchema` and section schemas; every section has
  defaults, so an empty/absent config is valid.
- `defaultServerConfig()` — parses `{}`.
- `deepMerge(base, override)` — recursive object overlay; arrays
  are replaced whole.
- `applyServerOverrides(battleConfig, config)` — deep-merges
  `balance` and `spawn` over the raw battle.json before
  BattleConfigSchema parses it, keeping battle.json the single
  source of truth (no parallel engine knobs).

Gotcha: balance/spawn values are untyped records here; unknown
keys are rejected only when the merged battle config is parsed.
