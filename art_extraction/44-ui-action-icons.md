# 44 — UI-иконки действий (инвентарь/карта), один атлас

## Зачем

Нужны понятные иконки вместо текстовых подписей в компактных кнопках:
- карта: обновить, приблизить, отдалить, сброс масштаба;
- инвентарь/действия: удалить (выбросить), разобрать/утилизировать.

Иконки должны читаться в маленьком размере (24–32 px), поэтому силуэты толстые.

## Контракт

| Параметр | Значение |
|---|---|
| Исходник | `import/atlas_ui_action_icons.png` |
| Сетка | **4×4**, 8 занятых панелей, 8 пустых (запас) |
| Размер листа | **2048×2048** (ячейка 512×512) |
| Фон | плоская маджента `#FF00FF` |
| Стиль | постапокалиптический утиль-металл, толстые читаемые силуэты, цел-шейдинг, один свет сверху-слева |

## Порядок панелей

| # | id | Назначение |
|---|---|---|
| 1 | `icon_refresh` | Обновить: две толстые круговые стрелки |
| 2 | `icon_delete` | Удалить/выбросить: контейнер/урна, в неё летит мусор/детали |
| 3 | `icon_zoom_in` | Приблизить: лупа с толстым знаком плюс внутри (пиктограмма, не текст) |
| 4 | `icon_zoom_out` | Отдалить: лупа с толстым знаком минус внутри |
| 5 | `icon_zoom_reset` | Сброс вида/масштаб 1:1: прицел/рамка по центру (простая, chunky) |
| 6 | `icon_dismantle` | Разобрать: гаечный ключ над сломанной деталью/шестерёнкой |
| 7 | `icon_travel` | Идти/перемещение: толстая стрелка к точке/маркеру |
| 8 | `icon_take` | Взять/забрать: рука хватает предмет/ящик (chunky) |
| 9–16 | — | пустая маджента (запас) |

## Ограничения

- Без текста, букв, цифр, UI-рамок, теней, градиентов фона.
- Без тонких линий, мелких осколков-пыли, тонких стрелок.
- Каждый силуэт крупный, простой, узнаётся в 32×32.
- Плюс/минус внутри лупы — толстые геометрические формы, не шрифтовые символы.
- Каждый элемент по центру ячейки, ~70% размера, не касается краёв.

## Промпт (одним запросом)

Square 2048×2048 sprite sheet, 4×4 grid (16 equal cells). Flat magenta background #FF00FF. Post-apocalyptic junk-metal UI action icons, chunky readable silhouettes, thick dark outline, cel-shaded, worn steel/brass colors, single top-left light. No text, no letters, no numbers, no UI frames, no shadows, no thin lines.

Panel 1 (icon_refresh): two thick circular refresh arrows forming a loop, chunky.
Panel 2 (icon_delete): chunky metal trash container/bin with scrap parts and junk flying into it.
Panel 3 (icon_zoom_in): chunky magnifying glass with a thick plus shape inside the lens.
Panel 4 (icon_zoom_out): chunky magnifying glass with a thick minus bar inside the lens.
Panel 5 (icon_zoom_reset): chunky target/crosshair frame icon, simple centered.
Panel 6 (icon_dismantle): chunky wrench over a broken gear/scrap part.
Panel 7 (icon_travel): chunky arrow pointing to a map marker/location dot.
Panel 8 (icon_take): chunky hand grabbing a small box/item.
Panels 9-16: empty, only flat magenta #FF00FF.

Each icon centered, about 70% of its cell, no edge touching. No tiny debris.

## Нарезка

- `sprite_tools.py cut-grid` на 4×4 даёт 32×32.
- После нарезки каждый PNG обрезан по альфа-bbox и вписан в 32×32 с полем 1 px (LANCZOS), чтобы pictogram занимал ~30 px и оставался читаемым в кнопке 48 px.

