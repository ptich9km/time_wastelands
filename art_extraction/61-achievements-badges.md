# 61 — Achievements badge atlas (v1.76)

Result: 7 live 96×96 RGBA badges in `client/assets/icons/ui/achievements/`
(`combat`, `wealth`, `world`, `quests`, `craft`, `emblem`, `crown`), cut from
one Qwen sheet. No glyphs anywhere — digits/letters must never be baked into
art (the child/player reads live text, not a color code).

## Sheet contract

- `import/achievements_badges_atlas_4x4.png` — 2048×2048 (1:1), 4×4 grid of
  512 px panels, flat magenta chroma key, last cell deliberately plain
  magenta (Qwen watermark slot), no text/labels/grid lines.
- Row 1: crossed swords over red star (`combat`), coin chest (`wealth`),
  expedition map + compass (`world`), scroll with wax seal (`quests`).
- Row 2: soviet medal (`service`, reserve), anvil + hammer (`craft`), iron
  padlock (reserve), golden laurel crown (`crown`).
- Row 3: bronze / silver / gold laurel wreaths (reserve — tier rings), torch
  (reserve).
- Row 4: hiking boot, handshake, star medal (`emblem`), empty watermark cell.
- No purple/violet inside icons (chroma-key trap): violet interiors would be
  eaten by the flood fill; use `--despill-fringe` only, never full `--despill`.

## Cut

```
python3 scripts/cut-achievements-art.py
```

Modelled on `scripts/cut-leaderboard-art.py`: `sprite_tools.py cut-grid`
`--canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill-fringe`.
The watermark slot is NOT passed to `--names` because sprite_tools fails the
run on empty cells. The script cleans the last cell's lower band anyway.

## Client wiring

`client/js/screens/achievements.js` `GROUP_ICONS` maps the six groups, the
title art uses `emblem`. Emoji fallbacks (`🏅`, `🔒`) apply if a file is
missing. Locked cards get `filter: grayscale(1)`; tier color comes from CSS
borders (`tier-1/2/3`), not from baked art. `tests/client-v176-achievements.test.js`
pins the seven file names and 96×96/RGBA format.
