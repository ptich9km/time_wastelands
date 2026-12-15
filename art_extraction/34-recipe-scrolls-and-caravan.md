# 34 — Иконки свитков рецептов и каравана (v0.36)

> **Устарело (v0.74):** фэнтезийные свитки заменены листами в клетку с
> наброском предмета — см. `art_extraction/55-notebook-blueprint-pages.md`.
> Ниже остаётся история старого заказа; код и данные на него больше не
> опираются.

## Зачем

Два визуальных долга:

1. все 218 предметов типа `recipe` (60 свитков брони, 5 высокотировых
   оружейных, 131 чертёж стрелкового оружия, 24 чертежа гранатомётов) падали в
   emoji `📜`;
2. `client/assets/icons/ui/service_caravan.png` (32×32) нёс водяной знак Qwen.

## Свитки рецептов

### Контракт

| Параметр | Значение |
|---|---|
| Источник | `import/atlas_recipe_scrolls.png` |
| Размер | 2048×2048 |
| Фактическая раскладка | один ряд из 4 фигур (y≈184–970), сетка 3×3 нарисована, но фигуры её игнорируют |
| Рантайм | `client/assets/icons/loot/scroll_{uncommon,rare,epic,blueprint}.png`, 32×32 RGBA |
| Нарезка | `cut --panels 4` (не `cut-grid`: свитки пересекают границы ячеек) |

### Промт

```text
ONE 2048x1536 PNG, strict 4 columns x 3 rows, 512x512 cells. Use only the first row (4 icons); all other panels MUST be pure flat magenta #FF00FF and empty. Flat solid magenta #FF00FF background. Four chunky wasteland recipe scroll icons, 3/4 view, one per panel, centered, 60-75% of the cell, readable at 32x32, thick dark contour, clean cel shading, light from the upper-left. No text, no letters, no numbers, no hands, no shadows, no grid lines, no scenery.

1. uncommon scroll: worn parchment roll with rolled ends, dull brass clasp, no seal.
2. rare scroll: parchment roll with a blue wax seal and a leather tie.
3. epic scroll: darker parchment roll with a violet wax seal and a small metal tag.
4. faction blueprint: heavy oiled canvas roll with a red wax seal and a blank stamped metal plate (no letters).

Palette: parchment #d8c49a, shadow parchment #a8916a, soot #1a1614, contour #0f0c0a, leather #6b4a2f, brass #b08a52, blue wax #3a6ea8, violet wax #7a4fa8, red wax #a83a3a.
```

### Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut \
  import/atlas_recipe_scrolls.png \
  --out /tmp/scrolls --prefix scroll --panels 4 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center
mv /tmp/scrolls/scroll_00.png client/assets/icons/loot/scroll_uncommon.png
mv /tmp/scrolls/scroll_01.png client/assets/icons/loot/scroll_rare.png
mv /tmp/scrolls/scroll_02.png client/assets/icons/loot/scroll_epic.png
mv /tmp/scrolls/scroll_03.png client/assets/icons/loot/scroll_blueprint.png
```

### Раскладка по предметам

`scripts/add-recipe-icons.py` (идемпотентный):

- `tags` содержит `faction:` → `scroll_blueprint.png`;
- иначе по `rarity`: `uncommon` → `scroll_uncommon.png`, `rare` →
  `scroll_rare.png`, `epic` → `scroll_epic.png`.

Иконки общие: у 218 свитков нет персональных PNG. Тест
`tests/v04-assets.test.ts` для `type: "recipe"` проверяет путь
`/assets/icons/loot/scroll_*.png` и реальный 32×32 PNG, а не имя по id.

## Караван

### Контракт

| Параметр | Значение |
|---|---|
| Источник | `import/atlas_service_caravan.png` |
| Размер | 2048×2048 |
| Раскладка | 2×2, занята панель 1 |
| Рантайм | `client/assets/icons/ui/service_caravan.png`, 32×32 RGBA |
| Нарезка | `cut --panels 1` (грузовик пересекает границу ячейки 2×2) |

### Промт

```text
ONE 2048x2048 PNG, strict 2x2 grid, 1024x1024 cells. Use panel 1 only; panels 2-4 MUST be pure flat magenta #FF00FF and empty. Flat solid magenta #FF00FF background. One chunky 32x32 game UI icon of a wasteland trade caravan truck, 3/4 view, filling 70-80% of its 1024 cell: boxy armored truck with a canvas-covered cargo bed, big wheels, rusty olive paint, one small orange warning stripe. Thick dark contour, clean cel shading, warm post-apocalyptic palette: soot #1a1614, contour #0f0c0a, rust #7a3b2a, olive #4a5038, dust #3a322c, warning orange #c27a33, dirty brass #b08a52. No text, no letters, no numbers, no shadows, no grid lines, no watermark, no people.
```

### Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut \
  import/atlas_service_caravan.png \
  --out /tmp/caravan --prefix caravan --panels 1 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center
mv /tmp/caravan/caravan_00.png client/assets/icons/ui/service_caravan.png
```

Результат — 26×21 внутри 32×32, без водяного знака. Файл используется
существующим `service_caravan` в панели услуг; правок данных не требует.

## Проверка

```bash
npx vitest run tests/v04-assets.test.ts
```

Тест проверяет 32×32 у всех четырёх свитков и реальный путь
`/assets/icons/loot/scroll_*.png`; отдельный `check --expect 4` по папке
`loot` не сработает, потому что в ней лежат и другие иконки.
