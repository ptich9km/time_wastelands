# 29 — Scene activity vignettes (caravan, faction call, stalker)

## Назначение

Крупные сюжетные сценки поверх фона локации: караван с грузом и перестрелкой,
призыв фракции (два окопа с флагами) и спасение сталкера. Это не часть фона и
не иллюстрация для галереи: клиент ставит сценку HTML-оверлеем и анимирует
вспышки выстрелов, отдачу и дым через CSS.

## Текущее состояние

Источник `import/atlas_poi_props1.png` (2×2, 2048×2048) нарезан в
`client/assets/scene/`:

- `caravan.png` — грузовик, ящики, двое стрелков;
- `faction_call.png` — два окопа, советский и американский флаги, стрелки;
- `stalker.png` — сталкер за баррикадой.

`client/js/screens/scene-activity.js` показывает эти панели как HTML-оверлей;
CSS даёт лёгкий пульс/отдачу всей картинке. `--neutralize-ground` убирает розово-магентовый ореол от нарисованной земли/тени. Вспышки выстрелов уже вшиты в арт.
Клик по каравану запускает перехват, по solo-активности — join.

## Контракт атласа

- Источник: `import/atlas_scene_activities.png`
- Сетка: **2×2**, 2048×2048, ячейка 1024×1024
- Использованы первые **3** панели, четвёртая — пустая плоская маджента
- Фон: строго `#FF00FF` (255,0,255), без тени, земли, градиента и сетки
- Runtime: `client/assets/scene/<name>.png`, 512×512
- Порядок панелей:
  1. `caravan` — грузовик каравана с открытым кузовом, ящики/бочки, двое
     стрелков за укрытием, вспышки выстрелов;
  2. `faction_call` — два окопа друг напротив друга, флаги двух фракций,
     двое стрелков, вспышки;
  3. `stalker` — сталкер в приседе за обломками, ведёт огонь вправо.
- Одна сценка на панель, 70–80% ячейки, ничего не пересекает границу.
- Никакого текста, цифр, UI, стрелок, крови и крупных построек.

## Компактный промпт

```text
ROLE/PURPOSE: production vignette atlas for a browser game location overlay. ONE PNG sheet only, not an illustration, not a poster.

SUBJECT: three post-apocalyptic firefight vignettes in the same 3/4 top-down camera, same scale and outline weight:
1. caravan ambush: armored cargo truck with an open rear, scattered crates and barrels, two figures firing from behind cover, muzzle flashes;
2. faction call: two opposing trench positions, one red Soviet flag and one blue-grey USA flag, two crouched shooters, muzzle flashes;
3. stalker rescue: a crouched stalker behind a scrap-metal barricade firing to the right, muzzle flash.

ART: gritty wasteland, chunky readable silhouettes, clean cel shading, limited palette: soot #1a1614, rust #7a3b2a, dust #3a322c, faded olive #4a5038, warning orange #c27a33, dirty brass #b08a52. Dark contour, broad shapes. No thin wires, chains, rods, spokes, antennas, micro bolts or hairline cracks.

LAYOUT: 2048x2048 PNG, strict 2 columns x 2 rows, cell 1024x1024. Use the first three panels left-to-right, top-to-bottom in the order listed. Leave the fourth panel EMPTY flat magenta. One vignette per used panel, centered, 70-80% of the cell, at least 40px clean margin. Nothing crosses a cell boundary.

BACKGROUND: flat solid magenta #FF00FF in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no text, no labels, no watermark.

EXCLUDE: character portraits, creatures, text, UI, arrows, huge buildings, gore, blood, smoke clouds, extra props.
```

## Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_poi_props1.png \
  --out client/assets/scene \
  --cols 2 --rows 2 \
  --names caravan,faction_call,stalker \
  --canvas-w 512 --canvas-h 512 \
  --figure-h 480 --align center --despill --neutralize-ground
```

## Подключение

- `scene-activity.js` уже выбирает тип по `titleKey` активности:
  `solo_faction_call` → `faction`, `solo_stalker_*` → `stalker`, остальные solo
  бои → `crossfire`; караван приходит из `GET /api/location/:id` (`caravans`).
- `buildSceneActivityStage` уже берёт `/assets/scene/<kind>.png`; `crossfire`
  использует `stalker.png` как общую сценку одиночной засады.
- Пульс/отдача всей панели — `.scene-activity-art` в `client/css/style.css`;
  старые CSS-слои вспышек оставлены только как исторический fallback.
