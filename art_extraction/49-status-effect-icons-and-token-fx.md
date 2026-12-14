# 49 — Статус-эффекты боя: статичные иконки и анимированные оверлеи

## Зачем

В списке участников эффекты показываются текстовыми бейджами
(`battle-effect-badge`), а на гексах огонь/дым/вспышка рисуются
процедурным SVG/CSS. Нужны единые рисованные иконки статусов для бейджа и
анимированные оверлеи на токен (огонь, яд, оглушение, лечение/бафф).

## Контракт

| Параметр | Статичные иконки | Анимированные оверлеи |
|---|---|---|
| Файл-исходник | `import/status_effect_icons_atlas.png` | `import/token_status_fx_atlas.png` |
| Формат | **1:1, 2048×2048 PNG** | **1:1, 2048×2048 PNG** |
| Сетка | 4×4, ячейка 512×512 | 4×4, ячейка 512×512 |
| Занятые панели | 1–12, 13–16 запас | 1–16 (4 цикла × 4 кадра) |
| Рантайм | 32×32 RGBA в `client/assets/icons/status/` | 64×64 RGBA в `client/assets/fx/status/` |
| Фон | плоская маджента `#FF00FF` | плоская маджента `#FF00FF` |

## 1. Статичные иконки статусов — `import/status_effect_icons_atlas.png`

Толстые читаемые пиктограммы 32×32, тёмный контур, один цветовой акцент на
эффект; без текста, рамок, цифр.

| # | Имя | Иконка |
|---:|---|---|
| 1 | `burn` | язык пламени, оранжево-красный с жёлтой серединой |
| 2 | `poison` | зелёная капля/пузырь с черепом-намёком или тремя пузырями |
| 3 | `bleed` | три красные капли крови |
| 4 | `stun` | три жёлтые звёздочки по кругу |
| 5 | `smoke` | серое облако дыма из трёх клубов |
| 6 | `flash` | жёлтая вспышка-звезда с белым центром |
| 7 | `buff` | золотая стрелка вверх на щите/круге |
| 8 | `stealth` | тёмный силуэт глаза с перечёркнутой линией |
| 9 | `arm_broken` | сломанная рука/кость с красной трещиной |
| 10 | `leg_broken` | сломанная нога/кость с красной трещиной |
| 11 | `concussion` | спираль/кружится голова, жёлто-серый |
| 12 | `overheat` | термометр/ствол с красной шкалой и волнами жара |
| 13–16 | — | пустая маджента (запас; 16-я под водяной знак) |

## 2. Анимированные оверлеи на токен — `import/token_status_fx_atlas.png`

4 колонки — 4 кадра бесшовного цикла; ряды — эффект. Объект по центру
ячейки, занимает ~75%, рассчитан на наложение поверх токена 64×64; без
подложки-круга и без текста, только сам эффект.

| Ряд | Панели | Анимация |
|---|---|---|
| 1 | 1–4 | `burn_0..3` — языки пламени и искры вверх, 4 фазы покачивания |
| 2 | 5–8 | `poison_0..3` — зелёные пузыри поднимаются и лопаются |
| 3 | 9–12 | `stun_0..3` — три жёлтые звёздочки вращаются по кругу |
| 4 | 13–16 | `buff_0..3` (лечение/бафф) — золотые искры и мягкое кольцо пульсируют |

## 3. Компактные промты для Qwen/Kimi (по одному листу)

### Лист 1 — статичные иконки статусов

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. Panels 1-12 contain chunky wasteland game status effect icons, one centered per cell, about 72% of the cell; panels 13-16 MUST be pure flat magenta #FF00FF and empty. Thick dark outline, clean bold shapes readable at 32x32, same dark post-apocalyptic UI palette, no text, letters, numbers, frames, grid lines, shadows, or thin details.

Row 1:
1. Burn: orange-red flame with yellow core.
2. Poison: green toxic droplet with three bubbles.
3. Bleed: three bold red blood drops.
4. Stun: three yellow stars in a ring.

Row 2:
5. Smoke: gray cloud of three puffs.
6. Flash: bright yellow-white star burst.
7. Buff: golden upward arrow on a round shield.
8. Stealth: dark eye silhouette with a bold slash.

Row 3:
9. Arm broken: chunky bone with a bold red crack.
10. Leg broken: chunky leg/bone with a bold red crack.
11. Concussion: bold spiral swirl, yellow-gray.
12. Overheat: red thermometer with heat waves.

Row 4: pure flat magenta #FF00FF, empty.
```

### Лист 2 — анимированные оверлеи статусов

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. All 16 cells are used. Panels 1-12: 4 rows x 4 columns of looping token status overlay frames for a hex battlefield; each frame is one lightweight effect centered in its cell, about 75% of the cell, no round backdrop, no text, no frames, no grid lines, no arrows. Chunky readable shapes with thick dark outline, readable at 64x64. Within each row keep the effect consistent and make a seamless 4-frame loop by changing only animation phase.

Row 1 (frames 1-4): BURN overlay: bright orange-red flame tongues and small embers rising, swaying left-right across 4 frames.
Row 2 (frames 5-8): POISON overlay: bright green bubbles rising and popping, 4 frames.
Row 3 (frames 9-12): STUN overlay: three yellow stars orbiting in a circle, 4 frames rotating a quarter turn each.
Row 4 (frames 13-16): BUFF/HEAL overlay: golden-white sparkles and a soft pulsing ring, 4 frames.

No text, no letters, no numbers, no grid lines, no watermarks.
```

## 4. Нарезка после получения

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/status_effect_icons_atlas.png --out client/assets/icons/status \
  --cols 4 --rows 4 \
  --names burn,poison,bleed,stun,smoke,flash,buff,stealth,arm_broken,leg_broken,concussion,overheat \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/token_status_fx_atlas.png --out client/assets/fx/status \
  --cols 4 --rows 4 \
  --names burn_0,burn_1,burn_2,burn_3,poison_0,poison_1,poison_2,poison_3,stun_0,stun_1,stun_2,stun_3,buff_0,buff_1,buff_2,buff_3 \
  --canvas-w 64 --canvas-h 64 --figure-h 56 --align center --despill-fringe
```

Использование: иконки — в `.battle-effect-badge` (перед текстом) и в
подсказках способностей; оверлеи — в `hex-render.js` поверх токена
(`<image>` с 4-кадровым циклом), подключать после появления файлов.
