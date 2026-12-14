# 46 — Статичные и анимированные курсоры сбора ресурсов

## Зачем

На боевой карте уже работает динамический курсор сбора ресурсов
(`client/js/battle/gather-cursor.js`, `client/assets/cursors/gather/`):
наведение на грибы, травы или ящик меняет курсор по состоянию —

- `far` — ресурс далеко, сначала нужно подойти;
- `blocked` — не хватает ОД;
- `ready` — 4-кадровый цикл свечения, ресурс можно собрать.

Сейчас это временные рантайм-кадры, собранные из игровых иконок скриптом
`scripts/gen_gather_cursors.py`. Ниже — заказ на рисованный арт в едином
стиле с курсорами прицела (арт 43): статичный лист и анимированный лист.

## Контракт

| Параметр | Статичный лист | Анимированный лист |
|---|---|---|
| Файл-исходник | `import/cursor_static_atlas.png` | `import/cursor_gather_anim_atlas.png` |
| Формат | **1:1, 2048×2048 PNG** | **1:1, 2048×2048 PNG** |
| Сетка | 4×4, ячейка 512×512 | 4×4, ячейка 512×512 |
| Занятые панели | 1–8 (8 курсоров), 9–16 запас | 1–12 (3 цикла × 4 кадра), 13–16 запас |
| Рантайм | 32×32 RGBA | 32×32 RGBA |
| Фон | плоская маджента `#FF00FF` | плоская маджента `#FF00FF` |
| Хотспот | `2 2` (острие стрелки) | `2 2` (острие стрелки) |
| Нарезка | `cut-grid --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe` | так же |

Важно: только `--despill-fringe` (или без despill). Полный `--despill` может
выесть красный крест и цветные искры.

## 1. Статичный лист — `import/cursor_static_atlas.png`

Каждый курсор — толстая янтарная стрелка-указатель остриём вверх-влево
(кончик в точке хотспота `2 2`), в правой нижней части — тёмный круглый
бейдж с толстой обводкой и иконкой ресурса. Толстые линии, тёмный контур
`#14100D`, янтарь `#FFCF4A`, зелёный `#97D174`, красный `#E04A3A`.
Читаемо на 32×32, никакого текста и тонких деталей.

| # | Имя файла | Что на панели |
|---:|---|---|
| 1 | `wild_mushroom_far` | стрелка + бейдж с грибом, тусклое серое кольцо (идти к ресурсу) |
| 2 | `wild_mushroom_blocked` | стрелка + бейдж с грибом, красное кольцо и жирный красный крест |
| 3 | `wild_herbs_far` | стрелка + бейдж с пучком трав, тусклое серое кольцо |
| 4 | `wild_herbs_blocked` | стрелка + бейдж с травами, красный крест |
| 5 | `crate_far` | стрелка + бейдж с металлическим ящиком, тусклое кольцо |
| 6 | `crate_blocked` | стрелка + бейдж с ящиком, красный крест |
| 7 | `pointer_default` | нейтральная янтарная стрелка без бейджа |
| 8 | `pointer_blocked` | янтарная стрелка с маленьким красным крестом у острия |
| 9–16 | — | пустая маджента `#FF00FF` (запас; 16-я под водяной знак) |

## 2. Анимированный лист — `import/cursor_gather_anim_atlas.png`

Тот же указатель и бейдж, но вокруг бейджа — пульсирующее зелёно-золотое
кольцо и 3–4 вращающиеся искры. Четыре кадра каждой строки — бесшовный
цикл: кольцо чуть ярче/толще, искры сдвигаются на четверть оборота.
Форма стрелки и бейджа во всех кадрах строки не меняется, дрожит только
свечение и искры.

| Ряд | Панели | Анимация |
|---|---|---|
| 1 | 1–4 | `wild_mushroom_ready_0..3` — цикл сбора гриба |
| 2 | 5–8 | `wild_herbs_ready_0..3` — цикл сбора трав |
| 3 | 9–12 | `crate_ready_0..3` — цикл открытия ящика/сбора ресурса |
| 4 | 13–16 | пустая маджента `#FF00FF` (запас/водяной знак) |

## Компактный промт для Qwen/Kimi (отправлять по одному листу)

### Лист 1 — статичные курсоры

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. Panels 1-8 contain chunky 32x32-ready wasteland game cursors, one per cell, centered, filling about 70% of the cell; panels 9-16 MUST be pure flat magenta #FF00FF and empty. No text, letters, numbers, frames, grid lines, shadows on background, or thin details. Style: thick amber #FFCF4A arrow pointer pointing up-left with dark outline #14100D; a dark round badge with thick outline at the lower-right of the arrow contains one chunky resource icon. Consistent palette: amber #FFCF4A, green #97D174, red #E04A3A, dark #14100D.

Row 1:
1. Mushroom far: arrow + badge with a chunky brown mushroom, dim gray ring around the badge.
2. Mushroom blocked: same arrow and mushroom badge, bright red ring and bold red X over the badge.
3. Herbs far: arrow + badge with a chunky bundle of green-gold herbs, dim gray ring.
4. Herbs blocked: same herb badge with bright red ring and bold red X.

Row 2:
5. Crate far: arrow + badge with a chunky rusted metal loot crate, dim gray ring.
6. Crate blocked: same crate badge with bright red ring and bold red X.
7. Default pointer: bold amber arrow only, no badge.
8. Blocked pointer: amber arrow with a small bold red X near the tip.

Row 3 and Row 4: pure flat magenta #FF00FF, empty.
```

### Лист 2 — анимированный курсор сбора

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. Panels 1-12 contain 12 frames of a looping wasteland gathering cursor, one frame per cell, centered, filling about 70% of the cell; panels 13-16 MUST be pure flat magenta #FF00FF and empty. No text, letters, numbers, frames, grid lines, background shadows, or thin lines. Each frame: thick amber #FFCF4A arrow pointer pointing up-left with dark outline #14100D, and at the lower-right a dark round badge with thick outline holding a chunky resource icon; around the badge a bright green-gold pulsing ring and 3-4 small diamond sparkles. Keep the arrow and badge identical inside each row; animate only ring brightness/thickness and sparkles orbiting by a quarter turn per frame for a seamless 4-frame loop. Palette: amber #FFCF4A, yellow-white #FFF2B0, green #97D174, rust brown #7A3B2A, dark #14100D.

Row 1 (frames 1-4): mushroom gathering loop, badge with a chunky brown mushroom.
Row 2 (frames 5-8): herb gathering loop, badge with a chunky bundle of green-gold herbs.
Row 3 (frames 9-12): loot crate gathering loop, badge with a chunky rusted metal crate.
Row 4 (frames 13-16): pure flat magenta #FF00FF, empty.
```

## Нарезка после получения

Статичный лист:

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/cursor_static_atlas.png --out /tmp/cursor_static \
  --cols 4 --rows 4 \
  --names wild_mushroom_far,wild_mushroom_blocked,wild_herbs_far,wild_herbs_blocked,crate_far,crate_blocked,pointer_default,pointer_blocked \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe

cp /tmp/cursor_static/wild_mushroom_far.png /tmp/cursor_static/wild_mushroom_blocked.png \
   /tmp/cursor_static/wild_herbs_far.png /tmp/cursor_static/wild_herbs_blocked.png \
   /tmp/cursor_static/crate_far.png /tmp/cursor_static/crate_blocked.png \
   client/assets/cursors/gather/
cp /tmp/cursor_static/pointer_default.png /tmp/cursor_static/pointer_blocked.png \
   client/assets/cursors/
```

Анимированный лист (заменяет временные `*_ready_0..3.png`):

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/cursor_gather_anim_atlas.png --out client/assets/cursors/gather \
  --cols 4 --rows 4 \
  --names wild_mushroom_ready_0,wild_mushroom_ready_1,wild_mushroom_ready_2,wild_mushroom_ready_3,wild_herbs_ready_0,wild_herbs_ready_1,wild_herbs_ready_2,wild_herbs_ready_3,crate_ready_0,crate_ready_1,crate_ready_2,crate_ready_3 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe
```

Проверка:

```bash
python3 - <<'PY'
from PIL import Image
from pathlib import Path
for p in sorted(Path('client/assets/cursors/gather').glob('*.png')):
    img = Image.open(p)
    print(p.name, img.size, img.mode)
PY
```

Подключение уже готово: имена файлов совпадают с `gatherCursorUrl()` в
`client/js/battle/gather-cursor.js`, хотспот `2 2` зашит в
`GATHER_CURSOR_HOTSPOT`, кадры `ready_0..3` переключаются каждые 140 мс.
После замены арта код менять не нужно, достаточно перезагрузить страницу.
