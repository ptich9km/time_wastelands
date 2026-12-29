# level_table.ts

Zod schemas for data/level_table.json: per-level reference rows.

Exports:
- `LevelRowSchema` — level, six stat values, cumulative
  `perkPoints`, `apMax`, `hpMax`, optional `xp` to reach the next
  level (levels 1-10 may keep the legacy
  `config.basePerLevel * level` fallback; 11+ are table-driven).
- `LevelTableSchema` — unique level numbers and a hard invariant:
  each row must satisfy `hpMax = 50 + 5*end` and
  `apMax = 15 + 2*end`, the same formulas as the character
  derivation. A row that drifts from them fails boot validation.

Types: `LevelRow`, `LevelTable`.

Note: rows are a reference build only — the free-point budget and
STAT_MAX make classic TZ-style high-level rows unreachable by
legal play (see scripts/sim.ts).
