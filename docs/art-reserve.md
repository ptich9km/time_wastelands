# Reserve art inventory

Everything in `import/` is source-only and gitignored: this file is the memory
that survives a fresh checkout. When a reserve panel gets a runtime consumer, move
its row here to the "used" section and wire it in `data/` or the client.

Runtime art lives only in `client/assets/`; a cut panel that has no consumer stays
in `import/`.

## Interlude cards

Sheet: `import/interlude_cards.png`, 4×4 × 512 px, cut by
`scripts/cut-interlude-cards.py`, doc `art_extraction/44-interlude-cards.md`.

| Panel | Source name | Status | Use |
|---|---|---|---|
| 9 | `09_open_road` | used (`open_road`) | `interlude.open_road` |
| 10 | `10_ruins` | used (`ruins` → `ruin_cache`) | `interlude.ruin_cache` |
| 11 | `11_junkyard` | used (`junkyard` → `scrap_dealer`) | `interlude.scrap_dealer` |
| 12 | `12_mountain_pass` | reserve | mountain pass view |
| 13 | `13_barrels` | reserve | fuel dump / wasteland props |
| 14 | `14_overpass` | reserve | road bridge ambush |
| 15 | `15_railroad` | reserve | rail line travel scene |
| 16 | `16_watermark` | never ship | generator watermark |

## NPC portraits

`import/portraits_reserve/` and `import/guild_leaders/` (docs 17 and 21). Eleven
reserve faces each:

`reserve_caravan_guard`, `reserve_surgeon`, `reserve_spore_hermit`,
`reserve_radio_operator`, `reserve_scout`, `reserve_deserter`, `reserve_cultist`,
`reserve_hunter`, `reserve_trader_guard`, `reserve_mechanic`, `reserve_medic`.

## Backpacks

`import/atlas_backpacks.png` (doc 26). Cut but not shipped in
`import/backpack_icons/`: `reserve_frame`, `reserve_bedroll`, `reserve_map`.

## Battle HUD and item atlases

- `import/battle_icon.png` row 4 (`empty_a` … `empty_d`) — empty reserve panels.
- `import/HUD_icon.png` row 3 — empty reserve panels.
- `import/atlas_throwing_weapons.png`, `atlas_flare_guns.png`,
  `atlas_energy_weapons.png` (doc 12 §7) — unused panels are reserve for future
  throwables, flare guns and energy weapons.
- `import/atlas_ui_icons.png` — unused profession/faction circles.
- `import/atlas_recipe_scrolls.png` — spare scroll variants.

## Rule

Do not copy a reserve file into `client/assets/` "just in case". Runtime files
must have a reader (data id, manifest or code table), otherwise they ship dead
weight and later look like a bug.
