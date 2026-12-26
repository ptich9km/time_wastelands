# 66. Order for two more parental mini-game atlases (2026-12-27)

Follow-up to `art_extraction/65-parental-minigame-atlases.md`. The child's
account (`masha` / character `Masha`) plays at difficulty `1_1` (3–4 letter
words). Of the 50 `pictureKey` values reachable there, 24 already have painted
96×96 sprites from atlases 1/2/4 and **26 are still inline line-art SVGs**.
These two sheets replace those 26 plus the four most frequent SVG-only keys
from later difficulties (`book` 13 words, `factory` 8, `school` 3, `car` 3) —
**30 pictures total**, exactly 15 cells per sheet with the last cell reserved
for the Qwen watermark.

Verified against `server/game/parental-control/words.ts` (211 words, 149 keys),
`client/js/screens/parental-control/pictures.js` (`WORD_ART`, 48 painted keys)
and `game.db` (`parental_control_challenges`: 50 rows, all `1_1`).

## Format contract (identical to doc 65)

- **ONE 2048×2048 PNG per request, exact 1:1 square, exact 4×4 grid**, 16
  equal 512×512 cells, flat solid magenta `#FF00FF` background everywhere.
- Soviet children's book illustration style (1960s USSR poster palette:
  warm red, golden yellow, teal blue, cream, olive green), thick dark brown
  outline, chunky friendly shapes readable at 96×96, painted gouache look.
- One simple object per cell, centered with generous padding, nothing crosses
  cell borders. **No text, no letters, no numbers, no labels, no frames, no
  grid lines, no shadows on background, no watermark, no thin wires, no tiny
  micro details, no purple or violet inside objects.**
- Panels left→right, top→bottom. Cell 16 (bottom-right) is reserved for the
  generator watermark: leave it empty magenta, cutting skips it (`None`).

## Shared prompt preamble (paste first in each request)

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
Panels left to right, top to bottom. Leave the last (bottom-right) cell
empty magenta.
```

## Sheet 5 — `import/pc_words_atlas5_4x4.png`

Cell order (`pictureKey` → Russian word(s) → object description):

```
row1: house(ДОМ)         cat(КОТ, КОШКА)   forest(ЛЕС)          wolf(ВОЛК)
row2: mushroom(ГРИБ)     bridge(МОСТ)      window(ОКНО)         table(СТОЛ)
row3: chair(СТУЛ)        bread(ХЛЕБ)       water(ВОДА, ВОЛНА)   sea(МОРЕ)
row4: field(ПОЛЕ, ЛУГ)   river(РЕКА)       mountain(ГОРА)       [watermark]
```

Row descriptions to append after the preamble:

```text
Row 1: small wooden cottage with a red pitched roof, one window and a solid
door; orange tabby cat sitting with pointy ears and curled tail; dense green
pine and birch forest with a grassy clearing; grey wolf standing in profile
with a bushy tail.
Row 2: red fly agaric mushroom with white spots on green grass; arched wooden
bridge over a small blue stream; wooden window frame with two glass panes and
a flower pot on the sill; sturdy wooden table with four thick legs and a
red-and-cream cloth.
Row 3: simple wooden chair with a tall backrest; round crusty loaf of bread
with three slash marks; blue glass jug of clear water with a wide splash;
wide blue sea with white waves and a small sailboat near the horizon.
Row 4: golden wheat field with a dirt path and a haystack; winding blue river
between green banks with reeds; big grey rocky mountain with a snowy peak.
Last cell: empty magenta.
```

## Sheet 6 — `import/pc_words_atlas6_4x4.png`

```
row1: moon(ЛУНА)            fish(РЫБА)             snow(СНЕГ, ЗИМА)     smoke(ДЫМ)
row2: fox(ЛИСА)             ice(ЛЁД)               tree(ДУБ, ДЕРЕВО)    owl(СОВА)
row3: key(КЛЮЧ)             sky(НЕБО)              nut(ОРЕХ)            book(КНИГА и др.)
row4: factory(ЗАВОД и др.)  school(ШКОЛА и др.)    car(МАШИНА и др.)    [watermark]
```

Row descriptions to append after the preamble:

```text
Row 1: big yellow crescent moon with a few chunky stars; big blue fish with
orange fins and tail; friendly round snowman with a red scarf and snowflakes;
thick grey smoke puff rising from a short brick chimney.
Row 2: red fox with white chest and bushy white-tipped tail; chunky pale blue
ice block with glossy edges; broad green oak tree with a thick trunk and a
few acorns; round brown owl with big yellow eyes perched on a branch.
Row 3: big brass key with a round bow and chunky teeth; bright blue sky with
one big white cloud and a yellow sun; large brown hazelnut with its cap;
thick red hardcover school book with a white bookmark and no writing.
Row 4: red brick factory building with two short chimneys and puffing smoke;
cream stone schoolhouse with a red roof, wide door and small bell tower;
chunky red vintage car with round wheels and big headlights.
Last cell: empty magenta.
```

## Wiring after the PNGs arrive in `import/`

1. Sheets are already listed in `SHEETS` in `scripts/cut-parental-atlases.py`;
   once **both** PNGs are in `import/`, run `python scripts/cut-parental-atlases.py`
   to produce 30 new 96×96 RGBA PNGs in `client/assets/parental/words/`
   (the cutter asserts every sheet listed in `SHEETS` exists, so running it
   before the two downloads land will fail on the missing file).
2. Add the 30 keys to `WORD_ART` in
   `client/js/screens/parental-control/pictures.js`. The inline SVG entries in
   `PICTURES` stay as fallback for unknown keys.
3. `tests/client-v175-word-pictures.test.js` checks 96×96 PNG / `WORD_ART`
   parity; `tests/v178-parental-atlas-order.test.ts` pins this 30-key order.

## Qwen chat traps (from doc 65)

Always use *Create Image* / Qwen-Image 3.0 / **1:1**, close the "Explore more"
template panel before typing, and after `Download` reload the page (F5 / ↻)
if the composer flips to *Create Video* — do not send a second request with
the sheet attached as reference.

## Known debt this order does not fix

71 other `pictureKey` values (grades 2–5) remain inline SVG. Some long words
also reuse an abstract stand-in picture (`ОТВЕТ`, `ПРИМЕР`, `ДЕЛЕНИЕ` → `book`;
`ПРОИЗВОДСТВО` → `factory`; `ГЕОГРАФИЯ` → `mountain`). Painting these 30
objects makes grade-1 pictures clear; re-mapping abstract words needs a
separate word-bank pass.
