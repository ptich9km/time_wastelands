# 50 — Иконки активных способностей и анимация применения

## Зачем

В `data/abilities.json` у 17 способностей вместо арта стоят emoji
(🔥, ✚, 🧪 и т.д.). Нужен единый статичный атлас иконок для панели
способностей и быстрой панели, плюс 4-кадровая анимация вспышки применения
для основных школ (огонь, лечение, пси-щит, сверхновая).

## Контракт

| Параметр | Статичные иконки способностей | Анимированные вспышки применения |
|---|---|---|
| Файл-исходник | `import/ability_icons_atlas.png` | `import/ability_cast_fx_atlas.png` |
| Формат | **1:1, 2048×2048 PNG** | **1:1, 2048×2048 PNG** |
| Сетка | 5×4, ячейка 410×512 | 4×4, ячейка 512×512 |
| Занятые панели | 1–17, 18–20 запас | 1–16 (4 цикла × 4 кадра) |
| Рантайм | 32×32 RGBA в `client/assets/icons/abilities/` | 64×64 RGBA в `client/assets/fx/abilities/` |
| Фон | плоская маджента `#FF00FF` | плоская маджента `#FF00FF` |
| Нарезка | `cut-grid --cols 5 --rows 4 --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe` | `cut-grid --cols 4 --rows 4 --canvas-w 64 --canvas-h 64 --figure-h 56 --align center --despill-fringe` |

## 1. Статичные иконки способностей — `import/ability_icons_atlas.png`

5 колонок × 4 ряда, 17 иконок + 3 пустых панели в конце последнего ряда.
Толстый тёмный контур, чанки-силуэт, читаемо на 24–32 px; пси-способности
фиолетово-голубые с янтарными акцентами, профессии — янтарно-стальные.

| # | Имя | Что на иконке |
|---:|---|---|
| 1 | `pyrokinesis` | раскрытая ладонь/сгусток пламени, оранжево-жёлтый |
| 2 | `cure` | зелёно-золотой крест с мягким ореолом |
| 3 | `antidote` | склянка с зелёной жидкостью и каплей |
| 4 | `blinding_ray` | яркая звезда-вспышка с лучом |
| 5 | `psi_shield` | светящийся сине-фиолетовый щит с символом psi |
| 6 | `psi_stun` | три жёлтые звезды по кругу |
| 7 | `supernova` | взрывающаяся звезда с расходящимся кольцом |
| 8 | `viper_bite` | голова змеи с раскрытой пастью/клыками, зелёная |
| 9 | `inferno` | кольцо огня/пламенный вихрь |
| 10 | `distant_cure` | крест в прицельном кольце/с дугами на расстоянии |
| 11 | `barricade` | мешки с песком и стальной лист-баррикада |
| 12 | `one_shot_one_death` | прицел с одной пулей и маленьким черепом |
| 13 | `sneak` | тёмный капюшон/силуэт и отпечаток шага |
| 14 | `trench` | лопата и окоп/мешки с песком |
| 15 | `restore` | зелёное сердце с плюсом |
| 16 | `double_medkit` | две скрещённые аптечки с крестами |
| 17 | `run` | тяжёлый ботинок с крыльями/стрелками скорости |
| 18–20 | — | пустая маджента (запас; последняя панель под водяной знак) |

## 2. Анимированные вспышки применения — `import/ability_cast_fx_atlas.png`

4 колонки — 4 кадра цикла; ряды — школы. Эффект по центру ячейки, без
подложки, поверх гекса/токена; толстые формы, без текста.

| Ряд | Панели | Анимация |
|---|---|---|
| 1 | 1–4 | `pyro_0..3` — огненный вихрь раскручивается и затухает |
| 2 | 5–8 | `heal_0..3` — зелёно-золотое кольцо и искры поднимаются |
| 3 | 9–12 | `shield_0..3` — фиолетовый щит мерцает, пробегает блик |
| 4 | 13–16 | `nova_0..3` — звезда расширяется в кольцо и распадается на искры |

## 3. Компактные промты для Qwen/Kimi (по одному листу)

### Лист 1 — статичные иконки способностей

```text
ONE 2048x2048 PNG, exact 5 columns x 4 rows grid, cells 410x512. Flat solid magenta #FF00FF background everywhere. Panels 1-17 contain chunky wasteland game ability icons, one centered per cell, about 72% of the cell; panels 18-20 MUST be pure flat magenta #FF00FF and empty. Thick dark outline, clean bold shapes readable at 24x24 and 32x32, dark post-apocalyptic UI palette with amber, rusty steel, psi violet-blue, toxic green and ember red accents. No text, letters, numbers, frames, grid lines, shadows or thin details.

Row 1:
1. Pyrokinesis: orange-yellow swirling flame from a chunky open palm.
2. Cure: green-gold medical cross with soft glow.
3. Antidote: glass vial with bright green liquid and one drop.
4. Blinding ray: bright yellow-white star flash with a short ray.
5. Psi shield: glowing blue-violet shield with a psi symbol.

Row 2:
6. Psi stun: three yellow stars orbiting in a circle.
7. Supernova: exploding bright star with a ring.
8. Viper bite: green snake head with open fangs.
9. Inferno: ring of orange fire / flame whirl.
10. Distant cure: medical cross inside a target ring with echo arcs.

Row 3:
11. Barricade: chunky sandbags and steel plate barricade.
12. One shot one death: crosshair with one bullet and a small skull.
13. Sneak: dark hooded silhouette with a footprint.
14. Trench: shovel and trench sandbags.
15. Restore: green heart with a plus sign.

Row 4:
16. Double medkit: two crossed medkits with crosses.
17. Run: heavy boot with speed wings/arrows.
18-20: pure flat magenta #FF00FF, empty.
```

### Лист 2 — анимированные вспышки способностей

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. All 16 cells are used. 4 rows x 4 columns of looping ability cast effect frames for a hex battlefield, each effect centered in its cell about 75% of the cell, chunky readable shapes with thick dark outline, readable at 64x64. No round backdrop, no text, no frames, no grid lines, no arrows. Within each row change only animation phase for a seamless 4-frame loop.

Row 1 (frames 1-4): PYROKINESIS burst: orange-yellow flame vortex spiraling outward and fading.
Row 2 (frames 5-8): HEAL pulse: green-gold ring and sparkles rising.
Row 3 (frames 9-12): PSI SHIELD shimmer: violet-blue shield glowing and a highlight sweeping across.
Row 4 (frames 13-16): SUPERNOVA burst: white-gold star expanding into a ring and breaking into sparks.

No text, no letters, no numbers, no grid lines, no watermarks.
```

## 4. Нарезка после получения

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/ability_icons_atlas.png --out client/assets/icons/abilities \
  --cols 5 --rows 4 \
  --names pyrokinesis,cure,antidote,blinding_ray,psi_shield,psi_stun,supernova,viper_bite,inferno,distant_cure,barricade,one_shot_one_death,sneak,trench,restore,double_medkit,run \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/ability_cast_fx_atlas.png --out client/assets/fx/abilities \
  --cols 4 --rows 4 \
  --names pyro_0,pyro_1,pyro_2,pyro_3,heal_0,heal_1,heal_2,heal_3,shield_0,shield_1,shield_2,shield_3,nova_0,nova_1,nova_2,nova_3 \
  --canvas-w 64 --canvas-h 64 --figure-h 56 --align center --despill-fringe
```

Подключение: в `data/abilities.json` заменить `icon` emoji на
`iconImage: "/assets/icons/abilities/<id>.png"` и использовать в панели
способностей/быстрой панели; вспышки — как разовые эффекты поверх гекса
цели по `meta.abilityId`.
