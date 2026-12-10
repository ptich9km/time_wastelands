# 43 — Рамки выбора предмета и UI-кнопок (инвентарь/карта)

## Зачем

1. В инвентаре выбранный предмет и панель деталей выглядят грубо: рамка давит
   контент, кнопки скачут. Нужен отдельный аккуратный UI-арт для состояния
   "выбранный слот" и для панели деталей.
2. На карте кнопки масштаба (`+`, `−`, `1x`) нужно сгруппировать в компактный
   блок. Иконки/символы не должны сжиматься рамкой.

## Контракт

| Параметр | Значение |
|---|---|
| Исходник | `import/atlas_inventory_ui.png` |
| Сетка | **4×4**, 6 занятых панелей, 10 пустых (запас) |
| Размер листа | **2048×2048** (ячейка 512×512) |
| Рантайм | нарезка в `client/assets/textures/ui/` (размер по фактическому применению; не сжимать иконку толстой рамкой) |
| Фон | плоская маджента `#FF00FF`, без градиента и теней |
| Стиль | постапокалиптический металл/ржавчина, толстые читаемые формы, без мелкого шума |

## Порядок панелей

| # | id | Назначение |
|---|---|---|
| 1 | `slot_selected` | Рамка выбранного слота инвентаря (квадратная, яркий янтарный акцент) |
| 2 | `slot_hover` | Рамка наведения на слот (квадратная, спокойный акцент) |
| 3 | `detail_panel` | Панель деталей предмета (прямоугольная, нейтральная) |
| 4 | `map_zoom_group` | Компактная подложка для группы кнопок карты `-/1x/+` (горизонтальная) |
| 5 | `button_icon` | Квадратная кнопка под иконку (арт внутри, без тяжёлой рамки, центр пустой) |
| 6 | `button_icon_active` | Та же кнопка под иконку, активное состояние |
| 7–16 | — | пустая маджента (запас) |

## Силуэты/ограничения

- Без текста, цифр, символов `+`, `-`, `1x`, без иконок внутри.
- Без тонких линий, мелких заклёпок-пыли, мелкой сетки.
- Чёткий силуэт, центральная область максимально свободна под контент.
- `slot_selected`: заметный янтарный/золотой контур, не кислотный.
- `map_zoom_group`: одна горизонтальная капсула/панель на 3 элемента.
- `button_icon`: рамка тонкая по ощущению, не съедает центр (центр ~70–75%).
- Каждый элемент в пределах своей ячейки, не касается краёв.

## Промпт (Kimi / Qwen)

Square 2048×2048 sprite sheet, 4×4 grid (16 equal cells). Flat magenta background #FF00FF. Post-apocalyptic UI frame atlas, chunky metal shapes, worn steel/brass, thick readable contours, cel-shaded, single top-left light. No text, no numbers, no symbols, no icons, no shadows, no thin details.

Panel 1 (slot_selected): square item-slot frame with amber/gold highlight, thick chunky border, large empty center.
Panel 2 (slot_hover): square item-slot frame with muted steel highlight, thick border, large empty center.
Panel 3 (detail_panel): rectangular info panel frame, dark worn metal, neutral, large empty center.
Panel 4 (map_zoom_group): horizontal grouped control backing for three buttons, dark metal capsule/panel, three subtle inner bays, large readable shape.
Panel 5 (button_icon): square icon-button frame, thin-feeling border, very large empty center for icon art.
Panel 6 (button_icon_active): same square icon-button frame with amber active glow/border.
Panels 7-16: empty, only flat magenta #FF00FF.

Each element centered, inside its cell, no edge touching. No tiny ornaments.
