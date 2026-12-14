# 45 — Еда и ингредиенты для крафта в пустошах (4×4, с запасом)

Статус: **лист получен (`import/waseland-food-craft.jpg`, 1280×1280),
12 иконок 96×96 вырезаны в `client/assets/icons/loot/`.** Панели 13–16
остались пустыми/под водяным знаком; резерв свободен под будущие блюда.
Мастерская получила 4 статичных фона (`client/assets/craft/branch_bg_*.png`),
собранных из существующих артов игры (цех/горн/кухня/оружейная) и 7 иконок
веток (`branch_*.png`).

## Зачем

Новый крафт еды в пустошах: сырьё (грибы, ягоды, коренья, трава, яйца,
мясо, личинки, вода) и готовая еда (похлёбки, настой, лепёшки). Пока в
игре еды нет — это опережающий заказ под будущую систему готовки и
выживания. Лист берём с запасом: 12 занятых панелей, 3 пустых под будущие
блюда/ингредиенты и 16-я под водяной знак Qwen.

## Контракт

| Параметр | Значение |
|---|---|
| Формат | один PNG, **1:1, 2048×2048** |
| Сетка | 4×4, ячейка 512×512 |
| Занятые панели | 1–12 (ряд-мажор, 3 ряда по 4) |
| Запас | панели 13–15 — пустая маджента; панель 16 — тоже пустая (водяной знак Qwen) |
| Рантайм | 96×96 RGBA в `client/assets/icons/loot/` (loot-иконки 96 px, слоты 88/68 px) |
| Фон | плоская маджента `#FF00FF`, без градиента, теней, сетки и рамок |
| Стиль | плотная цел-шейдинг иконка, толстый тёмный контур, один свет сверху-слева, читаемый силуэт при даунскейле до 96×96 |

## Порядок панелей

| # | id (предложение) | Что на панели | Тип |
|---:|---|---|---|
| 1 | `wild_mushroom` | кучка плотных серо-бурых грибов с толстыми шляпками | ингредиент |
| 2 | `wasteland_berries` | горсть тускло-красных/фиолетовых ягод с парой широких листьев | ингредиент |
| 3 | `edible_roots` | связка толстых грязных кореньев, перехвачена верёвкой | ингредиент |
| 4 | `wild_herbs` | пучок широких сухих трав/листьев, перевязан бечёвкой | ингредиент |
| 5 | `mutant_egg` | крупное пятнистое яйцо мутанта с толстой скорлупой | ингредиент |
| 6 | `raw_meat` | кусок сырого мяса с толстой костью, тёмно-красный с жилками | ингредиент |
| 7 | `fat_grubs` | 3–4 толстые жирные личинки кремово-бежевого цвета | ингредиент |
| 8 | `clean_water` | помятая жестяная фляга/канистра с чистой водой, синяя этикетка без текста | ингредиент |
| 9 | `mushroom_stew` | металлическая миска с густой грибной похлёбкой, пар | еда |
| 10 | `meat_stew` | тяжёлая миска с мясным рагу, куски мяса и кореньев видны | еда |
| 11 | `herb_tea` | щербатая эмалированная кружка с травяным настоем, пар | еда |
| 12 | `root_flatbread` | стопка 3–4 толстых лепёшек из кореньев, обёрнута тканью | еда |
| 13–16 | — | пустая плоская маджента `#FF00FF` (запас; 16-я уйдёт под водяной знак) | резерв |

Панели 13–16 не именуются в `--names`.

## Силуэты (критично)

- Грибы: 3–4 толстых гриба одним кустом, широкие шляпки, без тонких ножек-ниточек.
- Ягоды: плотная гроздь из 5–7 крупных шариков, 2 широких листа. Не мелкая россыпь.
- Коренья: 4–5 толстых коротких корнеплодов с обрезанной ботвой, одним пучком.
- Трава: один цельный сноп широких листьев, не отдельные тонкие травинки.
- Яйцо: одно крупное овальное яйцо с толстыми пятнами, без трещин-паутинок.
- Мясо: один массивный кусок с широкой костью, без тонких прожилок.
- Личинки: толстые сегментированные «колбаски», без тонких усиков и лапок.
- Вода: одна толстая фляга с широкой горловиной и ремнём-полосой, без тонких цепочек.
- Похлёбки: круглые миски 3/4 сверху, густое варево крупными кусками, пар двумя-тремя толстыми завитками.
- Чай: толстая кружка с ручкой, широкий ободок, пар толстыми завитками.
- Лепёшки: стопка круглых плотных дисков, тканевая обёртка крупными складками.

## Ограничения

- Квадрат 2048×2048, строго 4×4, ровно 16 ячеек.
- Каждый объект занимает центральные ~65–70% ячейки и не касается краёв.
- Без текста, букв, цифр, логотипов, рамок, номеров, сетки, теней и фона-сцены.
- Без мелких элементов: тонких стеблей, корешков-волосков, цепочек, струек, мелких ягод, волосяных трещин. Минимальная толщина детали на листе — 28 px.
- Пар рисовать толстыми короткими завитками, не полупрозрачными линиями.
- Не рисовать оружие, броню, рюкзаки, UI, персонажей и посуду-сервизы (одна миска/кружка = один предмет).
- Красный/фиолетовый цвет ягод, мяса и рагу не должен пропадать при нарезке: только `--despill-fringe` или без despill.

## Промпт (Kimi / Qwen)

```text
ONE 2048x2048 PNG, strict 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. 12 chunky post-apocalyptic food and ingredient game item icons in panels 1-12, one item per panel, centered about 65-70% of the cell, 3/4 view. Panels 13-16 MUST be pure flat magenta #FF00FF and empty. Clean cel shading, thick dark contour, single light from upper-left, readable at 96x96. No text, letters, numbers, labels, frames, grid lines, cast shadows, floor, gradients, waters, hands or characters. No thin stems, fine hairs, chains, wires, thin cracks or tiny berries: every detail at least 28px wide on the 2048 sheet. Stew and tea steam as two or three thick short curls, not translucent lines.

1. WILD MUSHROOM: cluster of 3-4 chunky gray-brown mushrooms with broad thick caps, stout stems.
2. WASTELAND BERRIES: tight cluster of 5-7 large dull red-purple berries with two broad green leaves.
3. EDIBLE ROOTS: bundle of 4-5 thick stubby dirt-brown roots tied with coarse rope, cut tops.
4. WILD HERBS: one dense bundle of broad dry green-gold leaves tied with twine.
5. MUTANT EGG: one large speckled gray-tan egg with thick dark spots and heavy shell.
6. RAW MEAT: one thick raw dark-red meat chunk with a broad bone and fat rim.
7. FAT GRUBS: 3-4 thick segmented cream-beige larvae, one compact pile.
8. CLEAN WATER: scuffed tin canteen/flask with wide neck and broad strap, small plain blue label band with no text.
9. MUSHROOM STEW: round metal bowl seen from 3/4 above, thick brown-gray mushroom stew with chunky pieces, two thick steam curls.
10. MEAT STEW: heavy dark bowl, thick reddish-brown stew with visible chunks of meat and roots, two thick steam curls.
11. HERB TEA: chipped enamel mug with thick handle, greenish-brown tea, two thick steam curls.
12. ROOT FLATBREAD: stack of 3-4 thick round tan flatbreads wrapped in coarse cloth with broad folds.

Palette: soot #1a1614, contour #0f0c0a, rust #7a3b2a, leather brown #6b4a2f, canvas #b9a47a, olive #4a5038, dirty brass #b08a52, steel #6a6f72, berry red #9c3b47, purple #6f3f6a, cream #d8c49a, charcoal #2f2a26, worn tin #8a8a7a.
```

## Нарезка (когда лист будет готов)

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/waseland-food-craft.jpg \
  --out client/assets/icons/loot \
  --cols 4 --rows 4 \
  --names wild_mushroom,wasteland_berries,edible_roots,wild_herbs,mutant_egg,raw_meat,fat_grubs,clean_water,mushroom_stew,meat_stew,herb_tea,root_flatbread \
  --canvas-w 96 --canvas-h 96 --figure-h 88 \\
  --align center --despill-fringe
```

Проверка:

```bash
python3 - <<'PY'
from PIL import Image
names = [
    'wild_mushroom', 'wasteland_berries', 'edible_roots', 'wild_herbs',
    'mutant_egg', 'raw_meat', 'fat_grubs', 'clean_water',
    'mushroom_stew', 'meat_stew', 'herb_tea', 'root_flatbread',
]
for n in names:
    img = Image.open(f'client/assets/icons/loot/{n}.png').convert('RGBA')
    print(n, img.size, 'bbox=', img.getbbox())
PY
```

Правила нарезки:

- Только `--despill-fringe` (или без despill): ягоды, мясо и рагу содержат
  красный/фиолетовый, обычный `--despill` выест пиксели (chroma-key trap из
  `AGENTS.md`).
- Если фон пришёл не `#FF00FF`, а тёмно-малиновым, или в панели 16 есть
  водяной знак — 16-я панель в нарезку не попадает; при необходимости
  почистить `art_extraction/tools/clean_watermark.py`.
- Пустые панели 13–16 не переименовывать и не импортировать.
- После появления предметов в `data/items.json` прописать `iconImage:
  "/assets/icons/loot/<id>.png"` и ключи RU/EN.
