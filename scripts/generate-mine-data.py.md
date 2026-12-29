# generate-mine-data.py

Generates the v0.11 mine locations from the TZ mine catalog port (fixed MINES
table): adds locations with coords/theme/radiation/mob pools/bosses/loot to
`data/world.json`, writes the mine catalog and dungeon/blockade i18n keys.

- Source of truth is the in-script table (id, region, coords, minLevel,
  dangerBand, theme, mobs, boss, loot, gateway, chain edges, optional existing
  dungeon link).
- Idempotent: updates existing generated locations/keys, keeps legacy mine
  locations, never duplicates graph edges.
- Writes i18n with `sort_keys=True` (note: this re-sorts the whole ru/en
  files, so diffs can look larger than the change).
- Outputs: `data/world.json`, mine catalog data, `data/i18n/{ru,en}.json`.
- Run from the repo root; safe to re-run.
