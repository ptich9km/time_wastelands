# Раса роботов: самоделки мастерской

Дополнение к `05-kimi-atlas-prompts.md` и `20-repair-targets-caravans.md`.
Шесть маленьких самодельных роботов — новая раса враждебных мобов. В городе
живёт дружелюбный `robot_helper`, а на заводе и в институте встречаются
сломанные/взбесившиеся экземпляры.

## 1. Контракт ассета

| Параметр | Значение |
|---|---|
| Исходник | один PNG 2048×2048 |
| Сетка | 3 колонки × 2 строки |
| Ячейка | 682×1024 px |
| Рантайм | 48×48 px |
| Фон | плоская маджента `#FF00FF` |
| Ракурс | три четверти сверху, свет сверху-слева |
| Направление | лицом вправо |
| Золотые варианты | `gold_variant.py`, не генерация |
| Элитные | не нужны: у роботов нет `elite_candidate` |

Шесть моделей:

| # | id | Модель | Ниша |
|---|---|---|---|
| 1 | `robot_integral` | Интеграл | тяжёлый брут, ЭЛТ-корпус |
| 2 | `robot_arduino` | Arduino | мелкий быстрый pack-робот |
| 3 | `robot_stm32` | STM32 | четырёхногий стрелок |
| 4 | `robot_orange_pi` | Orange Pi | поддержка/управление роем |
| 5 | `robot_raspberry_pi` | Raspberry Pi | камера и две гусеницы |
| 6 | `robot_repka_pi` | Repka Pi | дешёвый таранный робот |

## 2. Общий блок промта

```text
ROLE/PURPOSE: production sprite-sheet atlas for a browser post-apocalyptic game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet.

SUBJECT: six small homemade robots built from computer boards and scrap, one robot per panel, reading order row by row. Same art direction, same camera, same light and same outline weight across all six panels.

ART DIRECTION: gritty post-apocalyptic 2D game sprite, chunky readable silhouette, clean cel shading, limited palette, three-quarter top-down view about 30 degrees, light from the upper-left. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, warning orange #c27a33, faded olive #3a5a3a, bone #d4c9b8, circuit green #3a8a6a, circuit blue #3a5a8a, circuit red #9a2e44.

GAME-SCALE READ: every panel is cut down to 48x48 px. The robot must read at that size. Minimum detail width at source: 24 px. No thin antennas, no thin wires, no hairline legs, no micro chips, no tiny LEDs, no thin barrels. Every wheel, board, screen and tool is a broad shape.

BACKGROUND: flat solid magenta #FF00FF chroma key in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame.

LOCKS: identical scale family, identical light direction, identical outline weight across all panels; exactly one robot per panel; no duplicates; nothing touches a neighbouring panel; all robots face right.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, extra objects, duplicated panels, humans, hands, gore, smoke covering the whole panel, UI, frames, tiny circuit traces.
```

## 3. Панели

```text
1 INTEGRAL: a heavy robot built from an old Soviet computer case, wide beige-grey box body, green CRT screen face, thick metal handle on top, two broad tank tracks, one chunky arm ending in a relay fist, rusted corners, warning-orange panel. It looks like a repurposed industrial computer, not a sleek android.
2 ARDUINO: a tiny teal circuit-board robot, rounded rectangular body, two big rubber wheels, two large round eyes, one thick antenna with a chunky LED, a fat microcontroller chip on the chest, exposed pins drawn as broad blocks, orange accent. Small and fast.
3 STM32: a blue circuit-board robot on four thick spider legs, low rectangular body, one wide camera eye, two stubby sensor horns, a fat orange connector block on the back. Clearly four-legged and stable.
4 ORANGE PI: an orange board robot with a round body, one wide central tread, two thick antenna arms, a big glowing green core, a small circular sensor face, exposed board edges. Looks like a rolling controller.
5 RASPBERRY PI: a raspberry-red board robot with two broad tank tracks, a wide rectangular body, two antennae, one big camera lens on the front, thick homemade armor plates, warning-orange stripe. Looks heavier and more military than Arduino.
6 REPKA PI: a cheap green board robot, squat wide body, two big tractor wheels, a thick front ramming plate, two simple round eyes, exposed battery block on the back, orange warning stripe. Clearly the cheapest and most ramshackle of the six.
```

## 4. Раскладка и нарезка

```text
LAYOUT: ONE 2048x2048 PNG. Strict 3 columns x 2 rows. Cell size 682x1024 px. Panel centers: x = 341, 1024, 1707; y = 512, 1536. Keep every robot inside a 520x700 px box around its center, leaving at least 80 px of clean magenta on all sides. Robot 1 is row 1 column 1, robot 6 is row 2 column 3. No extra row, no extra column, no rotation of the whole sheet.
```

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas_robot_race.png \
  --out client/assets/mobs --cols 3 --rows 2 \
  --canvas-w 48 --canvas-h 48 --figure-h 40 --feet-y 46 \
  --names robot_integral,robot_arduino,robot_stm32,robot_orange_pi,robot_raspberry_pi,robot_repka_pi
```

После нарезки:

```bash
python3 art_extraction/tools/gold_variant.py \
  --dir client/assets/mobs \
  --only robot_integral,robot_arduino,robot_stm32,robot_orange_pi,robot_raspberry_pi,robot_repka_pi \
  --force
```

## 5. Текущий рантайм

`robot_integral` уже имеет анимационный лист: 15 кадров в
`client/assets/mobs/robot_integral/`, статичный `robot_integral.png` обновлён
по `idle_1` и остаётся fallback-иконкой. `client/js/battle/robot-sprites.js`
задаёт клипы, `hex-render.js` проигрывает idle/walk/attack/death, а
`battle-map.js` триггерит attack/death по свежим логам.

Остальные пять роботов пока используют процедурные 48×48 заглушки из
`scripts/gen_robot_assets.py`. Золотые варианты сделаны `gold_variant.py` из
базовых PNG; элитных вариантов нет, потому что у роботов нет тега
`elite_candidate`.

## 6. Связь с данными

- `data/mobs.json`: шесть мобов с тегами `robot`, `construct`, `diy`;
- `rusty_factory`: Arduino, Repka Pi, STM32;
- `institute_9`: Orange Pi, Raspberry Pi, Integral;
- `npc.robot_helper` в Заре — дружелюбный «Интеграл-М»;
- `loot`: `scrap_metal`, `electronics`, `army_tag`.

## 7. Минимальная анимация (v0.8)

Текущие роботы — статичные 48×48 PNG. Для анимации нужен **отдельный лист
на каждого робота**, 4×4 кадра: 4 клипа по 4 кадра. Это минимум, который уже
читается в бою и не превращает одного робота в 36-кадрового босса.

| Строка | Клип | Кадры | Назначение |
|---|---|---|---|
| 1 | `idle` | 4 | остановка, лёгкое покачивание/мигание |
| 2 | `walk` | 4 | движение, переваливание/шаги/гусеницы |
| 3 | `attack` | 4 | прицел → выстрел лазера → отдача → возврат |
| 4 | `death` | 3 | короткое замыкание, оседание, последний кадр низкий |

Панель 16 — пустая маджента под водяной знак Qwen. Поэтому в листе 15
кадров, а не 16: `4 + 4 + 4 + 3`. Это осознанный компромисс, чтобы Qwen-лейбл
не попал на `death_3`.

Контракт:

- один PNG 2048×2048 на робота;
- строго 4×4, ячейка 512×512;
- рантайм-кадр 48×48, тот же масштаб, что статичные мобы;
- все кадры лицом вправо, клиент зеркалит;
- никаких текстов, цифр, рамок, пола и теней;
- силуэт и палитра робота одинаковы во всех 16 кадрах.

Имена кадров и нарезка:

```bash
robot=robot_integral
names=""
for clip in idle walk attack; do
  for n in 1 2 3 4; do names+="${robot}_${clip}_${n},"; done
done
for n in 1 2 3; do names+="${robot}_death_${n},"; done

python3 art_extraction/tools/sprite_tools.py cut-grid "import/atlas_${robot}.png" \
  --out "client/assets/mobs/${robot}" --cols 4 --rows 4 \
  --canvas-w 48 --canvas-h 48 --figure-h 44 --feet-y 46 \
  --names "${names%,}"
```

Команду повторить для всех шести: `robot_integral`, `robot_arduino`,
`robot_stm32`, `robot_orange_pi`, `robot_raspberry_pi`, `robot_repka_pi`.
16-ю панель не нарезать.

Рантайм-манифест:

```text
client/assets/mobs/<robot>/idle_1.png ... idle_4.png
client/assets/mobs/<robot>/walk_1.png ... walk_4.png
client/assets/mobs/<robot>/attack_1.png ... attack_4.png
client/assets/mobs/<robot>/death_1.png ... death_4.png
```

Статичный `client/assets/mobs/<robot>.png` остаётся fallback-иконкой для
списка участников и старых сохранений.

### Промт для одного робота

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, one robot, 16 frames. Flat magenta #FF00FF background, no text, no watermark, no floor, no shadow. Same silhouette, palette, scale and light direction in every frame. Robot faces right. Runtime 48x48.

ROW 1 IDLE: 4-frame loop. 1 neutral stop; 2 small body bob/sensor blink; 3 weight shift; 4 return to neutral.
ROW 2 WALK: 4-frame loop. 1 contact step; 2 weight down; 3 opposite step; 4 passing pose.
ROW 3 ATTACK: 4-frame sequence. 1 aim/lock, emitter glows; 2 charge peak; 3 fire/recoil; 4 return to aim.
ROW 4 DEATH: 4-frame collapse. 1 short-circuit jolt; 2 tilt; 3 fall; 4 low broken heap.

ROBOT: <insert one of the six robot descriptions from section 3>
No extra frames, no extra robots, no beams drawn on the sheet (the laser is rendered by the client).
```

## 8. Механика: лазерное целеуказание

Идея: **все роботы стреляют лазером, но сначала показывают линию**. Это делает
расу не «жирнее», а читаемее: игрок видит угрозу и может выйти из линии,
сломать LOS или убить робота до выстрела.

Предлагаемое поведение:

1. Робот выбирает цель и линию до неё.
2. На клетках рисуется линия/конус лазера и маркер цели.
3. Игрок имеет один ход, чтобы выйти из линии.
4. На следующем ходу робота лазер стреляет по линии.
5. Если игрок вышел из линии или LOS сломан — промах.
6. После выстрела — кулдаун 2–3 хода.
7. Пока лазер на кулдауне, робот стреляет **коротким прямым выстрелом**:
   без телеграфа, меньше урон, короче дальность. Это не даёт роботу
   простаивать и не превращает каждый ход в «наведись и жди».

Не все лазеры должны быть одинаковыми:

| Робот | Лазер | Особенность |
|---|---|---|
| Arduino | короткий, слабый | быстрый, часто стреляет |
| STM32 | средний, узкий | пробивает первую цель и идёт дальше |
| Integral | тяжёлый, широкий | дольше целится, ломает укрытие |
| Orange Pi | поддерживающий | подсвечивает цель, усиливает союзный лазер |
| Raspberry Pi | длинный, точный | видит дальше, но медленнее |
| Repka Pi | короткий, широкий | дешёвый, с разбросом |

Ограничения, чтобы не было ада:

- не больше 1–2 активных целеуказаний на одну вражескую группу;
- линия не должна накрывать все возможные укрытия одновременно;
- кулдаун обязателен: иначе пачка роботов создаёт «стену лазеров»;
- союзники-роботы не должны случайно стрелять по своим без отдельного правила;
- телеграф должен быть виден до подтверждения хода.

Что нужно в коде, если делать:

- `MobAbilityKindSchema`: добавить `laser`;
- `PendingAbilitySchema`: добавить `shape: 'line'`, `path: HexCoord[]`,
  возможно `width`;
- `decideMobAction`: выбирать линию, а не только круг;
- `runEnemyTurn`: резолвить попадание по участникам на линии, проверять LOS;
- `hex-render.js`: рисовать линию и подсвечивать гексы;
- `battle-map.js`: показать intent «лазер: линия»;
- тесты на выход из линии, LOS, кулдаун и friendly fire.

Пока это **только контракт в документе**. Движок сейчас умеет только
круговой `radius` у `pendingAbility`; линию и луч надо добавлять отдельно.

## 9. Промт: `robot_integral`

Первый анимационный лист. Qwen-водяной знак должен попасть в пустую панель 16,
поэтому кадров 15, а не 16.

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One robot, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no cast shadow, no scenery. Same silhouette, same palette, same scale, same light from upper-left in every frame. Robot faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin wires, no thin antennas, no hairline legs, no micro bolts.

ROBOT: a heavy robot built from an old Soviet computer case. Wide beige-grey box body, green CRT screen face, thick metal handle on top, two broad tank tracks, one chunky arm ending in a relay fist, rusted corners, warning-orange panel on the chest. Repurposed industrial computer, not a sleek android. Damaged but functional.

ROW 1 IDLE / STOP: 4-frame loop. 1 neutral stop; 2 body settles, CRT flickers; 3 small weight shift; 4 return to neutral.
ROW 2 WALK: 4-frame loop. 1 left track contact; 2 body lurches down; 3 right track contact; 4 passing pose. Heavy, slow, top-heavy.
ROW 3 ATTACK: 4-frame sequence. 1 relay arm rises and emitter lens glows; 2 charge peak, orange light in the lens; 3 fire/recoil, body rocks back; 4 return to aim. Do NOT draw the laser beam on the sheet; the game client draws the beam.
ROW 4 DEATH: first 3 panels only. 1 short-circuit jolt, green screen glitches; 2 tilts sideways, tracks stop; 3 collapsed low heap, screen dark. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No extra robot, no duplicated frames, no beam, no text, no numbers, no UI, no watermark except the unavoidable generator mark in the empty panel.
```

После генерации:

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas_robot_integral.png \
  --out client/assets/mobs/robot_integral --cols 4 --rows 4 \
  --canvas-w 48 --canvas-h 48 --figure-h 44 --feet-y 46 \
  --names robot_integral_idle_1,robot_integral_idle_2,robot_integral_idle_3,robot_integral_idle_4,robot_integral_walk_1,robot_integral_walk_2,robot_integral_walk_3,robot_integral_walk_4,robot_integral_attack_1,robot_integral_attack_2,robot_integral_attack_3,robot_integral_attack_4,robot_integral_death_1,robot_integral_death_2,robot_integral_death_3
```
