# add-reserve-mob-species.py

v1.07: wires the five reserve species from art_extraction/24 section 5
(`rad_slug`, `tunnel_worm`, `scrap_drone`, `ghoul_stalker`, `hive_matriarch`):
adds mob entries with stats/loot/abilities, RU/EN i18n, and spawn rows in
`data/world.json` (max 2 for the small species, 1 for the stalker).

- Also generates runtime art procedurally with PIL: 48x48 animation clips for
  ordinary mobs (`client/assets/mobs/<id>/`, idle/walk/attack/death) and 192x192
  6x6 clips for the boss (`client/assets/bosses/hive_matriarch/`), plus base
  and golden 48x48 icons.
- Golden variants are produced by invoking
  `art_extraction/tools/gold_variant.py` as a subprocess (`check=True`).
- Idempotent: existing mob entries are kept; spawn rows appended once; art
  files are overwritten (`--force` only affects gold variants).
- Overwrites i18n values unconditionally each run.
