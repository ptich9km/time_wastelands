# 51 — Иконки навыков и веток крафта + анимация иконок разделов

## Зачем

У веток крафта сейчас временные иконки-копии предметов
(`client/assets/craft/branch_*.png`), а у 8 навыков персонажа иконок нет
вовсе (только текст и полосы). Нужен единый статичный набор иконок
навыков/веток и 4-кадровая анимация иконок разделов (кулинария, медицина,
ремесло, пси) для вкладок/заголовков.

## Контракт

| Параметр | Статичные иконки навыков и веток | Анимированные иконки разделов |
|---|---|---|
| Файл-исходник | `import/skill_branch_icons_atlas.png` | `import/skill_tab_anim_atlas.png` |
| Формат | **1:1, 2048×2048 PNG** | **1:1, 2048×2048 PNG** |
| Сетка | 4×4, ячейка 512×512 | 4×4, ячейка 512×512 |
| Занятые панели | 1–15, 16-я пустая (водяной знак) | 1–16 (4 цикла × 4 кадра) |
| Рантайм | 32×32 RGBA | 32×32 RGBA |
| Фон | плоская маджента `#FF00FF` | плоская маджента `#FF00FF` |
| Нарезка | `cut-grid --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe` | так же |

## 1. Статичные иконки — `import/skill_branch_icons_atlas.png`

4×4, 15 занятых панелей (8 навыков + 7 веток крафта), 16-я пустая.
Толстый тёмный контур, чанки-силуэт, единая палитра: янтарь `#FFCF4A`,
сталь `#8A8A7A`, ржавчина `#7A3B2A`, зелёный `#97D174`, пси-фиолетовый
`#8A6BFF`, красный `#E04A3A`; читаемо на 24–32 px.

| # | Имя | Что на иконке |
|---:|---|---|
| 1 | `skill_weapon_light` | лёгкий пистолет/пистолет-пулемёт, компактный силуэт |
| 2 | `skill_weapon_medium` | штурмовая винтовка, силуэт вправо |
| 3 | `skill_weapon_heavy` | тяжёлый пулемёт/гранатомёт, массивный силуэт |
| 4 | `skill_weapon_sniper` | снайперская винтовка с прицелом |
| 5 | `skill_weapon_melee` | скрещённые труба/топор и клинок |
| 6 | `skill_armor` | стальная кираса/нагрудник с заклёпками |
| 7 | `skill_medicine` | аптечка/зелёный крест с бинтом |
| 8 | `skill_cooking` | котелок с паром и половником |
| 9 | `branch_weapon` | оружейная стойка/винтовка + патрон, янтарный акцент |
| 10 | `branch_launcher` | ручной гранатомёт с крупной ракетой |
| 11 | `branch_armor` | тяжёлый шлем и нагрудник/наплечник |
| 12 | `branch_ammo` | ящик патронов и три крупных патрона |
| 13 | `branch_backpack` | брезентовый рюкзак с ремнями и клапаном |
| 14 | `branch_food` | миска с похлёбкой, гриб и пар |
| 15 | `branch_items` | склянка/аптечка и гаечный ключ/шестерня |
| 16 | — | пустая маджента (под водяной знак) |

## 2. Анимированные иконки разделов — `import/skill_tab_anim_atlas.png`

4 колонки — 4 кадра бесшовного цикла; ряды — раздел. Тот же стиль,
объект по центру, ~75% ячейки, без текста.

| Ряд | Панели | Анимация |
|---|---|---|
| 1 | 1–4 | `cooking_0..3` — котелок с паром, пар/блик меняют фазу |
| 2 | 5–8 | `medicine_0..3` — аптечка с пульсирующим зелёным крестом |
| 3 | 9–12 | `craft_0..3` — молот бьёт по наковальне, вспыхивают искры |
| 4 | 13–16 | `psi_0..3` — фиолетовый глаз/спираль psi вращается |

## 3. Компактные промты для Qwen/Kimi (по одному листу)

### Лист 1 — статичные иконки навыков и веток

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. Panels 1-15 contain chunky wasteland game UI icons, one centered per cell, about 72% of the cell; panel 16 MUST be pure flat magenta #FF00FF and empty. Thick dark outline, clean bold shapes readable at 24x24 and 32x32, dark post-apocalyptic palette: amber #FFCF4A, steel #8A8A7A, rust #7A3B2A, green #97D174, psi violet #8A6BFF, red #E04A3A. No text, letters, numbers, frames, grid lines, shadows or thin details.

Row 1:
1. Light weapon skill: compact pistol/SMG silhouette.
2. Medium weapon skill: assault rifle silhouette facing right.
3. Heavy weapon skill: bulky machine gun/launcher silhouette.
4. Sniper weapon skill: bolt-action sniper rifle with scope.

Row 2:
5. Melee weapon skill: crossed pipe/axe and blade.
6. Armor skill: riveted steel cuirass/chest plate.
7. Medicine skill: medkit with green cross and bandage roll.
8. Cooking skill: cast-iron pot with steam and a ladle.

Row 3:
9. Weapon branch: weapon rack or rifle with cartridge, amber accent.
10. Launcher branch: shoulder rocket launcher with one chunky rocket.
11. Armor branch: heavy helmet and shoulder/chest armor.
12. Ammo branch: ammo box with three big cartridges.

Row 4:
13. Backpack branch: canvas backpack with straps and flap.
14. Food branch: bowl of stew, mushroom and steam.
15. Items branch: vial/medkit and wrench/gear.
16. Pure flat magenta #FF00FF, empty.
```

### Лист 2 — анимированные иконки разделов

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. All 16 cells are used. 4 rows x 4 columns of looping game UI icon frames, each icon centered in its cell about 75% of the cell, chunky readable shapes with thick dark outline, readable at 32x32. Dark post-apocalyptic palette: amber #FFCF4A, rust #7A3B2A, green #97D174, psi violet #8A6BFF, steel #8A8A7A. No text, letters, numbers, frames, grid lines, shadows or thin details. Within each row keep the icon shape identical across the 4 frames; animate only steam/sparkle/glow rotation for a seamless loop.

Row 1 (frames 1-4): COOKING icon: cast-iron pot with thick curls of steam rising and shifting.
Row 2 (frames 5-8): MEDICINE icon: medkit with a green cross pulsing brighter and dimmer.
Row 3 (frames 9-12): CRAFT icon: hammer striking an anvil with orange sparks flashing.
Row 4 (frames 13-16): PSI icon: glowing violet eye/spiral rotating a quarter turn per frame.

No watermark.
```

## 4. Нарезка после получения

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/skill_branch_icons_atlas.png --out /tmp/skill_branch_icons \
  --cols 4 --rows 4 \
  --names skill_weapon_light,skill_weapon_medium,skill_weapon_heavy,skill_weapon_sniper,skill_weapon_melee,skill_armor,skill_medicine,skill_cooking,branch_weapon,branch_launcher,branch_armor,branch_ammo,branch_backpack,branch_food,branch_items \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe

mkdir -p client/assets/icons/skills
cp /tmp/skill_branch_icons/skill_*.png client/assets/icons/skills/
cp /tmp/skill_branch_icons/branch_*.png client/assets/craft/

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/skill_tab_anim_atlas.png --out client/assets/icons/ui/anim \
  --cols 4 --rows 4 \
  --names cooking_0,cooking_1,cooking_2,cooking_3,medicine_0,medicine_1,medicine_2,medicine_3,craft_0,craft_1,craft_2,craft_3,psi_0,psi_1,psi_2,psi_3 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe
```

Подключение: иконки навыков — в строки `.skill-row` на листе персонажа;
`branch_*.png` уже читаются из `client/assets/craft/`; анимация разделов —
для активной вкладки/заголовка выбранной ветки.
