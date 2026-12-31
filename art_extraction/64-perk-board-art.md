# Perk board art (v1.64)

Two Qwen Image 3.0 sheets provide the branch backdrops and perk icons.

- `import/perk_branches_atlas_3x2.png` — 2048x2048 RGB, 3 columns x 2 rows,
  full-bleed painted panels in reading order: combat, survival, social,
  military, psi; panel 6 is flat dark teal with the Qwen watermark. Runtime
  crops: `client/assets/perks/bg_{combat,survival,social,military,psi}.png`
  (512x768, cover).
- `import/perk_icon_atlas_4x4.png` — 2048x2048 RGBA, 4x4 grid on flat
  `#FF00FF`: row 1 crossed swords, crosshair, burst, lightning; row 2 shield,
  heart, coin, book; row 3 rifle, axe, medkit, boot; row 4 psi, backpack,
  pickaxe, skull(last cell has the Qwen watermark and is unused). Runtime:
  `client/assets/icons/perks/<name>.png` 64x64 RGBA (15 icons; monster damage
  uses the existing `guide/contract_kill.png`).

Rebuild both from the source atlases with:

```bash
python3 scripts/cut-perk-art.py
```

The script runs `sprite_tools.py cut-grid --canvas-w 64 --canvas-h 64
--figure-h 58 --align center --despill-fringe` for the icons and Lanczos-crops
the backdrops. Prompts are recorded below.

## Backdrops prompt

```text
Create ONE 2048x2048 PNG game UI sprite sheet, exact 3 columns x 2 rows, six equal 682x1024 portrait panels, full-bleed painted dark post-apocalyptic wasteland talent-tree backgrounds. Five used panels in reading order: panel 1 COMBAT - ruined battlefield at dusk with scattered bullets, smoke, red-orange embers and a central cracked steel emblem of crossed blades; panel 2 SURVIVAL - overgrown ruined field hospital and dead forest, green glow, mushrooms and bandages, central emblem of a shield with a heart and leaf; panel 3 SOCIAL - warm amber wasteland trading post with crates, coins, lantern and hanging scales, central emblem of a handshake and coin; panel 4 MILITARY - cold blue steel bunker hall with banners, stars, rank medals and chevrons, central emblem of a crown and chevrons; panel 5 PSI - deep teal-cyan mindscape with glowing brain, floating crystals and energy arcs, central emblem of an eye and spiral. Panel 6 MUST be completely flat solid dark teal #102421 and empty. Dark moody painted backgrounds, soft radial vignette so center glows and edges darken, chunky readable shapes, painterly wasteland concept art, same art style across all panels, colors distinct per panel: combat red-orange, survival green, social amber-gold, military steel blue, psi teal-cyan. No characters, no people, no text, no letters, no numbers, no grid lines, no frames, no UI elements, no watermark. Each panel fills its entire cell edge to edge.
```

## Icons prompt

```text
Create ONE 2048x2048 PNG game UI icon sprite sheet, exact 4x4 grid, 16 equal 512x512 cells, flat solid magenta #FF00FF background everywhere. Sixteen chunky post-apocalyptic wasteland perk icons in reading order left to right, top to bottom: row 1 crossed steel swords, aiming crosshair reticle, explosive hit burst star, bright blue lightning bolt; row 2 steel shield, red heart with armor plate, gold coin with up arrow, open book with gold star; row 3 battle rifle with muzzle flame, heavy battle axe, green medkit with white cross, running boot with speed lines; row 4 glowing cyan psi brain with an eye, sturdy brown backpack, pickaxe with ore chunk, menacing skull. Bold thick dark outlines, simple centered silhouettes readable at 48x48, wasteland rusted steel and brass with bold accent colors, no purple or violet, each icon fully inside its cell with padding, nothing crosses cell borders. No text, no letters, no numbers, no labels, no frames, no grid lines, no shadows on background, no watermark, no thin wires or tiny details.
```

## Per-chain icon atlases (v1.99.5)

Three Qwen Image 3.0 sheets replace the shared 15-icon effect mapping with a
dedicated icon per perk chain (68 of 69; `rank_private` falls back to the
effect icon):

- `import/perk_icons_atlas_a_5x5.png` — 5x5, chains aimed_shot..magnate.
- `import/perk_icons_atlas_b_5x5.png` — 5x5, chains marksman..rich_man (the
  piggy bank / gold ingot cells are spares, not cut).
- `import/perk_icons_atlas_c_5x6.png` — 5x6, rifle_precision..well_fed plus
  redrawn bright-pink psi brains and the magnate redo (atlas A's magnate cell
  carried the Qwen watermark). The psi redraw needs
  `--keep-magenta-object --tol 55`: the sheet's background shifted darker in
  download and the dark-magenta heuristic ate the pink brains otherwise.
  Note: the last three psi icons sit in row 6, not row 5 — the model left two
  empty cells in row 5.

Rebuild with sprite_tools cut-grid per atlas (names list in
`client/js/screens/perks.js` CHAIN_ICONS). Qwen watermark sat in an empty
cell this time.
