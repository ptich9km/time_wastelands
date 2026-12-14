# 48 — Ресурсы на поле боя: статичные пропсы и анимация сбора

## Зачем

Сейчас грибы/травы на боевой карте рисуются уменьшенной иконкой предмета, а
ящик — спрайтом препятствия. Нужны собственные пропсы для поля боя:
статичные объекты-кусты/поляны и 4-кадровая анимация «ресурс готов к сбору»
(мерцание, искры, колыхание), которая подходит к динамическому курсору сбора
из арт 46.

## Контракт

| Параметр | Статичные пропсы | Анимированные пропсы |
|---|---|---|
| Файл-исходник | `import/battle_forage_props_atlas.png` | `import/battle_forage_anim_atlas.png` |
| Формат | **1:1, 2048×2048 PNG** | **1:1, 2048×2048 PNG** |
| Сетка | 4×4, ячейка 512×512 | 4×4, ячейка 512×512 |
| Занятые панели | 1–12, 13–16 запас | 1–12 (3 цикла × 4 кадра), 13–16 запас |
| Рантайм | 64×64 RGBA в `client/assets/forage/` | 64×64 RGBA в `client/assets/forage/anim/` |
| Фон | плоская маджента `#FF00FF` | плоская маджента `#FF00FF` |
| Нарезка | `cut-grid --canvas-w 64 --canvas-h 64 --figure-h 56 --align center --despill-fringe` | так же |

Стиль: тёмный постапокалиптический 2D-пропс, чанки-силуэт, толстый тёмный
контур, свет сверху-слева, читаемо на 64×64. Без текста, рамок, сетки,
теней на фоне и тонких деталей.

## 1. Статичные пропсы — `import/battle_forage_props_atlas.png`

| # | Имя | Что на панели |
|---:|---|---|
| 1 | `wild_mushroom` | плотная поляна из 3–4 серо-бурых грибов с широкими шляпками, у основания мох/щепа |
| 2 | `wild_herbs` | пучок широких сухих зелёно-золотых трав/листьев, растущий из земли |
| 3 | `wasteland_berries` | низкий кустик с 6–8 крупными тускло-красными ягодами и широкими листьями |
| 4 | `edible_roots` | из земли торчат толстые коричневые корнеплоды с обрезанной ботвой |
| 5 | `mutant_egg` | гнездо из сухой травы с 2–3 крупными пятнистыми яйцами |
| 6 | `fat_grubs` | трухлявый замшелый пень/бревно с 3–4 толстыми кремовыми личинками |
| 7 | `clean_water` | маленький чистый родник/лужица в камнях с бликом, рядом мятая фляга |
| 8 | `scrap_cache` | кучка ржавого металлолома с обломком ящика и медными деталями |
| 9 | `salt_crust` | белые кристаллические наросты соли/минерала на тёмном камне |
| 10 | `wild_gourd` | толстая ребристая тыква-горлянка на лозе, оранжево-зелёная |
| 11 | `ember_fungus` | светящиеся тёпло-оранжевые грибы на тёмном стволе |
| 12 | `spore_pod` | крупный бугристый споровый стручок с прожилками, зеленовато-фиолетовый |
| 13–16 | — | пустая маджента `#FF00FF` (запас; 16-я под водяной знак) |

## 2. Анимированные пропсы — `import/battle_forage_anim_atlas.png`

4 колонки — 4 кадра бесшовного цикла; ряды — ресурсы. Форма объекта и
подложка не меняются между кадрами, анимируется только свечение/искры/
колыхание. Без стрелок и курсоров — только сам объект на прозрачном фоне.

| Ряд | Панели | Анимация |
|---|---|---|
| 1 | 1–4 | `wild_mushroom_ready_0..3` — грибная поляна, по шляпкам пробегает зелёно-золотой блик, вокруг поднимаются 3–4 маленькие споры-искры |
| 2 | 5–8 | `wild_herbs_ready_0..3` — пучок трав слегка колышется, по листьям проходит золотистый блик, 3 искры |
| 3 | 9–12 | `scrap_cache_ready_0..3` — кучка лома, по краям пробегает янтарный блик и вспыхивают 3–4 искры |
| 4 | 13–16 | пустая маджента `#FF00FF` (запас/водяной знак) |

## 3. Компактные промты для Qwen/Kimi (по одному листу)

### Лист 1 — статичные пропсы ресурсов

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. Panels 1-12 contain chunky wasteland forage prop icons for a hex battlefield, one object per panel, centered, filling about 70% of the cell; panels 13-16 MUST be pure flat magenta #FF00FF and empty. Dark post-apocalyptic 2D game prop style, thick dark outline, clean cel shading, light from upper-left, readable at 64x64. No text, letters, numbers, frames, grid lines, background shadows, or thin details.

Row 1:
1. Wild mushroom patch: cluster of 3-4 chunky gray-brown mushrooms with broad caps on moss and wood chips.
2. Wild herbs: dense clump of broad dry green-gold leaves growing from the ground.
3. Wasteland berries: low bush with 6-8 large dull red-purple berries and broad green leaves.
4. Edible roots: 4-5 thick stubby brown roots poking out of the dirt with cut tops.

Row 2:
5. Mutant egg nest: dry grass nest with 2-3 large speckled gray-tan eggs.
6. Fat grubs: rotten mossy stump with 3-4 thick cream-beige larvae crawling inside.
7. Clean water spring: small clear water puddle among stones with a bright glint and a scuffed tin flask beside it.
8. Scrap cache: compact pile of rusty metal scrap, broken crate plank and copper bits.

Row 3:
9. Salt crust: chunky white mineral salt crystals on dark rock.
10. Wild gourd: thick ribbed orange-green gourd on a short vine.
11. Ember fungus: cluster of glowing warm orange mushrooms on a dark tree trunk.
12. Spore pod: large bumpy green-violet spore pod with chunky veins.

Row 4: pure flat magenta #FF00FF, empty.
```

### Лист 2 — анимированные пропсы сбора

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. Panels 1-12 contain 12 frames of looping battlefield forage props, one prop per cell, centered, filling about 70% of the cell; panels 13-16 MUST be pure flat magenta #FF00FF and empty. Dark post-apocalyptic 2D game prop style, thick dark outline, clean cel shading, light from upper-left, readable at 64x64. No text, letters, numbers, frames, grid lines, background shadows, arrows, cursors, or thin lines. Within each row keep the object shape identical across the 4 frames; animate only a green-gold or amber sheen and 3-4 small diamond sparks around it for a seamless 4-frame loop.

Row 1 (frames 1-4): wild mushroom patch (3-4 chunky gray-brown mushrooms on moss), golden-green sheen sweeping over the caps, small spores and sparks rising.
Row 2 (frames 5-8): wild herbs clump (broad dry green-gold leaves), leaves sway slightly, golden sheen passes across, 3 sparks.
Row 3 (frames 9-12): scrap cache (chunky rusted metal pile with broken crate plank), amber sheen and 3-4 bright sparks.
Row 4 (frames 13-16): pure flat magenta #FF00FF, empty.
```

## 4. Нарезка после получения

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/battle_forage_props_atlas.png --out client/assets/forage \
  --cols 4 --rows 4 \
  --names wild_mushroom,wild_herbs,wasteland_berries,edible_roots,mutant_egg,fat_grubs,clean_water,scrap_cache,salt_crust,wild_gourd,ember_fungus,spore_pod \
  --canvas-w 64 --canvas-h 64 --figure-h 56 --align center --despill-fringe

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/battle_forage_anim_atlas.png --out client/assets/forage/anim \
  --cols 4 --rows 4 \
  --names wild_mushroom_ready_0,wild_mushroom_ready_1,wild_mushroom_ready_2,wild_mushroom_ready_3,wild_herbs_ready_0,wild_herbs_ready_1,wild_herbs_ready_2,wild_herbs_ready_3,scrap_cache_ready_0,scrap_cache_ready_1,scrap_cache_ready_2,scrap_cache_ready_3 \
  --canvas-w 64 --canvas-h 64 --figure-h 56 --align center --despill-fringe
```

Подключение: `hex-render.js` уже рисует `.battle-forage` по `itemId`;
после появления файлов заменить иконку на `/assets/forage/<itemId>.png` и,
если есть анимация, проигрывать `/assets/forage/anim/<itemId>_ready_<0..3>.png`
(4 кадра, 6 fps) для не собранных ресурсов. Названия совпадают с id
ингредиентов из `data/items.json`, менять данные не придётся.
