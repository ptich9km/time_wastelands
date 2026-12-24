# 65. Art atlases for the parental-control mini-games (2026-12-23)

Generated through the Qwen-Image 3.0 chat (Qwen3.7-Plus, `Create Image`,
format 1:1) on the work PC. The four source sheets live ONLY in `import/`
(gitignored, like every original art file), so they are not on GitHub.
If a machine does not have them, regenerate with the exact prompts below —
every one came out correct on the first try except where noted.

## Files and grid mapping

All sheets: 2048×2048 RGBA, exact 4×4 grid, 16 equal 512×512 cells, flat
solid magenta `#FF00FF` background, Soviet children's book illustration
style (1960s USSR poster palette, gouache look, thick dark brown outline).
The Qwen watermark sits on the last cell (bottom-right) of each sheet —
mask it during cutting, as usual.

### `import/pc_words_atlas1_4x4.png` — grade-1 word pictures

Cell order (left→right, top→bottom), each cell maps to one word-bank
`pictureKey` (`server/game/parental-control/words.ts`):

```
row1: ball(МЯЧ)      juice(СОК)     soup(СУП)      onion(ЛУК)
row2: beetle(ЖУК)    whale(КИТ)     sword(МЕЧ)     flower(САД)
row3: clock(ЧАС)     cheese(СЫР)    honey(МЁД)     crayfish(РАК)
row4: umbrella(ЗОНТ) cake(ТОРТ)     rose(РОЗА)     snake(ЗМЕЯ)
```

### `import/pc_words_atlas2_4x4.png` — more grade-1/2 word pictures

```
row1: toad(ЖАБА)     duck(УТКА)     goose(ГУСЬ)    melon(ДЫНЯ)
row2: skirt(ЮБКА)    soap(МЫЛО)     cloud(ТУЧА)    zebra(ЗЕБРА)
row3: sled(САНКИ)    pumpkin(ТЫКВА) plum(СЛИВА)    watermelon(АРБУЗ)
row4: doll(КУКЛА)    hare(ЗАЯЦ)     banana(БАНАН)  giraffe(ЖИРАФ)
```

Note: the `cloud` cell is drawn on a teal rounded-sky square — cut it as a
full-bleed tile or regenerate with "white cloud on plain magenta only".

### `import/pc_tiles_rewards_atlas_4x4.png` — number tiles and rewards

For «Цифровая змейка» (`number_snake`) cells and reward/decor art. All ten
digits came out correct on the first try.

```
row1: tile_1 tile_2 tile_3 tile_4
row2: tile_5 tile_6 tile_7 tile_8
row3: tile_9 tile_10 tile_blank star(red pentagonal)
row4: medal     gift      chest    pyramid_blocks
```

### `import/pc_words_atlas4_4x4.png` — grade-2/3 word pictures

```
row1: boar(КАБАН)         nest(ГНЕЗДО)   stone(КАМЕНЬ)   rocket(РАКЕТА)
row2: envelope(ПИСЬМО)    paper(БУМАГА)  cucumber(ОГУРЕЦ) swamp(БОЛОТО)
row3: space(КОСМОС)       swing(КАЧЕЛИ)  crown(КОРОНА)    ship(КОРАБЛЬ)
row4: train(ПАРОВОЗ)      tomato(ПОМИДОР) drum(БАРАБАН)   desert(ПУСТЫНЯ)
```

## Prompts

Shared preamble (identical in every request; only the row lists differ):

```text
Create ONE 2048x2048 PNG game picture sprite sheet, exact 4x4 grid, 16
equal 512x512 cells, flat solid magenta #FF00FF background everywhere.
Soviet children's book illustration style, 1960s USSR poster palette:
warm red, golden yellow, teal blue, cream, olive green, thick dark brown
outline, chunky friendly shapes readable at 96x96, painted gouache look.
One simple object per cell, centered with generous padding, nothing
crosses cell borders. No text, no letters, no numbers, no labels, no
frames, no grid lines, no shadows on background, no watermark, no thin
wires, no tiny micro details, no purple or violet colors inside objects.
Panels left to right, top to bottom.
```

- Atlas 1 rows: `red rubber ball with stripe, glass of orange juice with
  straw, plate of hot soup with steam, whole onion with green sprout /
  green flying beetle, big blue whale with water fountain, knight sword
  with golden guard, flowering garden with small tree and fence / round
  wall clock showing hands, wedge of yellow cheese with holes, jar of
  golden honey with wooden dipper, red crayfish with claws / opened
  umbrella with rain drops, cream birthday cake with one candle, single
  red rose with stem and leaf, friendly green snake coiled.`
- Atlas 2 rows: `green toad sitting, white duck with orange beak, white
  goose with long neck, yellow melon slice / blue skirt, pink bar of soap
  with foam, big white cloud in blue rounded sky, zebra standing with
  black stripes / wooden winter sled with runners, orange pumpkin with
  stem, purple plum with leaf, half of a red watermelon with seeds / rag
  doll with bow, grey hare with long ears, yellow banana, tall giraffe
  with spots.`
- Tiles/rewards sheet: same preamble but "wooden painted tiles and
  rewards, Soviet vintage school style" and `no words` (digits allowed):
  `square wooden tile with one big painted digit 1..4` (row 1), `5..8`
  (row 2), `wooden tile with digit 9, wooden tile with digits 10, blank
  wooden tile with empty face, red pentagonal star` (row 3), `golden
  medal with star and ribbon, red gift box with golden ribbon bow, open
  wooden treasure chest with gold, small wooden pyramid of three stacked
  blocks` (row 4).
- Atlas 4 rows: `wild boar pig with tusks, bird nest with eggs on a
  branch, big grey boulder stone, retro rocket flying with flames / paper
  envelope with letter, blank white paper sheet with folded corner, green
  cucumber, swamp pond with reeds / starry night sky with planet and
  stars, playground swing seat on ropes, golden royal crown, sailing ship
  with sails on waves / vintage steam locomotive train, red tomato on a
  vine, big drum with drumsticks, sandy desert with cactus and sun.`

## Qwen chat traps (hit twice this session)

- After clicking `Download`, the lightbox does not close via the scripted
  `esc`, and a click aimed at the composer input lands on the image and
  flips the composer into **Create Video** (HappyWan, ~30 credits) with
  the sheet attached as reference; the typed prompt is swallowed and
  nothing is submitted. Recovery: reload the page with the browser
  ↻ button (F5 is not in `gui_ctl.py`'s keymap), which resets the composer
  to Create Image / Qwen-Image 3.0 / 1:1, then re-send.
- Close the "Explore more" template panel (its ✕) before typing, or it
  overlays the chat.

## Next steps (not started)

1. Cut the sheets into `client/assets/parental/` (chroma key with
   `--despill-fringe`, mask the last-cell watermark), 96×96 per cell.
2. Map cells to `pictureKey` in `client/js/screens/parental-control/pictures.js`
   (real art replaces the current inline SVGs; the SVGs stay as fallback).
3. **Do NOT ship `tile_1..tile_10`** (v1.75.4): glyphs must never be baked
   into art — the child has to read the digit/letter itself, and a fixed
   color per value invites memorizing "green = 6". The game paints live
   text digits over `tile_blank.png` with a fresh random color per render
   from a palette without yellow (yellow washes out on the parchment).
   The `cut-parental-atlases.py` cells list keeps `None` for those slots.
