# 28 — POI scene props (wrecked cars, dumps, crates, tires)

## Назначение

Отдельные объекты для «интересных мест» (`location_pois`) на сцене локации.
Рисуются HTML-оверлеем поверх фона в стабильной случайной точке; клик запускает
существующий `POST /api/pois/:id/search`. В фон не вжигаются.

## Контракт

- Источник: `import/atlas_poi_props.png`
- Сетка: **4×4**, 2048×2048, ячейка 512×512
- Использованы первые **12** панелей, последние 4 — пустая магента
- Важно: в исходнике визуально **три ряда пропсов**, но сетка всё равно 4×4;
  нижний ряд пустой. Резать 3×4 нельзя: третий ряд попадёт на границу 682px
  и обрежется (проверено: `scrap_pile` превращается в полоску 90×19).
- Фон: плоская `#FF00FF`, без теней, земли, текста и сетки
- Runtime: `client/assets/poi/<name>.png`, 96×96
- Порядок панелей (слева направо, сверху вниз):
  1. `car_wreck` — разбитый седан
  2. `car_burnt` — сгоревшая машина
  3. `trash_dump` — небольшая свалка
  4. `tires_stack` — стопка из 3 покрышек
  5. `tire_single` — одна покрышка
  6. `crates_wood` — деревянные ящики
  7. `crate_metal` — металлический контейнер
  8. `barrels` — бочки
  9. `scrap_pile` — куча металлолома
  10. `cart_wreck` — перевёрнутая тележка
  11. `sign_warning` — ржавый предупреждающий знак
  12. `tarp_shelter` — обрушенный тент/укрытие

## Компактный промпт

```text
ROLE/PURPOSE: production prop atlas for a browser game location overlay. ONE PNG sheet only, not an illustration, not a poster.

SUBJECT: 12 post-apocalyptic ground props in a consistent 3/4 top-down view, light from upper-left, same scale and outline weight: wrecked sedan; burnt hatchback; small trash dump of bags, cans and boxes; stack of 3 tires; single tire; cluster of wooden crates; metal container; stack of barrels; scrap-metal pile; overturned handcart; rusty warning road sign; collapsed canvas tarp shelter.

ART: gritty wasteland, chunky readable silhouettes, clean cel shading, limited palette: soot #1a1614, rust #7a3b2a, dust #3a322c, faded olive #4a5038, warning orange #c27a33, dirty brass #b08a52. Dark contour, broad shapes. At 96x96 runtime every prop must read instantly. No thin wires, chains, rods, spokes, antennas, micro bolts, hairline cracks or separate tiny parts.

LAYOUT: 2048x2048 PNG, strict 4 columns x 4 rows, cell 512x512. Use the first 12 panels left-to-right, top-to-bottom in the order listed. Leave the last 4 panels EMPTY flat magenta. One prop per used panel, centered, 60-75% of the cell, at least 40px clean margin. Nothing crosses a cell boundary.

BACKGROUND: flat solid magenta #FF00FF in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no text, no labels, no watermark.

EXCLUDE: characters, creatures, text, UI, arrows, vehicles in perspective, huge buildings, gore, blood, smoke clouds, extra props.
```

## Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_poi_props.png \
  --out client/assets/poi \
  --cols 4 --rows 4 \
  --names car_wreck,car_burnt,trash_dump,tires_stack,tire_single,crates_wood,crate_metal,barrels,scrap_pile,cart_wreck,sign_warning,tarp_shelter \
  --canvas-w 96 --canvas-h 96 \
  --figure-h 84 --align center --despill
```

`--despill` обязателен для этого атласа: генератор вернул не чистый `#FF00FF`,
а тёмную маджентовую подложку, и тени пропсов дали фиолетовый ореол. Флаг
убирает пиксели с маджентовым оттенком (R и B заметно выше G); ржавчина и
коричневые тона остаются, потому что у них B ниже G.

`check` не использовать: он ожидает 64×64 и одинаковую высоту фигур, а у
пропсов намеренно 96×96 и разный силуэт. Проверка — размеры и alpha:

```bash
python3 - <<'PY'
from pathlib import Path
from PIL import Image
for path in sorted(Path('client/assets/poi').glob('*.png')):
    image = Image.open(path).convert('RGBA')
    assert image.size == (96, 96), (path, image.size)
    assert image.getchannel('A').getextrema()[0] == 0, path
print('ok: 12 props, 96x96, transparent background')
PY
```

## Маппинг на `siteKey`

- `abandoned` / `road_wreck` → `car_wreck` / `car_burnt` / `cart_wreck`
- `road_cache` / `mine_cache` → `crates_wood` / `crate_metal` / `barrels`
- `tire_pile` → `tires_stack` / `tire_single`
- `ruin` → `ruin_breach` (настоящий пролом, вторая партия)
- `mine_collapse` → `scrap_pile` (обломки, **не** контейнер)
- `tracks` / `mine_tracks` → `footprints` (вторая партия)
- `anomaly` → `anomaly_spot` (вторая партия)
- `mine_gas` → `sign_warning`
- `trash_dump` → `trash_dump`

## Интеграция

- Позиции детерминированные от `poi.id + locationId`, чтобы не прыгали при
  перерисовке.
- Безопасные зоны: не ставить под заголовок, инфо, полосу НПС и стрелки.
- Маркер: сам пропс + маленький бейдж `?`/лупа, hover-подсветка, `title`/`aria-label`.
- При наличии сцены убрать старый список «Интересные места» из панели действий;
  для локаций без арта оставить список.


## Вторая партия: три недостающих пропса

Источник: `import/atlas_poi_props2.png` (2×2, 2048×2048). Панели:
`ruin_breach`, `footprints`, `anomaly_spot`; четвёртая пустая. Фон снова пришёл
тёмной маджентой, поэтому резка идёт с `--despill --neutralize-ground`:

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_poi_props2.png \
  --out client/assets/poi \
  --cols 2 --rows 2 \
  --names ruin_breach,footprints,anomaly_spot \
  --canvas-w 96 --canvas-h 96 \
  --figure-h 84 --align center --despill --neutralize-ground
```

Маппинг после этой партии: `ruin` → `ruin_breach`, `tracks` / `mine_tracks` →
`footprints`, `anomaly` → `anomaly_spot`.

Промпт, по которому генерировалась эта партия:

```text
ROLE/PURPOSE: production prop atlas for a browser game location overlay. ONE PNG sheet only, not an illustration, not a poster.

SUBJECT: three post-apocalyptic ground props in the same 3/4 top-down view, uniform scale, light from upper-left, chunky readable silhouettes:
1. collapsed concrete wall breach: jagged hole through a broken wall segment, rubble and rebar chunks at the base;
2. fresh boot prints in dust: two clear boot tracks, shallow depression, no feet;
3. anomaly spot: a small scorched circular patch with ash, faint sickly green-yellow shimmer, no sign board.

ART: gritty wasteland, clean cel shading, limited palette: soot #1a1614, concrete #6a6258, dust #3a322c, rust #7a3b2a, sickly glow #9aa84a. Dark contour, broad shapes. Every prop must read at 96x96. No thin wires, chains, rods, spokes, antennas, micro bolts, hairline cracks or separate tiny parts.

LAYOUT: 2048x2048 PNG, strict 2 columns x 2 rows, cell 1024x1024. Use the first three panels left-to-right, top-to-bottom in the order listed. Leave the fourth panel EMPTY flat magenta. One prop per used panel, centered, 60-75% of the cell, at least 40px clean margin. Nothing crosses a cell boundary.

BACKGROUND: flat solid magenta #FF00FF in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no text, no labels, no watermark.

EXCLUDE: characters, creatures, text, UI, arrows, vehicles, huge buildings, gore, blood, smoke clouds, extra props.
```

Имена панелей: `ruin_breach`, `footprints`, `anomaly_spot`.
