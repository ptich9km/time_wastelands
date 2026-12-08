# 32 — Высокоуровневое оружие: Гаусс, РПГ и тяжёлое, энергетика и плазма

## Зачем

После растяжки оборудования на 8 тиров и 22 уровня персонажа у оружия
появились дырки в высоких тирах: гаусс-снайперок нет вообще, РПГ и тяжёлого
 оружия нет, а энергетическая ветка начинается с `plasma_pistol` на 7 тире
(20 уровень персонажа), хотя по задумке энергетика должна открываться на 6
уровне персонажа. Этот заказ закрывает три семейства: **Гаусс**, **РПГ и
тяжёлое**, **энергетика и плазма**.

Требования к арту те же, что у остальных листов (`23-ui-icon-atlas.md`,
`24-mob-animation-atlases.md`): игровой спрайт-лист, не иллюстрация; толстые
силуэты, читаемые на 32×32; плоская маджента; без текста и подписей.

## Контракт

| Параметр | Значение |
|---|---|
| Листы | `import/atlas_energy_plasma.png`, `import/atlas_gauss_heavy.png` |
| Сетка | 4×4 каждая, ячейка 512×512, лист 2048×2048 |
| Занято | 8 панелей на энергетике, 10 на Гауссе/тяжёлом, остальное — резерв |
| Фон | плоская маджента `#FF00FF` |
| Рантайм | `client/assets/icons/equipment/<id>.png`, 32×32 RGBA |
| Нарезка | `sprite_tools.py cut-grid --align center --canvas-w 32 --canvas-h 32 --figure-h 28` |
| Проверка | `sprite_tools.py check <dir> --expect <n>` |

Горизонтальные стволы (`--align center`) нарезаются так же, как 36
существующих иконок оружия: ширина ограничивает кадр, поэтому нижняя
базовая линия оставила бы пустую полосу сверху.

## Таблица предметов

Характеристики (урон, цена, патроны) задаются отдельно в `data/items.json`;
здесь фиксируются id, тир, уровень персонажа и роль, чтобы нарезка и
подключение были механическими.

### Энергетика и плазма — `atlas_energy_plasma.png`

`weaponCategory: energy`, `ammoType: ammo_energy`.

| Панель | id | Тир | Уровень персонажа | Роль |
|---|---|---|---|---|
| 1 | `energy_pistol` | 2 | 6 | вход в ветку, дешёвый энергопистолет |
| 2 | `plasma_carbine` | 3 | 8 | средняя дистанция |
| 3 | `energy_rifle` | 4 | 11 | универсал |
| 4 | `plasma_repeater` | 5 | 13 | скорострельный |
| 5 | `energy_marksman` | 6 | 15 | точный |
| 6 | `plasma_cannon` | 7 | 17 | тяжёлый плазмер |
| 7 | `fusion_lance` | 8 | 20 | топ ветки |
| 8 | `plasma_pistol` (перерисовка) | 7 | 20 | текущая иконка заменяется на общий стиль |
| 9–16 | резерв | — | — | пустая маджента |

### Гаусс и тяжёлое — `atlas_gauss_heavy.png`

Гаусс: `weaponCategory: sniper`, `ammoType: ammo_heavy` (снайперский слаг).
РПГ/тяжёлое: `weaponCategory: heavy`, `ammoType: ammo_heavy`.

| Панель | id | Тир | Уровень персонажа | Роль |
|---|---|---|---|---|
| 1 | `gauss_scout` | 3 | 9 | лёгкая гаусс-винтовка |
| 2 | `gauss_rifle` | 4 | 11 | базовая |
| 3 | `gauss_marksman` | 5 | 14 | точная |
| 4 | `gauss_magnum` | 6 | 16 | тяжёлая |
| 5 | `gauss_annihilator` | 8 | 22 | топ-снайперка |
| 6 | `rpg_light` | 4 | 12 | одноразовая труба |
| 7 | `rpg_standard` | 5 | 14 | перезаряжаемая |
| 8 | `rpg_heavy` | 6 | 16 | большой боезапас |
| 9 | `rocket_lance` | 7 | 19 | пробивная |
| 10 | `siege_launcher` | 8 | 22 | осадная |
| 11–16 | резерв | — | — | пустая маджента |

`gauss_*` должны читаться как рельсовые: длинный ствол, катушки/рельсы,
холодный сине-белый акцент. `rpg_*` — толстая труба, раструб, предупредительный
оранжевый, никаких тонких проводов и мелких болтов.

## Промт: энергетика и плазма

```text
ONE 2048x2048 PNG, strict 4x4 UI icon sheet, 512px square cells. Flat magenta #FF00FF background. Eight chunky weapon icons, one per panel, centered with equal margins, readable at 32x32, thick dark contour, cel shading, side view, muzzle pointing right. No text, no numbers, no shadows, no grid lines, no hands.

Panels 1-8: (1) compact energy pistol with a glowing cyan cell in the grip and a short emitter barrel; (2) plasma carbine, longer barrel with a visible violet plasma chamber mid-body; (3) energy rifle, full stock and a cyan coil along the top; (4) plasma repeater, bulky double-cell body and a vented shroud; (5) energy marksman rifle, long slim barrel and a scope block; (6) plasma cannon, wide muzzle and two stacked violet cells; (7) fusion lance, long lance-like barrel with three cyan rings; (8) alternate plasma pistol with a round emitter dish.

Palette: soot #1a1614, contour #0f0c0a, steel #8a96a3, cyan glow #37d7e0, violet plasma #b45cff, warning orange #e08a2e, bone #e2d2b0. Each weapon needs one saturated glowing core; no washed grey.
```

## Промт: Гаусс и тяжёлое

```text
ONE 2048x2048 PNG, strict 4x4 UI icon sheet, 512px square cells. Flat magenta #FF00FF background. Ten chunky weapon icons, one per panel, centered, readable at 32x32, thick dark contour, cel shading, side view, muzzle pointing right. No text, no numbers, no shadows, no grid lines, no hands.

Panels 1-5 are Gauss rifles: (1) short scout railgun with two coil rings; (2) standard gauss rifle with a straight rail and a blocky receiver; (3) marksman gauss with a long rail and a scope; (4) heavy gauss with a thick triple-coil shroud; (5) top-tier annihilator with four coils and a reinforced muzzle brake.
Panels 6-10 are rocket launchers: (6) light single-use tube with a simple grip; (7) standard reloadable launcher with a box magazine; (8) heavy launcher with a wide tube and a side rocket; (9) rocket lance with a pointed armor-piercing head; (10) siege launcher with a massive square muzzle and a bipod stub.
Panels 11-16: pure flat magenta #FF00FF, empty.

Palette: soot #1a1614, contour #0f0c0a, steel #8a96a3, cold blue-white rail #bcd9ff, warning orange #e08a2e, faded olive #4f7a3f, rust #a4472f, muted gold #d4a62a. Keep silhouettes chunkier than the ballistic guns; the two families must not be confused at 32x32.
```

## Нарезка и раскладка

```bash
mkdir -p import/energy_plasma import/gauss_heavy

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_energy_plasma.png \
  --out import/energy_plasma \
  --cols 4 --rows 4 \
  --names energy_pistol,plasma_carbine,energy_rifle,plasma_repeater,energy_marksman,plasma_cannon,fusion_lance,plasma_pistol \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_gauss_heavy.png \
  --out import/gauss_heavy \
  --cols 4 --rows 4 \
  --names gauss_scout,gauss_rifle,gauss_marksman,gauss_magnum,gauss_annihilator,rpg_light,rpg_standard,rpg_heavy,rocket_lance,siege_launcher \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center

python3 art_extraction/tools/sprite_tools.py check import/energy_plasma --expect 8
python3 art_extraction/tools/sprite_tools.py check import/gauss_heavy --expect 10
```

Раскладка в рантайм:

```bash
cd import/energy_plasma && cp *.png ../../client/assets/icons/equipment/ && cd ../..
cd import/gauss_heavy && cp *.png ../../client/assets/icons/equipment/ && cd ../..
```

`plasma_pistol` намеренно перерисовывается: текущая иконка выбивается из
общего стиля, а после подключения ветки она станет входной в энергетику.
Старый файл перезаписывается.

## Подключение

1. `data/items.json`: по записи на каждый id (`type: "weapon"`, `level` = тир,
   `requirements.level` по таблице, `weaponCategory`, `ammoType`, `damage`,
   `price`, `iconImage: "/assets/icons/equipment/<id>.png"`).
2. i18n: `item.<id>.name` и `item.<id>.desc` в RU и EN.
3. Рецепты: оружие тира 7–8 не продаётся в базовой витрине
   (`isEventOnlyItem`), поэтому либо одноразовый свиток-рецепт в пул
   `rollRecipeDrops`, либо оффер/караван. Гаусс и РПГ тира 4–6 — за
   репутацию фракции (см. план экономики).
4. Проверка: `npm run validate-data`, `npx vitest run tests/v027-content-sources.test.ts`
   (новые предметы обязаны иметь источник) и `tests/v028-level-stretch.test.ts`
   (тир/уровень персонажа).

## Проверка листов

1. `check --expect 8` и `check --expect 10` возвращают 0.
2. На 32×32 гаусс и РПГ различимы по силуэту, энергетика — по свечению.
3. Ни одного тонкого элемента: катушки, раструбы и корпуса должны оставаться
   читаемыми после уменьшения.
4. Никакого текста, цифр и подписей на панелях.
