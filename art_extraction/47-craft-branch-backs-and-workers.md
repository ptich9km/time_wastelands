# 47 — Статичные фоны веток крафта и анимированные мастера

## Зачем

Сейчас в меню крафта стоят временные композитные фоны
(`client/assets/craft/branch_bg_*.png`, собранные из существующих артов игры)
и анимированные люди из спрайтов боевого персонажа (`.craft-branch-worker`
в `client/js/screens/craft.js`). Нужен собственный рисованный арт:

1. **Статичный лист** — 4 фона мастерских: цех, горн, кухня, оружейная.
2. **Анимированный лист** — 4 профессии мастеров по 4 кадра рабочего цикла
   (кузнец, повар, мастер цеха, оружейник).

## Контракт

| Параметр | Статичные фоны | Анимированные мастера |
|---|---|---|
| Файл-исходник | `import/craft_branch_atlas.png` | `import/craft_workers_atlas.png` |
| Формат | **1:1, 2048×2048 PNG** | **1:1, 2048×2048 PNG** |
| Сетка | 2×2, ячейка 1024×1024 | 4×4, ячейка 512×512 |
| Рантайм | 1600×700 PNG, `client/assets/craft/branch_bg_*.png` | 128×128 PNG, `client/assets/craft/workers/*.png` |
| Фон | без хромакея (полноценная сцена) | плоская маджента `#FF00FF` |
| Нарезка | кроп центральной полосы 1024×448 → resize 1600×700 | `cut-grid --canvas-w 128 --canvas-h 128 --figure-h 112 --feet-y 118 --align bottom --despill-fringe` |

## 1. Статичные фоны веток — `import/craft_branch_atlas.png`

2×2, все четыре панели заняты. Сцена каждой панели — квадрат 1024×1024,
но главный предмет/стол/горн/котёл держим в **центральной горизонтальной
полосе** (примерно 35–70% высоты), потому что в игре из ячейки вырезается
широкая полоса 1024×448. Нижние 15% панели оставить спокойными (туда может
попасть водяной знак генератора — в кроп он не войдёт).

| Панель | Имя | Сцена |
|---|---|---|
| 1 (сверху слева) | `branch_bg_workshop` | Цех: верстак с кожаными и стальными пластинами брони, тиски, швейные принадлежности, инструменты на стене, тёплый свет из окна |
| 2 (сверху справа) | `branch_bg_forge` | Горн: раскалённые угли в горне, наковальня, молот, клещи, оранжевое свечение, дым |
| 3 (снизу слева) | `branch_bg_kitchen` | Кухня: котелок над огнём, деревянный стол с мисками, грибами, травами, лепёшками и кружкой, пар |
| 4 (снизу справа) | `branch_bg_armory` | Оружейная: стеллаж и стойка с винтовками и гранатомётами, ящики с патронами, верстак с деталями, приглушённый свет |

Стиль: тёмная постапокалиптическая живопись, тёплый янтарный свет, ржавчина,
грязная латунь, оливковые тени; единая палитра и освещение во всех четырёх
панелях; без людей, без текста, без рамок и сетки.

## 2. Анимированные мастера — `import/craft_workers_atlas.png`

4 колонки × 4 ряда: колонки 1–4 — кадры бесшовного 4-кадрового цикла,
ряды — профессии. Один и тот же персонаж в пределах строки (та же одежда,
лицо, инструмент), меняется только поза/фаза движения. Вид сбоку/3/4,
персонаж смотрит вправо, в полный рост, ноги у нижнего края, фигура ~80%
высоты ячейки. Толстый тёмный контур, чанки-силуэт, читаемо при 128×128,
как боевые спрайты игрока. Без текста, теней на фоне, тонких деталей.

| Ряд | Профессия | Клип | Кадры |
|---:|---|---|---|
| 1 | Кузнец | `smith` | замах молотом по наковальне: поднял → ударил → искры → возврат |
| 2 | Повар | `cook` | мешает варево в котелке длинной ложкой, пробует/соли́т |
| 3 | Мастер цеха (броня) | `armorer` | прилаживает/пришивает броневую пластину на верстаке |
| 4 | Оружейник | `gunsmith` | осматривает/перезаряжает винтовку, передёргивает затвор |

## 3. Компактные промты для Qwen/Kimi (по одному листу)

### Лист 1 — статичные фоны мастерских

```text
ONE square 2048x2048 PNG, strict 2x2 grid of four equal 1024x1024 panels, full-bleed painted scenes, no borders, no grid lines, no text, no labels, no people. Dark post-apocalyptic wasteland workshop interiors, painterly game background art, warm amber firelight, rust orange, dirty brass, dark olive shadows, same lighting and style in all four panels. Keep the main workbench/pot/forge/anvil centered in the middle horizontal band (about 35-70% of panel height); keep the bottom 15% of each panel calm and dark (watermark-safe).

Top-left panel: ARMOR WORKSHOP (цех): cluttered leather and metal armor workshop, big wooden workbench with leather vest, steel plates, rivets, sewing tools, vice, tool board on the wall, window light.
Top-right panel: FORGE (горн): glowing orange coals in a brick forge, heavy anvil, hammer, tongs, sparks, smoke, dark stone walls.
Bottom-left panel: WASTELAND KITCHEN (кухня): cast-iron pot over fire, rough wooden table with bowls of stew, mushrooms, herbs, flatbread and a chipped enamel mug, steam.
Bottom-right panel: ARMORY (оружейная): weapon racks and wall racks with chunky rifles and rocket launchers, ammo crates, workbench with gun parts, dim warm lamp light.

No characters, no faces, no hands, no watermark, no text, no UI.
```

### Лист 2 — анимированные мастера

```text
ONE 2048x2048 PNG, strict 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. 4 rows, 4 columns of frames. Each row is one seamless 4-frame side-view sprite animation of a wasteland craftsperson facing right, full body visible, feet near the bottom of the cell, figure fills about 80% of cell height, centered horizontally. Keep the same character, clothes, colors and tool across the 4 frames of a row; change only the pose/animation phase. Chunky readable silhouette, thick dark outline, clean cel shading, warm post-apocalyptic wasteland palette. Readable at 128x128. No text, letters, numbers, shadows on background, grid lines, frames, or thin details. All 16 cells must be used.

Row 1 (frames 1-4), SMITH at forge: burly blacksmith in leather apron swinging a heavy hammer down onto an anvil: frame 1 hammer raised high, frame 2 hammer coming down, frame 3 impact with small orange sparks, frame 4 hammer lifting back up.
Row 2 (frames 5-8), COOK at camp kitchen: wasteland cook in apron and headscarf stirring a steaming pot with a long wooden spoon: frame 1 neutral stir, frame 2 spoon pushing left, frame 3 lifting spoon and tasting, frame 4 returning spoon to pot.
Row 3 (frames 9-12), ARMORER at workbench: craftsman in heavy work gloves fitting a broad armor plate onto a leather vest on the bench: frame 1 holding plate, frame 2 pressing plate down, frame 3 hammering/tapping rivet, frame 4 smoothing the plate.
Row 4 (frames 13-16), GUNSMITH at armory bench: gunsmith in worn coat inspecting a chunky assault rifle: frame 1 holding rifle, frame 2 tilting rifle up, frame 3 cycling the bolt, frame 4 lowering rifle back to start pose.

No extra panels, no empty cells, no text or watermark.
```

## 4. Нарезка после получения

Статичные фоны (вырезать центральную полосу из каждой ячейки 2×2):

```bash
python3 - <<'PY'
from PIL import Image
im = Image.open('import/craft_branch_atlas.png').convert('RGB')
names = {
    'branch_bg_workshop': (0, 0),
    'branch_bg_forge': (1, 0),
    'branch_bg_kitchen': (0, 1),
    'branch_bg_armory': (1, 1),
}
for name, (cx, cy) in names.items():
    cell = im.crop((cx * 1024, cy * 1024, (cx + 1) * 1024, (cy + 1) * 1024))
    band = cell.crop((0, 288, 1024, 736)).resize((1600, 700), Image.Resampling.LANCZOS)
    band.save(f'client/assets/craft/{name}.png')
    print(name, band.size)
PY
```

Анимированные мастера:

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/craft_workers_atlas.png --out client/assets/craft/workers \
  --cols 4 --rows 4 \
  --names smith_1,smith_2,smith_3,smith_4,cook_1,cook_2,cook_3,cook_4,armorer_1,armorer_2,armorer_3,armorer_4,gunsmith_1,gunsmith_2,gunsmith_3,gunsmith_4 \
  --canvas-w 128 --canvas-h 128 --figure-h 112 --feet-y 118 --align bottom --despill-fringe
```

Подключение (когда файлы появятся): заменить пути в `CRAFT_BRANCHES` и
раздаче воркеров в `client/js/screens/craft.js` — фоны уже называются
`branch_bg_*.png`, а кадры воркеров подключить через 4-кадровый цикл
`/assets/craft/workers/<clip>_<1..4>.png` (как `startBranchWorkers`, 6 fps).
