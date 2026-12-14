# 53 — Иконки пищевых баффов (статика) и анимация блюд

## Зачем

В инфо-баре на кукле персонажа и в подсказках показываются только текстовые
статы и статичная иконка блюда. Нужны компактные иконки характеристик и
баффов для инфо-бара/тултипов, а также 4-кадровая анимация для 4 блюд
(пар у похлёбок/настоя, тёплый блик у лепёшек) — для инфо-бара и карточек в
меню кулинарии.

## Контракт

| Параметр | Статичные иконки статов и баффов | Анимированные блюда |
|---|---|---|
| Файл-исходник | `import/buff_stat_icons_atlas.png` | `import/dish_anim_atlas.png` |
| Формат | **1:1, 2048×2048 PNG** | **1:1, 2048×2048 PNG** |
| Сетка | 4×4, ячейка 512×512 | 4×4, ячейка 512×512 |
| Занятые панели | 1–12, 13–16 запас | 1–16 (4 блюда × 4 кадра) |
| Рантайм | 32×32 RGBA в `client/assets/icons/buffs/` | 96×96 RGBA в `client/assets/fx/food/` |
| Фон | плоская маджента `#FF00FF` | плоская маджента `#FF00FF` |
| Нарезка | `cut-grid --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe` | `cut-grid --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill-fringe` |

## 1. Статичные иконки — `import/buff_stat_icons_atlas.png`

4×4, 12 занятых панелей + 4 пустых (16-я под водяной знак). Толстый тёмный
контур, чанки-силуэт, читаемо на 20–32 px; палитра тёплая: янтарь, сталь,
зелёный, красный, пси-фиолетовый.

| # | Имя | Что на иконке |
|---:|---|---|
| 1 | `stat_str` | сжатый кулак / мускулистая рука, янтарно-стальная |
| 2 | `stat_agi` | лёгкий беговой ботинок с короткими штрихами скорости |
| 3 | `stat_int` | раскрытый глаз с бликом (интуиция) |
| 4 | `stat_end` | сердце в стальном ободе / щит-сердце |
| 5 | `stat_per` | прицельная линза/глаз в перекрестии (восприятие) |
| 6 | `stat_intel` | мозг/лампочка с шестерёнкой (интеллект) |
| 7 | `buff_food` | миска с паром и ложка |
| 8 | `buff_hp` | красное сердце с белым плюсом |
| 9 | `buff_ap` | жёлтая молния |
| 10 | `buff_psi` | фиолетовая спираль/глаз psi |
| 11 | `buff_regen` | зелёный лист с плюсом |
| 12 | `buff_exp` | золотая звезда с маленькой стрелкой вверх |
| 13–16 | — | пустая маджента (запас; 16-я под водяной знак) |

## 2. Анимированные блюда — `import/dish_anim_atlas.png`

4 колонки — 4 кадра бесшовного цикла; ряды — блюда. Форма посуды/еды не
меняется между кадрами; движутся только пар, пузырьки и блики. Вид 3/4
сверху, как у статичных иконок блюд.

| Ряд | Панели | Анимация |
|---|---|---|
| 1 | 1–4 | `mushroom_stew_0..3` — густая грибная похлёбка в миске, два завитка пара поднимаются и меняют форму, по поверхности пробегает блик |
| 2 | 5–8 | `meat_stew_0..3` — мясное рагу в тёмной миске, пар и лёгкие пузырьки |
| 3 | 9–12 | `herb_tea_0..3` — эмалированная кружка с настоем, два завитка пара и отблеск на ободке |
| 4 | 13–16 | `root_flatbread_0..3` — стопка лепёшек в ткани, тёплый золотистый блик и 2–3 крошки-искры |

## 3. Компактные промты для Qwen/Kimi (по одному листу)

### Лист 1 — статичные иконки статов и баффов

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. Panels 1-12 contain chunky wasteland game UI icons, one centered per cell, about 72% of the cell; panels 13-16 MUST be pure flat magenta #FF00FF and empty. Thick dark outline, clean bold shapes readable at 20x20 and 32x32, warm post-apocalyptic palette: amber #FFCF4A, steel #8A8A7A, green #97D174, red #E04A3A, psi violet #8A6BFF. No text, letters, numbers, frames, grid lines, shadows or thin details.

Row 1:
1. Strength: clenched fist / muscular arm.
2. Agility: light running boot with short speed strokes.
3. Intuition: open eye with a bright glint.
4. Endurance: heart inside a steel ring / heart shield.

Row 2:
5. Perception: target lens/eye inside a crosshair.
6. Intellect: lightbulb with a small gear inside.
7. Food buff: steaming bowl with a spoon.
8. HP buff: red heart with a white plus.

Row 3:
9. AP buff: bold yellow lightning bolt.
10. Psi buff: glowing violet spiral/eye.
11. Regeneration buff: green leaf with a plus.
12. Experience buff: golden star with a small upward arrow.

Row 4: pure flat magenta #FF00FF, empty.
```

### Лист 2 — анимированные блюда

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. All 16 cells are used. 4 rows x 4 columns of looping cooked dish game icons, one dish per cell, centered, about 70% of the cell, 3/4 top view, chunky readable shapes, clean cel shading, thick dark outline, warm post-apocalyptic palette, readable at 96x96. No text, letters, numbers, frames, grid lines, background shadows, hands or characters. Within each row keep the dish shape identical across the 4 frames; animate only steam curls, tiny bubbles and warm highlights for a seamless loop.

Row 1 (frames 1-4): MUSHROOM STEW: metal bowl of thick gray-brown mushroom stew, two thick steam curls rising and shifting, small surface highlight.
Row 2 (frames 5-8): MEAT STEW: dark bowl of reddish-brown meat stew with chunky pieces, two steam curls and tiny bubbles.
Row 3 (frames 9-12): HERB TEA: chipped white enamel mug with green-brown tea, two thick steam curls and a shine on the rim.
Row 4 (frames 13-16): ROOT FLATBREAD: stack of thick golden flatbreads wrapped in coarse cloth, warm golden sheen and 2-3 tiny crumb sparkles.

No text, no letters, no numbers, no watermark.
```

## 4. Нарезка после получения

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/buff_stat_icons_atlas.png --out client/assets/icons/buffs \
  --cols 4 --rows 4 \
  --names stat_str,stat_agi,stat_int,stat_end,stat_per,stat_intel,buff_food,buff_hp,buff_ap,buff_psi,buff_regen,buff_exp \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/dish_anim_atlas.png --out client/assets/fx/food \
  --cols 4 --rows 4 \
  --names mushroom_stew_0,mushroom_stew_1,mushroom_stew_2,mushroom_stew_3,meat_stew_0,meat_stew_1,meat_stew_2,meat_stew_3,herb_tea_0,herb_tea_1,herb_tea_2,herb_tea_3,root_flatbread_0,root_flatbread_1,root_flatbread_2,root_flatbread_3 \
  --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill-fringe
```

Подключение: иконки статов — в `.char-doll-buff` и тултипы
`statBreakdown`; анимированные блюда — в инфо-бар куклы (4 кадра, 6 fps) и
в панель кулинарии/карточки рецептов.
