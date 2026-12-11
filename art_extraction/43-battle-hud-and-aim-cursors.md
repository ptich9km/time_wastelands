# Art 43 — боевой HUD и курсоры прицела

Два квадратных листа 2048×2048, плоский chroma-фон, нарезка `sprite_tools.py`.
Промты проверены на Qwen: `battle_icon.png` пришёл с чистой `#FF00FF`,
`HUD_icon.png` — на тёмно-малиновом `#AF2B61`-подобном фоне (детектор
`dark_magenta` в `sheet_alpha()` его ловит, `--despill-fringe` не ест красные
маркеры).

## 1. Иконки боевого HUD — `import/battle_icon.png`

4×4 сетка, 12 иконок в трёх рядах, четвёртый ряд пустой (там водяной знак —
в нарезку не попадает).

| | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| ряд 1 | damage | range | penetration | ap |
| ряд 2 | magazine | reserve_ammo | caliber | leave_battle |
| ряд 3 | sound_on | sound_off | skip_turn | stance |
| ряд 4 | — | — | — | — |

Промт:

```
Create ONE square sprite sheet: 2048x2048 PNG, exact 4x4 grid of equal cells (512x512 each), game UI icon atlas.

STRICT STYLE RULES
- Flat solid magenta background #FF00FF, perfectly even, no gradient, no vignette.
- No text, no numbers, no labels, no letters, no watermarks, no grid lines, no shadows on the background.
- Each icon is centered in its cell and fills about 75% of the cell.
- Chunky, bold shapes with thick clean silhouettes; every icon must stay readable at 16x16 and 32x32 pixels.
- No thin elements: no wires, no chains, no needle-thin barrels, no micro details, no thin branches.
- Style: dark post-apocalyptic wasteland UI, rusty steel, scratched metal, bone, amber #FFCF4A accents and a little deep red #E04A3A; consistent lighting from top-left; slight worn texture inside the shapes.
- Objects in 3/4 view, symbols in straight front view. Consistent line weight.

GRID CONTENT (row by row, left to right):
Row 1:
1. Damage: a single bullet with a small burst/star impact flash.
2. Range: a circular crosshair with a short distance arc and a small chevron.
3. Penetration: a heavy arrow piercing through a metal plate.
4. Action points: a bold lightning bolt on a small gear.
Row 2:
5. Magazine: a pistol magazine with two visible brass rounds.
6. Reserve ammo: a stacked ammo box with bullets on top.
7. Ammo caliber: one single large cartridge standing upright.
8. Leave battle: a running soldier silhouette running to the right, clearly fleeing.
Row 3:
9. Sound on: a speaker with two sound waves.
10. Sound off: the same speaker with a bold diagonal slash.
11. Skip turn: bold double fast-forward chevrons.
12. Stance: a heavy armored boot, front view.
Row 4: leave empty (reserved for future icons).

Deliver a single 2048x2048 PNG with the 4x4 grid, nothing else.
```

Нарезка:

```bash
python art_extraction/tools/sprite_tools.py cut-grid import/battle_icon.png \
  --out import/battle_hud_icons --cols 4 --rows 4 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe \
  --names "damage,range,penetration,ap,magazine,reserve_ammo,caliber,leave_battle,sound_on,sound_off,skip_turn,stance,empty_a,empty_b,empty_c,empty_d"
```

Готовые файлы: `client/assets/icons/ui/<name>.png`.

## 2. Курсоры прицела — `import/HUD_icon.png`

3×3 сетка, 6 курсоров в двух рядах, нижний ряд пустой (водяной знак).
Хотспот — центр кольца, поэтому центр прицела пустой.

| | 1 | 2 | 3 |
|---|---|---|---|
| ряд 1 | aim_neutral | aim_head | aim_torso |
| ряд 2 | aim_arms | aim_legs | aim_blocked |
| ряд 3 | — | — | — |

Промт:

```
Create ONE square sprite sheet: 2048x2048 PNG, exact 3x3 grid of equal cells (683x683 each), aiming cursor atlas for a tactical hex battle.

STRICT STYLE RULES
- Flat solid magenta background #FF00FF, perfectly even; no gradient, no shadow, no text, no labels, no grid lines, no watermark.
- Each cursor is centered in its cell, round and symmetrical, about 70% of the cell size.
- Must stay sharp at 32x32: bold uniform strokes, thick black outer outline, no fine details, no anti-aliased hairlines.
- Palette: warm amber #FFCF4A ring and ticks, deep red #E04A3A marker, near-black #14100D outline.
- The center of every crosshair stays EMPTY (the hotspot points exactly at the target).
- Style: rough wasteland HUD reticle, slightly worn edges, but geometric and readable, same family as the game's dark UI.

GRID CONTENT (row by row, left to right):
Row 1:
1. Neutral crosshair: ring with four short ticks (top, bottom, left, right).
2. Head aim: same crosshair plus one red dot just above the ring centre.
3. Torso aim: same crosshair plus one red dot exactly in the centre.
Row 2:
4. Arms aim: same crosshair plus two red dots on the left and right of the ring.
5. Legs aim: same crosshair plus one red dot just below the ring centre.
6. Blocked target: the same ring with a bold red X across the middle (no other dots).
Row 3: leave empty (reserved).

Deliver a single 2048x2048 PNG with the 3x3 grid, nothing else.
```

Нарезка:

```bash
python art_extraction/tools/sprite_tools.py cut-grid import/HUD_icon.png \
  --out client/assets/cursors --cols 3 --rows 3 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe \
  --names "aim_neutral,aim_head,aim_torso,aim_arms,aim_legs,aim_blocked,empty_a,empty_b,empty_c"
```

`--despill-fringe`, а не `--despill`: полный despill выедает красные маркеры и
янтарные заливки. После нарезки проверить, что центр прицела прозрачный:
`aim_*.png` 32×32, hotspot 16 16.

## 3. Подключение в игре

- Оверлей оружия (`.battle-weapon-hud`): `damage`, `range`, `penetration`,
  `magazine`, `reserve_ammo`, `caliber`, `ap` (через `::before`).
- Карточка персонажа: `stance` в строке стойки, `sound_on`/`sound_off` на
  кнопке звука, `leave_battle` на «Покинуть бой», `skip_turn` на «Пропустить
  ход».
- Курсоры: `.battle-map-shell[data-aim='…'] .hex { cursor: url('/assets/cursors/aim_*.png') 16 16, crosshair }`;
  `aim_neutral` — для «По земле» и «Ракеты», `aim_blocked` пока лежит в
  запасе (для подсветки недоступной цели).
- Смена курсора: `syncAimCursor()` в `battle-map.js`, зажатые W/A/D/X.
