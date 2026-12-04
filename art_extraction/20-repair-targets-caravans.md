# Ремонтные цели и караванная техника

Дополнение к `05-kimi-atlas-prompts.md`, `12-special-weapons-prompts.md` и
`19-boss-animation-atlas.md`. Здесь только техника, которую чинят инженеры и
встречают на караванных маршрутах.

## 1. Зачем этот лист

В Spec-15 ремонтные работы `repair_<faction>` — это сдача материалов на базу.
Игроку нужно видеть, **что именно** ремонтируют. Один общий атлас закрывает
четыре типа целей:

| `repairTargetId` | Что на панели | Фракция ремонта |
|---|---|---|
| `repair_robot` | ремонтный робот, повреждённый | soviet |
| `repair_turret` | автоматическая турель | usa |
| `repair_car` | брошенный автомобиль | europe |
| `repair_caravan_truck` | караванный грузовик с товарами | china |

Караванные грузовики также нужны для будущих караванных сцен и дорожных
событий. Поэтому в атлас добавлены отдельные варианты грузовика и прицепа.

## 2. Контракт ассета

| Параметр | Значение |
|---|---|
| Исходник | один PNG 2048×2048 |
| Сетка | 4 колонки × 2 строки |
| Ячейка | 512×512 px |
| Рантайм-кадр | 96×96 px |
| Фон | плоская маджента `#FF00FF` |
| Ракурс | три четверти сверху, около 30°, свет сверху-слева |
| Направление | техника стоит/едет вправо, клиент может зеркалить |
| Прозрачность | резка `sprite_tools.py`, не альфа модели |

8 панелей, порядок слева-направо, сверху-вниз:

1. `repair_robot` — ремонтный робот;
2. `repair_turret` — автоматическая турель;
3. `repair_car` — легковой автомобиль;
4. `repair_caravan_truck` — караванный грузовик с тюками;
5. `cargo_loader_robot` — погрузочный робот;
6. `heavy_turret` — тяжёлая турель;
7. `technical_pickup` — техничка с кузовом;
8. `caravan_trailer` — прицеп с товарами.

Правила:

- одна машина/робот/турель на панель;
- никаких людей, водителей, рук, кабелей-волосинок, тонких антенн, цепей,
  тонких стволов и микро-болтов;
- все колёса, гусеницы, капоты и ящики — широкие и читаемые на 96×96;
- никаких надписей, номеров, флагов, логотипов, сетки, пола и теней;
- у повреждённых целей допустимы крупные вмятины, сорванные панели и
  толстые пучки проводов, но не мелкая паутина деталей.

## 3. Общий блок промта

Вставлять перед списком панелей.

```text
ROLE/PURPOSE: production sprite atlas for a browser post-apocalyptic game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet.

SUBJECT: eight chunky wasteland machines and vehicles, one object per panel. Same art direction, same camera, same light and same outline weight across all eight panels.

ART DIRECTION: gritty post-apocalyptic 2D game sprite, chunky readable silhouette, clean cel shading, limited palette, three-quarter top-down view about 30 degrees, light from upper-left. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, warning orange #c27a33, faded olive #3a5a3a, bone #d4c9b8, dirty canvas #8a7458.

GAME-SCALE READ: every panel is cut down to 96x96 px. The object must read at that size. Minimum detail width at source: 24 px. No thin antennas, no thin wires, no thin barrels, no chains, no hairline cracks, no micro bolts, no separate fingers, no tiny tools.

BACKGROUND: flat solid magenta #FF00FF chroma key in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame.

LOCKS: identical scale family, identical light direction, identical outline weight across all panels; exactly one object per panel; no duplicates; nothing touches a neighboring panel.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, extra objects, duplicated panels, people, drivers, hands, gore, smoke covering the whole panel, UI, frames.
```

## 4. Строки панелей

```text
1 REPAIR ROBOT: a squat humanoid service robot, broad boxy torso, thick short legs, heavy rounded shoulders, one multi-tool arm with a fat welding torch, one clamp arm, a wide single-lens head, exposed but chunky repair panels, rusted olive and orange paint, scorched chest plate. Clearly damaged but standing: one shoulder panel hanging open, a fat cable bundle visible. No thin antenna.
2 AUTOMATIC TURRET: a low tripod turret with three thick legs, a broad rotating dome, one short fat twin-barrel block, a large ammo drum on the side, warning-orange stripe, chipped olive armor. The barrels are short and wide, not needle-thin. A small damaged side plate hangs open.
3 ABANDONED CAR: a compact post-apocalyptic sedan, broad boxy body, thick wheels, one door missing, cracked windshield as a broad opaque shape, rusted roof rack, faded brown paint, one wheel on a chunky block. Readable sedan silhouette at 96x96. No thin mirrors.
4 LOADED CARAVAN TRUCK: a heavy flatbed cargo truck with a broad cab, large six wheels, thick bumpers, a tall canvas-covered cargo bed with fat crates and bundles tied with broad straps. Loaded with trade goods, patched canvas, ochre and rust palette. The truck faces right. No thin ropes, only broad straps.
5 CARGO LOADER ROBOT: a heavy four-wheel loader robot, low rectangular body, wide forklift-like lifting arms, one big crate on the forks, large warning-orange panel, thick hydraulic cylinders. Chunky industrial silhouette, no thin rails.
6 HEAVY TURRET: a tracked twin-gun turret, broad armored base, wide tracks, thick rotating turret block, two stubby heavy barrels, ammo boxes on the sides, dark steel and rust, warning-orange plate. Clearly heavier and wider than panel 2.
7 TECHNICAL PICKUP: a wasteland pickup truck with a wide cab, cut-down cargo bed, roll bar with two large headlights, four thick tires, a mounted broad cargo box, rust and faded green paint, one chunky jerrycan. No thin frame tubes.
8 CARAVAN TRAILER: a two-axle cargo trailer, broad canvas cover, fat crates and sacks stacked inside, thick hitch bar at the front, patched tarpaulin, rope tie-downs drawn as broad straps, ochre and rust palette. It reads as a loaded trailer, not a pile of boxes.
```

## 5. Раскладка

```text
LAYOUT: ONE 2048x2048 PNG. Strict 4 columns x 2 rows. Cell size 512x512 px. Panel centers: x = 256, 768, 1280, 1792; y = 256, 768. Keep every object inside a 420x420 px box around its center, leaving at least 46 px of clean magenta on all sides. Object 1 is row 1 column 1, object 8 is row 2 column 4. No extra row, no extra column, no rotation of the whole sheet.
```

## 6. Нарезка и рантайм

Рантайм-каталог для будущих ремонтных карточек и караванных сцен:

`client/assets/repair/`

`cut-grid` здесь не подходит: сгенерированные ряды не выровнены по сетке
512×1024, и нижний ряд попадает в ячейку верхнего. Используется `cut-rows`:
он режет по реальным полосам и не приклеивает соседнюю технику.

```bash
python3 art_extraction/tools/sprite_tools.py cut-rows import/atlas_repair_targets.png \
  --out client/assets/repair --rows 2 \
  --canvas-w 96 --canvas-h 96 --figure-h 88 \
  --names repair_robot,repair_turret,repair_car,repair_caravan_truck,cargo_loader_robot,heavy_turret,technical_pickup,caravan_trailer
```

Исходник и промежуточные файлы остаются в `import/` и не коммитятся.
PNG уже нарезаны в `client/assets/repair/`; карточка контракта показывает
`repairTargetId` через `/assets/repair/<id>.png`.

## 7. Связь с данными

`repairTargetId` уже отдаётся в `GET /api/contracts` для generated-ремонтов:

- `repair_soviet` → `repair_robot`;
- `repair_usa` → `repair_turret`;
- `repair_europe` → `repair_car`;
- `repair_china` → `repair_caravan_truck`.

Пока PNG нет, UI показывает только текст `repair_target.*.name`; это
намеренно, чтобы не подставлять чужие иконки.
