# 58 — Helper robot guide & compact quest/contract art

Generated in Qwen chat (Qwen-Image 3.0, `1:1`, 2048×2048) on 2026-12-16 for
v0.94. Human originals stay in `import/`; runtime files are written only to
`client/assets/`.

## Sources

- `import/helper_guide_atlas_4x4.png` — 2048×2048 RGBA, 4×4 icon atlas on a
  dark magenta background. Last cell (bottom-right) carries the Qwen watermark
  over the lower part of the keycap; the runtime cutter clears rows `>= 356`
  of that cell before cutting.
- `import/helper_robot_illustration.png` — 2048×2048 RGBA workshop key art of
  the helper robot «Интеграл-М». Qwen watermark sits in the bottom-right corner.

## Icon atlas (4×4, left→right, top→bottom)

| Row | Col 1 | Col 2 | Col 3 | Col 4 |
| --- | --- | --- | --- | --- |
| 1 | `quest_prologue` (signpost) | `quest_story` (book) | `quest_profession` (wrench + hammer) | `quest_faction` (shield + banner) |
| 2 | `quest_side` (satchel + scroll) | `contract_cargo` (crate) | `contract_kill` (crossed swords + target) | `contract_repair` (wrench + broken robot) |
| 3 | `contract_caravan` (truck) | `mech_combat` (crossed guns + shield) | `mech_survival` (campfire + medkit + bread) | `mech_city` (city gate + rising coin) |
| 4 | `mech_craft` (anvil + backpack) | `mech_inventory` (backpack + tools) | `mech_travel` (map + compass + flag) | `mech_hotkeys` (keycap + lightning + gear) |

Prompt used:

```text
Create ONE 2048x2048 PNG game UI icon sprite sheet, exact 4x4 grid, 16 equal
512x512 cells, flat solid magenta #FF00FF background everywhere. Post-apocalyptic
wasteland UI icons, hand-painted chunky icons, bold silhouettes readable at
48x48, rusted steel and brass, amber highlights, dark teal accents, thick dark
outline, warm colors only, no purple or violet. Each icon centered with generous
padding inside its cell, nothing crosses cell borders. No text, no letters, no
numbers, no labels, no frames, no grid lines, no shadows on background, no
watermark, no thin wires, no tiny micro details. Panels left to right, top to
bottom. Row 1: wooden signpost with flag (quest prologue), open thick book with
glowing star (story quest), crossed wrench and hammer with gear (profession
quest), shield with banner flag (faction quest). Row 2: satchel with scroll
(side quest), shipping crate with checkmark seal (cargo contract), crossed
swords over target (kill contract), wrench over broken robot head (repair
contract). Row 3: frontier truck on road (caravan contract), crossed guns and
shield (combat mechanics), campfire with medkit and bread (survival mechanics),
proud city gate with rising coin (city prosperity). Row 4: anvil with hammer
and backpack (crafting), leather backpack with tools (inventory), folded map
with compass and flag (travel), blank keyboard keycap with lightning bolt and
gear (hotkeys).
```

## Robot illustration prompt

```text
Create ONE square 2048x2048 painterly game key-art illustration, full-bleed,
no text, no letters, no watermark, no frame. A friendly wasteland helper robot
named Integral-M: chunky retro-Soviet brass and olive-green repair robot with a
round CRT head, two warm amber lens eyes, a small tool belt and a leather-bound
guidebook held in one hand, welcoming helpful pose. Cozy workshop corner behind
it: wooden desk with radio and tools, warm hanging lamp, pinned wall map, spare
robot parts, soft amber lighting with deep teal shadows, rusty post-apocalyptic
warm palette, crisp detailed brushwork, readable silhouette, no purple or
violet glow. Square composition, robot slightly left of center, art fills the
whole canvas.
```

## Runtime pipeline

1. `scripts/cut-helper-art.py` (requires `import/helper_guide_atlas_4x4.png`):
   - clears the bottom band (`y >= 356`) of the last atlas cell to its panel
     magenta to remove the Qwen watermark (the keycap base is trimmed cleanly);
   - calls `art_extraction/tools/sprite_tools.py cut-grid --cols 4 --rows 4
     --canvas-w 96 --canvas-h 96 --figure-h 88 --align center
     --despill-fringe`;
   - writes 16 icons to `client/assets/icons/ui/guide/<name>.png` (96×96 RGBA).
2. Human/agent crops for the two robot images (reproducible with Pillow):
   - `client/assets/icons/ui/guide/helper_robot.png` — 96×96 RGBA crop of the
     robot head from `import/helper_robot_illustration.png` (box 470,220,1020,770
     scaled to 96×96);
   - `client/assets/npcs/robot_helper.png` — 128×128 RGB portrait from the same
     head crop;
   - `client/assets/helper/helper_robot.png` — 640×640 RGB cleaned illustration:
     `python3 art_extraction/tools/clean_watermark.py
     import/helper_robot_illustration.png --box 0.74,0.85,0.995,0.995
     --out client/assets/helper/helper_robot.png --size 640x640`
     (diffusion-fill removes the bottom-right Qwen mark over the dark floor).

## Wiring

- `client/js/screens/quests.js` uses `quest_<category>.png` card art, NPC
  portraits, objective icons and reward item icons from `icons.js`.
- `client/js/screens/contracts.js` maps contract category → `contract_*.png`,
  shows repair-target art from `client/assets/repair/` and reward chips.
- `client/js/screens/helper.js` uses `mech_*.png`, `quest_story.png`,
  `quest_faction.png`, `helper_robot.png` and the hero illustration.
- Server APIs (`server/api/quest.ts`, `server/api/contracts.ts`) enrich reward
  items with `nameKey`/`icon`/`iconImage`, fetch objectives with
  `targetIconImage`, and contracts with `kind`/`targetNameKey`.
