# 27 — Location exit arrow icons (overlay atlas)

## Назначение

Иконки стрелок для выходов на сцене локации. Это **не часть фона**: стрелки
динамические, поэтому лежат отдельным атласом и рисуются HTML/CSS поверх
`location-scene`. Направление зависит от world graph, а не от нарисованной
картинки.

## Контракт

- Источник: `import/atlas_location_exit_arrows.png`
- Сетка: **4×2**, 8 панелей, 2048×1024 (каждая ячейка 512×512)
  - **Факт (09.12.2026):** лист пришёл 2048×2048 с раскладкой 4×3
    (8 панелей в двух верхних рядах); режется `--cols 4 --rows 3`.
- Фон: плоская маджента `#FF00FF`, без градиента и теней
- Runtime: `client/assets/icons/ui/exit_<dir>.png`, 48×48
- Порядок панелей:
  - ряд 1: `N`, `NE`, `E`, `SE`
  - ряд 2: `S`, `SW`, `W`, `NW`
- В каждой ячейке — одна стрелка-указатель, крупная, в одном стиле: кованый
  металл/дерево, тёмная база, светлая кромка, направление читается силуэтом.
- Стрелка занимает 60–70% ячейки, центрирована, не касается краёв.
- Никакого текста, цифр, рамок-подписей и мелких деталей.
- Запрещены тонкие прутья, проволока, цепи, мелкие болты, тонкие древки —
  на 48×48 они превращаются в грязь.

## Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_location_exit_arrows.png \
  --out client/assets/icons/ui \
  --cols 4 --rows 2 \
  --names exit_n,exit_ne,exit_e,exit_se,exit_s,exit_sw,exit_w,exit_nw \
  --canvas-w 48 --canvas-h 48 \
  --figure-h 40 --align center
```

Проверить:

```bash
python3 art_extraction/tools/sprite_tools.py check client/assets/icons/ui --expect 8
```

## Компактный промпт для модели

> Game UI sprite sheet, 4 columns × 2 rows, 2048×1024, flat magenta #FF00FF
> background. Eight chunky post-apocalyptic direction arrows in identical
> weathered forged-metal style: north, north-east, east, south-east, south,
> south-west, west, north-west. Each arrow is a bold readable silhouette,
> centered in its cell, 60–70% of cell size, dark iron with worn brass edge and
> subtle rust. No text, no numbers, no labels, no shadows, no grid lines, no
> thin wires, chains, rods or tiny bolts. Strong contrast at 48×48.

## Подключение в клиенте

**Сделано (09.12.2026).** Текстовый fallback убран; `location.js` больше не
пишет `↑ ↗ →`, а CSS рисует PNG:

- `.scene-exit` получил `background-repeat: no-repeat`,
  `background-position: center`, `background-size: 26px 26px`;
- каждый `.scene-exit-N` … `.scene-exit-NW` несёт
  `background-image: url('/assets/icons/ui/exit_<dir>.png')`;
- `aria-label` и `data-tooltip` остались без изменений.

Нарезка:

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_location_exit_arrows.png \
  --out client/assets/icons/ui \
  --cols 4 --rows 3 \
  --names exit_n,exit_ne,exit_e,exit_se,exit_s,exit_sw,exit_w,exit_nw \
  --canvas-w 48 --canvas-h 48 --figure-h 40 --align center
```

Проверить читаемость на 32–34px (текущий размер кнопки) и на 1092×614.
