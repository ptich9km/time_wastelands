# 60 — Compact UI icons (shop departments, faction/lobby/perks headers)

Generated in Qwen chat (Qwen-Image 3.0, `1:1`, 2048×2048) on 2026-12-17 for
v0.97. Human original lives in `import/ui_compact_icons_atlas_4x4.png`;
runtime frames live in `client/assets/icons/ui/compact/`.

## Prompt

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF
background everywhere. Panels 1-15 contain chunky wasteland game UI icons, one
centered per cell about 72 percent of the cell; panel 16 MUST be pure flat
magenta #FF00FF and empty. Thick dark outline, clean bold shapes readable at
24x24 and 32x32, dark post-apocalyptic palette: amber #FFCF4A, steel #8A8A7A,
rust #7A3B2A, green #97D174, psi violet #8A6BFF, red #E04A3A. No text, letters,
numbers, frames, grid lines, shadows, watermark or thin details.
Row 1: 1. wooden supply crate with medkit and bullets (ordinary shop goods).
2. tattered faction war banner with round gold medal and red ribbon (faction
war goods). 3. military enlistment office building with star and shield emblem.
4. crossed faction flags over a star badge (faction header).
Row 2: 5. three player silhouettes with radio waves (LAN lobby header).
6. golden laurel medal with bright star (perks header).
7. crossed sword and combat knife over an orange burst (combat perk branch).
8. steel shield with a green heart emblem (survival perk branch).
Row 3: 9. speech bubble with gold coins (social perk branch).
10. military medal with chevrons and star (military perk branch).
11. glowing violet brain and eye (psi perk branch).
12. stack of army tags and coins (wallet).
Row 4: 13. open supply chest with medkit, ammo and gear (military office store).
14. rolled blueprint scroll with a small star seal (military office blueprints).
15. war banner with crossed rifles and token coins (front tokens).
16. pure flat magenta #FF00FF, empty.
```

## Runtime frames (4×4, row-major)

| Row | Col 1 | Col 2 | Col 3 | Col 4 |
| --- | --- | --- | --- | --- |
| 1 | `shop_regular` | `shop_faction` | `shop_office` | `faction_header` |
| 2 | `lobby_header` | `perks_header` | `branch_combat` | `branch_survival` |
| 3 | `branch_social` | `branch_military` | `branch_psi` | `wallet` |
| 4 | `office_store` | `office_blueprint` | `faction_tokens` | reserved |

`scripts/cut-compact-ui-art.py` runs `art_extraction/tools/sprite_tools.py
cut-grid --cols 4 --rows 4 --canvas-w 32 --canvas-h 32 --figure-h 28 --align
center --despill-fringe` over the 15 named panels (the reserved 16th panel is
not cut), writing 32×32 RGBA PNGs to `client/assets/icons/ui/compact/`.

Used by `shop.js` (three store departments, office wallet/sections),
`faction.js` (header and blueprint section), `lobby.js` (header/toolbar) and
`perks.js` (header and five branch tabs).
