# 39. Иконки экипировки и лута 96×96

Статус: **сделано 09–10.12.2026**, 596 иконок в `client/assets/icons/equipment/`
перерезаны/масштабированы под увеличенную куклу и сетку инвентаря, плюс 17
иконок лута перерезаны из живых листов `import/`.

## Зачем

Экран снаряжения (v0.37) рисует арт крупно: слот куклы 104 px по внешнему
габариту (88 px арта внутри 8 px текстурной рамки), ячейка инвентаря 92 px
(иконка 68 px). Все иконки были 32×32, то есть браузер растягивал их в 2.4–3
раза — на крупных слотах это видно как мыло.

## Контракт

| Параметр | Значение |
|---|---|
| Канвас | 96×96 RGBA, прозрачный фон |
| Фигура | ≤ 90 по ширине, ≤ 88 по высоте |
| Нарезка | `cut-grid --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill` |
| Пропорции | `art_extraction/tools/thicken_icons.py --max-aspect 1.6` (канвас = размер файла) |
| CSS | `image-rendering: auto` — это живопись, не пиксель-арт |

`cut-grid` сам ограничивает фигуру `canvas - 2 × EDGE_MIN`, поэтому 96 px
канвас даёт 90 px максимальной ширины.

## Что перерезано по-настоящему — 162 иконки

Исходники 2048×2048, ячейка ~341 px, так что 96 px — это **даунскейл**, а не
интерполяция.

| Лист в `import/` | Иконок | id |
|---|---:|---|
| `firearms_icons_v0.3.0.png` | 36 | советская линейка |
| `firearms_icons_us_v0.3.0.png` | 36 | США |
| `firearms_icons_eu_v0.3.0.png` | 36 | Европа |
| `firearms_icons_cn_v0.3.0.png` | 36 | Китай |
| `atlas_energy_plasma.png` | 8 | `energy_pistol` … `plasma_pistol` |
| `atlas_gauss_heavy.png` (ряд 1) | 4 | `gauss_scout/rifle/marksman/annihilator` |
| `atlas_flare_guns.png` | 1 | `flare_pistol` |
| `atlas_throwing_weapons.png` | 5 | гранаты, молотов, дым, флешка, нож |

Гаусс и энергетика снова проходят `thicken_icons.py` (листы нарисованы
3.5–6:1); после нормализации фигура 90×56.

## Что перерезано на рабочем ПК (09–10.12.2026)

Домашний ПК удалил исходники брони и гранатомётов, но в `import/` рабочего ПК
они остались. Повторный прогон `scripts/recut-item-icons.py --only recut`
(через локальный venv с Pillow) дал настоящие 96 px:

- броня — 120 иконок из `armor_l1..l8_v0.3.0.png`;
- гранатомёты — 32 из `atlas_launchers_{ussr,usa,europe,china}.png`;
- `gauss_magnum` и остальные Гауссы — 5 из `atlas_gauss.png`;
- рюкзаки — 9 из `atlas_backpacks.png`;
- доисторическое оружие — 4 из `prehistoric_weapons_icons_v0.3.0.png`;
- ресурсы — 4 из `resource_icons_v0.3.0.png` (в `icons/loot/`);
- свитки рецептов — 4 из `atlas_recipe_scrolls.png` (через `cut --panels 4`, в `icons/loot/`).

Итог: все 596 иконок экипировки 96×96, 25 иконок лута 96×96, 24 лута
остаются 32×32 без исходника (medkit, bandage, stims, army tags, pelts,
psi kits и т.п.).

## Что только апскейлено — 434 иконки (историческая справка домашнего ПК)

32 → 96 LANCZOS + `UnsharpMask(1.2, 55, 0)`. Это **не** добавляет деталей: так
файл просто перестаёт быть 32 px, и слот масштабирует 96 → 88/68 сам, ровно
так же, как раньше масштабировал 32 → 76.

- броня: 326 иконок (120 сетов + 195 импортированных + 11 уникальных);
- гранатомёты: 32 (листы `atlas_launchers_*` удалены из `import/`);
- `gauss_magnum` (лист `atlas_gauss.png` удалён);
- остальные стволы без листа: доисторическое оружие, `sawnoff`,
  `bone_*`, рюкзаки и т.п.

## Расходники и лут: что удалось взять из `import/`

Тот же скрипт режет и `client/assets/icons/loot/`. Высокое разрешение (96×96)
получили 17 иконок; остальные 32 остались 32×32, потому что исходников в
`import/` больше нет.

| Лист | Иконки |
|---|---|
| `game_item_icons_2048x2560.png` (арт 05 §9) | `large_medkit`, `super_stimpack`, `universal_antidote`, `combat_stim`, `electronics`, `chemicals`, `rare_crystal`, `energy_cell`, `ammo_energy`, `ammo_ap` |
| `atlas_ammo_classes.png` (арт 16) | `ammo_light`, `ammo_medium`, `ammo_heavy` |
| `atlas_flare_guns.png` (арт 12) | `ammo_flare` |
| `atlas_throwing_weapons.png`, панель 5:2 | `ammo_rocket` — настоящая ракета вместо прежнего схематичного спрайта |
| `atlas_textile_professions.png` (арт 30) | `thread`, `rope` |

Тот же лист `game_item_icons` дал настоящие перерезки девяти единицам
экипировки, которые раньше были апскейлами: `combat_shotgun`, `assault_rifle`,
`hunting_rifle`, `minigun`, `katana`, `combat_helmet`, `reinforced_pants`,
`titan_armor`, `stalker_cloak` (панель 4, старый `plasma_pistol`, пропущена —
она перекрыта свежим артом из `atlas_energy_plasma`).

**TZ-контент удалён (10.12.2026):** все 234 `tz_*` предмета и их иконки
удалены; `tz_l9_sense`/`tz_l9_striker` тоже, исходники остались в `import/`.
Осталось 36 сетов (24 боевых + 12 профессионых) и 422 иконки экипировки.

**Четыре сета перерисованы (10.12.2026):** `import/SCRAPPER_set.png`,
`DRIFTER_set.png`, `SENSE_set.png`, `STRIKER_set.png` нарезаны 3×2 по 5
панелей в `client/assets/icons/equipment/`: `scrapper_*`, `drifter_*`,
`tz_l9_sense_*`, `tz_l9_striker_*`. Это уникальный арт, а не копии шаблонов;
остальные 35 вариантов `tz_*` всё ещё делят иконки трёх шаблонов.

**Лут готов (10.12.2026):** `import/atlas_loot_96.png` (4×4, 2048×2048)
нарезан в 14 иконок: `medkit`, `bandage`, `spore_antidote`, `stimpack`,
`big_medkit`, `stimulant`, `rat_pelt`, `spore_sample`, `old_coin`,
`military_flashlight`, `army_tag`, `psi_kit_crude/fine/perfect`. Теперь все
иконки предметов из `data/items.json` — 96×96. Десять неиспользуемых файлов
в `icons/loot/` остались 32×32.

**Ловушка `--despill`:** фиолетовая жидкость пси-наборов попадает под правило
«R и B выше G» и вырезается вместе с фоном — банки выглядят пустыми. Такие листы режутся с `--despill-fringe` (чистит только `alpha < 0.5`) или
вовсе без despill. Та же ловушка была у плазменных/энергетических стволов:
`plasma_carbine`, `plasma_cannon`, `plasma_repeater`, `energy_rifle`,
`energy_marksman`, `fusion_lance`, `plasma_pistol` перерезаны с
`--despill-fringe`, ядра видны. В `sheet_alpha` детектор `dark_magenta`
теперь требует `R` не сильно ниже `B`, иначе фиолетовое ядро соединяется с
фоном и вырезается.

**Чего нет (историческая справка, уже неактуально для лута):** `medkit`, `bandage`, `stimpack`, `stimulant`, `big_medkit`,
`spore_antidote`, `universal_antidote`-соседи, `water_flask`, `army_tag`,
`old_coin`, `bolt_pile`, `broken_gear`, `rat_skull`, `bone_fragment`,
`rag_bundle`, `spore_sac`, `filter_cartridge`, `military_flashlight`,
`rat_pelt`, `spore_sample`, `scrap_metal`, `polymer`, `wood`, `sulfur` — лист
арт 05 §2 (25 расходников) в `import/` отсутствует, как и
`resource_icons_v0.3.0.png`. Их можно пересобрать только новым заказом.


## Чего в `import/` больше нет (проверено 09.12.2026)

`armor_l1_v0.3.0.png` … `armor_l8_v0.3.0.png`, `atlas_launchers_ussr/usa/
europe/china.png`, `atlas_gauss.png`, `prehistoric_weapons_icons_v0.3.0.png`,
`resource_icons_v0.3.0.png`. Поэтому «перевырезать» броню и гранатомёты
физически нечем — только апскейл.

## Как вернуть настоящее качество

1. Положить листы обратно в `import/` (броня — по контракту
   `art_extraction/18-armor-level-atlas.md`, 5×3).
2. `python scripts/recut-item-icons.py --only recut` — листы брони уже описаны
   в `ARMOR_SETS`, имена совпадают с `data/items.json`.

Скрипт идемпотентный: он пропускает всё, что уже 96×96, и падает в апскейл
только там, где исходника нет.

## CSS

| Что | Значение |
|---|---|
| `.char-doll-slot` | 104 px (8 px рамка → 88 px арта) |
| `.inv-grid` | `repeat(auto-fill, 92px)` |
| `.inv-item .inv-item-icon` | 68 px |
| слот валюты | 64 px (это 32 px loot-иконка, не экипировка) |

Проверки: `tests/client-gear-icons.test.js` (канвас 96, размеры CSS не
превышают канвас, `image-rendering: auto`), `tests/v04-assets.test.ts`
(экипировка 96×96, лут/UI — 32×32), `tests/v029-gauss-energy.test.ts` и
`tests/v036-real-launchers.test.ts` (фигура не тоньше 48/36 px).
