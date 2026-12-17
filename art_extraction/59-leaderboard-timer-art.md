# 59 — Leaderboard & PvP timer icon atlas

Generated in Qwen chat (Qwen-Image 3.0, `1:1`, 2048×2048) on 2026-12-17 for
v0.96. Human original lives in `import/leaderboard_icons_atlas_4x4.png`;
runtime frames live in `client/assets/icons/ui/leaderboard/`.

## Prompt

```text
Create ONE 2048x2048 PNG game UI icon sprite sheet, exact 4x4 grid, 16 equal
512x512 cells, flat solid magenta #FF00FF background everywhere. Post-apocalyptic
wasteland leaderboard and battle UI icons, hand-painted chunky icons, bold
silhouettes readable at 48x48, rusted steel and brass, amber highlights, dark
teal accents, thick dark outline, warm colors only, no purple or violet. Each
icon centered with generous padding inside its cell, nothing crosses cell
borders. No text, no letters, no numbers, no labels, no frames, no grid lines,
no shadows on background, no watermark, no thin wires, no tiny micro details.
Panels left to right, top to bottom. Row 1: golden trophy cup with star, bronze
medal with glowing star and ribbon, cracked skull inside aiming crosshair, stack
of army token coins with rising arrow. Row 2: brass stopwatch with clock face,
crossed swords with small shield, golden crown with laurel wreath, glowing
rising bar chart with arrow. Row 3: heavy heraldic shield, hourglass with
glowing sand, treasure chest with coins, tattered battle banner on spear. Row 4:
round target with arrow, leather resource sack with gear, armored gauntlet with
laurel, compass with star.
```

## Runtime frames (4×4, row-major)

| Row | Col 1 | Col 2 | Col 3 | Col 4 |
| --- | --- | --- | --- | --- |
| 1 | `trophy` | `experience` | `kills` | `economy` |
| 2 | `timer` | `pvp` | `crown` | `chart` |
| 3 | `shield` | `hourglass` | `chest` | `banner` |
| 4 | `target` | `resources` | `gauntlet` | `compass` |

`scripts/cut-leaderboard-art.py` clears the watermark band (`y >= 352`) of
the bottom-right compass cell and runs `art_extraction/tools/sprite_tools.py
cut-grid --cols 4 --rows 4 --canvas-w 96 --canvas-h 96 --figure-h 88
--align center --despill-fringe`, writing 16 96×96 RGBA PNGs to
`client/assets/icons/ui/leaderboard/`.

Used by `client/js/screens/leaderboard.js` (trophy header, experience/kills/
economy tabs), the topbar leaderboard button, and the `.battle-pvp-timer`
overlay in `battle-map.js` / `battle.css`.
