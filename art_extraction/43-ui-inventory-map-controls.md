# 43 — UI-арт: инвентарь + карта + меню перемещения (один атлас)

## Зачем

Один запрос = один лист. Нужны аккуратные UI-элементы для:
- выбранного слота и панели деталей в инвентаре;
- компактной группы кнопок масштаба карты;
- компактных кнопок/панели меню перемещения (сейчас кнопки большие, из-за них скролл).

## Контракт

| Параметр | Значение |
|---|---|
| Исходник | `import/atlas_ui_inventory_map.png` |
| Сетка | **4×4**, 8 занятых панелей, 8 пустых (запас) |
| Размер листа | **2048×2048** (ячейка 512×512) |
| Фон | плоская маджента `#FF00FF` |
| Стиль | постапокалиптический металл/ржавчина, толстые читаемые формы, цел-шейдинг, один свет сверху-слева, без мелкого шума |

## Порядок панелей

| # | id | Назначение |
|---|---|---|
| 1 | `slot_selected` | Квадратная рамка выбранного слота инвентаря (янтарный акцент) |
| 2 | `slot_hover` | Квадратная рамка наведения на слот (спокойный стальной акцент) |
| 3 | `detail_panel` | Прямоугольная панель деталей предмета (нейтральный тёмный металл) |
| 4 | `map_zoom_group` | Горизонтальная подложка группы кнопок карты (`- 1x + refresh`) |
| 5 | `action_button` | Компактная кнопка действия/перемещения (большой пустой центр под текст) |
| 6 | `action_button_active` | Та же кнопка, активное/нажатое состояние |
| 7 | `sidebar_panel` | Компактная панель меню/списка (подложка для меню перемещения) |
| 8 | `icon_button` | Квадратная кнопка под иконку (тонкая рамка, очень большой центр) |
| 9–16 | — | пустая маджента (запас) |

## Ограничения

- Без текста, цифр, букв, символов `+ - 1x`, без иконок внутри.
- Без теней, без градиентов фона, без рамок листа, без сетки.
- Без мелких заклёпок/царапин-пыли/тонких линий.
- Центр каждого элемента максимально свободный (контент не должен сжиматься рамкой).
- Каждый элемент занимает ~70% ячейки, не касается краёв.

## Промпт (одним запросом)

Square 2048×2048 sprite sheet, 4×4 grid (16 equal cells). Flat magenta background #FF00FF. Post-apocalyptic UI frame atlas, worn steel and brass, chunky readable shapes, cel-shaded, thick dark outline, single top-left light. No text, no numbers, no symbols, no icons, no shadows, no thin details.

Panel 1 (slot_selected): square inventory slot frame, amber/gold highlight, thick chunky border, large empty center.
Panel 2 (slot_hover): square inventory slot frame, muted steel highlight, thick border, large empty center.
Panel 3 (detail_panel): rectangular item-detail panel frame, dark worn metal, neutral, large empty center.
Panel 4 (map_zoom_group): horizontal compact control-group backing for four small map controls, dark metal capsule with four subtle inner bays, large readable shape.
Panel 5 (action_button): compact rectangular action/travel button, dark metal, large empty center for label, not bulky.
Panel 6 (action_button_active): same compact action/travel button with amber active highlight.
Panel 7 (sidebar_panel): compact vertical menu/list panel backing, dark worn metal, large empty center.
Panel 8 (icon_button): small square icon-button frame, thin-feeling border, very large empty center for icon art.
Panels 9-16: empty, only flat magenta #FF00FF.

Each element centered, about 70% of its cell, no edge touching. No tiny ornaments.
