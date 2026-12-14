# 54 — Маркеры карты мира (статика) и анимированные маркеры

## Зачем

На карте мира события/сервисы/активные бои/караваны/телепорты показываются
emoji и CSS-значками, а POI-метки однотипны. Нужен единый статичный набор
маркеров (иконки 32×32 для SVG/HTML-маркеров) и 4-кадровая анимация пульса
для активных точек (бой, караван, телепорт, пробуждение босса шахты).

## Контракт

| Параметр | Статичные маркеры | Анимированные маркеры |
|---|---|---|
| Файл-исходник | `import/map_markers_atlas.png` | `import/map_markers_anim_atlas.png` |
| Формат | **1:1, 2048×2048 PNG** | **1:1, 2048×2048 PNG** |
| Сетка | 4×4, ячейка 512×512 | 4×4, ячейка 512×512 |
| Занятые панели | 1–12, 13–16 запас | 1–16 (4 цикла × 4 кадра) |
| Рантайм | 32×32 RGBA в `client/assets/icons/map/` | 48×48 RGBA в `client/assets/fx/map/` |
| Фон | плоская маджента `#FF00FF` | плоская маджента `#FF00FF` |
| Нарезка | `cut-grid --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe` | `cut-grid --canvas-w 48 --canvas-h 48 --figure-h 42 --align center --despill-fringe` |

Стиль: чанки-иконки с толстым тёмным контуром, без оружия/крови/черепов,
читаемо на 24–32 px; палитра: янтарь `#FFCF4A`, сталь `#8A8A7A`, ржавчина
`#7A3B2A`, красный `#E04A3A`, синий `#5A9BD8`, зелёный `#97D174`.

## 1. Статичные маркеры — `import/map_markers_atlas.png`

| # | Имя | Что на иконке |
|---:|---|---|
| 1 | `marker_battle` | красная зубчатая звезда/знамя тревоги (без оружия) |
| 2 | `marker_caravan` | грузовичок с тентом и коробками |
| 3 | `marker_boss` | светящийся оранжевый глаз/аура в тёмном круге (без черепа) |
| 4 | `marker_teleport` | синяя спираль/кольцо портала |
| 5 | `marker_event` | жёлтая звезда-искра с восклицательным знаком |
| 6 | `marker_shop` | стопка армейских жетонов/монет |
| 7 | `marker_workshop` | скрещённые гаечный ключ и молоток |
| 8 | `marker_bank` | стальной сейф с круглой дверцей |
| 9 | `marker_hospital` | белый/зелёный медицинский крест |
| 10 | `marker_arena` | круглый щит-арена с парой флажков |
| 11 | `marker_dungeon` | каменная арка-вход в подземелье |
| 12 | `marker_quest` | золотой ромб-указатель/свиток |
| 13–16 | — | пустая маджента (запас; 16-я под водяной знак) |

## 2. Анимированные маркеры — `import/map_markers_anim_atlas.png`

4 колонки — 4 кадра бесшовного пульса/цикла; ряды — тип маркера. Центр
иконки остаётся на месте, меняется кольцо/свечение/блик.

| Ряд | Панели | Анимация |
|---|---|---|
| 1 | 1–4 | `battle_pulse_0..3` — красное зубчатое кольцо пульсирует (расширяется-сжимается) |
| 2 | 5–8 | `caravan_move_0..3` — грузовичок слегка покачивается, крутятся колёса/блик |
| 3 | 9–12 | `teleport_glow_0..3` — синяя спираль портала вращается, искры мерцают |
| 4 | 13–16 | `boss_aura_0..3` — оранжевая аура/глаз пульсирует по кругу |

## 3. Компактные промты для Qwen/Kimi (по одному листу)

### Лист 1 — статичные маркеры карты

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. Panels 1-12 contain chunky wasteland world-map marker icons, one centered per cell, about 72% of the cell; panels 13-16 MUST be pure flat magenta #FF00FF and empty. Thick dark outline, clean bold shapes readable at 24x24 and 32x32, no weapons, no skulls, no blood, no text, letters, numbers, frames, grid lines, shadows or thin details. Palette: amber #FFCF4A, steel #8A8A7A, rust #7A3B2A, red #E04A3A, blue #5A9BD8, green #97D174.

Row 1:
1. Battle marker: red jagged starburst alarm badge, no weapons.
2. Caravan marker: chunky truck with canvas cover and boxes.
3. Boss marker: glowing orange eye/aura inside a dark round ring, no skull.
4. Teleport marker: blue swirling portal ring.

Row 2:
5. Event marker: yellow spark-star with an exclamation mark.
6. Shop marker: stack of round brass army tokens.
7. Workshop marker: crossed wrench and hammer.
8. Bank marker: steel safe with a round door wheel.

Row 3:
9. Hospital marker: white-green medical cross.
10. Arena marker: round shield badge with two small flags.
11. Dungeon marker: stone archway entrance.
12. Quest marker: golden diamond signpost.

Row 4: pure flat magenta #FF00FF, empty.
```

### Лист 2 — анимированные маркеры карты

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. All 16 cells are used. 4 rows x 4 columns of looping world-map marker icons, each centered in its cell about 75% of the cell, chunky readable shapes with thick dark outline, readable at 48x48. No weapons, no skulls, no text, no frames, no grid lines, no background shadows. Within each row keep the icon shape identical across the 4 frames; animate only the ring pulse, rim shine or rotation for a seamless 4-frame loop.

Row 1 (frames 1-4): BATTLE marker: red jagged ring pulsing wider and narrower around a small center badge.
Row 2 (frames 5-8): CARAVAN marker: chunky canvas truck gently bobbing, wheels and a small warm highlight shifting.
Row 3 (frames 9-12): TELEPORT marker: blue portal spiral rotating a quarter turn per frame with tiny glints.
Row 4 (frames 13-16): BOSS marker: glowing orange eye/aura pulsing smoothly with a soft ring.

No text, no letters, no numbers, no watermark.
```

## 4. Нарезка после получения

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/map_markers_atlas.png --out client/assets/icons/map \
  --cols 4 --rows 4 \
  --names marker_battle,marker_caravan,marker_boss,marker_teleport,marker_event,marker_shop,marker_workshop,marker_bank,marker_hospital,marker_arena,marker_dungeon,marker_quest \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/map_markers_anim_atlas.png --out client/assets/fx/map \
  --cols 4 --rows 4 \
  --names battle_pulse_0,battle_pulse_1,battle_pulse_2,battle_pulse_3,caravan_move_0,caravan_move_1,caravan_move_2,caravan_move_3,teleport_glow_0,teleport_glow_1,teleport_glow_2,teleport_glow_3,boss_aura_0,boss_aura_1,boss_aura_2,boss_aura_3 \
  --canvas-w 48 --canvas-h 48 --figure-h 42 --align center --despill-fringe
```

Подключение: статичные маркеры — в `client/js/screens/map.js` (HTML-маркеры
и легенда), анимация — 4-кадровый цикл для активных маркеров (бои, караваны,
телепорты, босс шахты) в CSS/JS карты.
