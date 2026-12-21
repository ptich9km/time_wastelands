# Armor zone and protection icons (v1.59)

Compact armor stats use small icons instead of a long word list in item cards,
tooltips and recipe scroll pages.

- Source atlas: `import/zone_protection_icons_atlas_3x3.png` (2048x2048 RGBA,
  generated in Qwen Image 3.0, 3x3 grid, flat `#FF00FF` chroma background).
- Runtime icons: `client/assets/icons/ui/stats/{head,torso,arms,legs,physical,energy,radiation}.png`
  at 32x32 RGBA, cut with `sprite_tools.py cut-grid`.
- Used by `armorStatsHtml()` in `client/js/item-stats.js`: zone icons per hit
  zone plus a type icon per row. Values are colored by protection type:
  physical white `#ffffff`, energy (laser/plasma) blue `#5cb8ff`, radiation and
  poison green `#6fe083`.

## Cut command

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/zone_protection_icons_atlas_3x3.png \
  --out client/assets/icons/ui/stats --cols 3 --rows 3 \
  --names head.png,torso.png,arms.png,legs.png,physical.png,energy.png,radiation.png,_empty_a.png,_empty_b.png \
  --canvas-w 32 --canvas-h 32 --figure-h 29 --align center --despill-fringe
```

Panels 8 and 9 are empty; the Qwen watermark sits in the last empty cell and
is not part of any runtime icon.

## Prompt

```text
Create ONE 2048x2048 PNG game UI icon sprite sheet, exact 3x3 grid, 9 equal square cells, flat solid magenta #FF00FF background everywhere. Seven chunky post-apocalyptic wasteland UI icons in reading order, left to right, top to bottom: panel 1 armored helmet (head hit zone), panel 2 heavy chest vest (torso hit zone), panel 3 crossed armored forearm guards (arms hit zone), panel 4 armored boots and greaves (legs hit zone), panel 5 steel shield with a small crack (physical protection), panel 6 bright electric blue lightning bolt with a small spark (laser and plasma energy protection), panel 7 toxic green radiation trefoil symbol (radiation and poison protection). Panels 8 and 9 MUST stay completely flat magenta #FF00FF and empty. Icons are bold, thick dark outline, simple centered silhouettes readable at 20x20, steel, rust, brass, amber, bright blue and toxic green palette, no purple or violet. Each icon fully inside its cell with generous padding, nothing crosses cell borders. No text, no letters, no numbers, no labels, no frames, no grid lines, no shadows on background, no watermark, no thin wires or tiny details.
```
