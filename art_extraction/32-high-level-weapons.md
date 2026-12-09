# 32 — Гаусс и энергетика (v0.36)

## Что изменилось

Раньше этот заказ включал ещё пять вымышленных гранатомётов
(`rpg_light`, `rpg_standard`, `rpg_heavy`, `rocket_lance`, `siege_launcher`).
В v0.36 они удалены из игры: реальные образцы 1944–2021 живут в
`33-real-launchers.md`. Здесь остались только две ветки:

- **Гаусс** — 5 моделей, включая ранее пропущенный `gauss_magnum`;
- **энергетика/плазма** — 8 моделей.

Лист `atlas_gauss_heavy.png` больше не используется. Гаусс и энергетика
перегенерированы отдельными листами 2048×2048.

## Контракт

| Параметр | Гаусс | Энергетика |
|---|---|---|
| Источник | `import/atlas_gauss.png` | `import/atlas_energy_plasma.png` |
| Сетка | 4×4, 512×512 | 4×4, 512×512 |
| Занято | первые 5 панелей | первые 8 панелей |
| Фон | плоская маджента | плоская маджента |
| Рантайм | `client/assets/icons/equipment/<id>.png`, 32×32 RGBA | то же |
| Нарезка | `cut-grid --cols 4 --rows 4 --align center --figure-h 28` | то же |
| Постобработка | `thicken_icons.py --max-aspect 1.6` | то же |

Модель снова нарисовала оружие вытянутым (2.2–2.8:1), поэтому
`thicken_icons.py` остаётся обязательным шагом: без него фигуры выходят
26×9…26×13, после него — 26×16, как у остальных стволов. Это искажение
исходника; правильнее просить композицию 1.6:1, а не 2:1.

## Таблица: энергетика и плазма

`weaponCategory: energy`, `ammoType: ammo_energy`.

| Панель | id | Тир | Уровень персонажа | Роль |
|---:|---|---:|---:|---|
| 1 | `energy_pistol` | 2 | 8 | вход в ветку |
| 2 | `plasma_carbine` | 3 | 11 | средняя дистанция |
| 3 | `energy_rifle` | 4 | 13 | универсал |
| 4 | `plasma_repeater` | 5 | 15 | скорострельный |
| 5 | `energy_marksman` | 6 | 17 | точный |
| 6 | `plasma_cannon` | 8 | 22 | тяжёлый плазмер |
| 7 | `fusion_lance` | 8 | 22 | топ ветки |
| 8 | `plasma_pistol` | 7 | 20 | перерисовка под общий стиль |

## Таблица: Гаусс

`weaponCategory: sniper`, `ammoType: ammo_heavy`.

| Панель | id | Тир | Уровень персонажа | Роль |
|---:|---|---:|---:|---|
| 1 | `gauss_scout` | 3 | 9 | лёгкая рельсовая винтовка |
| 2 | `gauss_rifle` | 4 | 11 | базовая |
| 3 | `gauss_marksman` | 5 | 14 | точная |
| 4 | `gauss_magnum` | 6 | 16 | усиленный рельс, промежуточная |
| 5 | `gauss_annihilator` | 8 | 22 | топ-снайперка |

## Промт: Гаусс

```text
ONE 2048x2048 PNG, strict 4x4 icon sheet, 512x512 cells. Use only the first five panels (row 1 plus the first cell of row 2); every other panel MUST be pure flat magenta #FF00FF and empty. Flat solid magenta #FF00FF background. Five separate Gauss rifles, one per panel, side view, horizontal, muzzle pointing right, centered. Each rifle must be 360-430 px wide and 170-220 px tall inside its 512 px cell (about 2:1), at least 55 px clean margin. Chunky readable silhouettes at 32x32, thick dark contour, clean cel shading, light from the upper-left. No text, no numbers, no markings, no labels, no hands, no cast shadows, no grid lines, no scenery, no watermark.

Panel order:
1. gauss_scout: short rail, two coil rings, compact stock, simple muzzle.
2. gauss_rifle: straight rail, blocky receiver, three coils, standard stock.
3. gauss_marksman: long rail, scope block, four coils, adjustable stock.
4. gauss_magnum: thick triple-coil shroud, reinforced muzzle brake, heavy stock.
5. gauss_annihilator: four coils, long rail, massive muzzle brake, top-tier reinforced frame.

Palette: soot #1a1614, contour #0f0c0a, steel #8a96a3, cold blue-white rail #bcd9ff, warning orange #e08a2e, faded olive #4f7a3f. Keep the rail cool and the stock warm; every rifle must read as one heavy mass, no thin wires or micro bolts.
```

## Промт: энергетика и плазма

```text
ONE 2048x2048 PNG, strict 4x4 icon sheet, 512x512 cells. Use only the first eight panels (first two rows); every other panel MUST be pure flat magenta #FF00FF and empty. Flat solid magenta #FF00FF background. Eight separate energy and plasma weapons, one per panel, side view, horizontal, muzzle pointing right, centered. Each weapon must be 360-430 px wide and 170-220 px tall inside its 512 px cell (about 2:1), at least 55 px clean margin. Chunky readable silhouettes at 32x32, thick dark contour, clean cel shading, light from the upper-left. No text, no numbers, no markings, no labels, no hands, no cast shadows, no grid lines, no scenery, no watermark.

Panel order:
1. energy_pistol: compact pistol with a glowing cyan cell in the grip and a short emitter barrel.
2. plasma_carbine: longer barrel with a visible violet plasma chamber mid-body.
3. energy_rifle: full stock and a cyan coil along the top.
4. plasma_repeater: bulky double-cell body and a vented shroud.
5. energy_marksman: long slim barrel and a scope block.
6. plasma_cannon: wide muzzle and two stacked violet cells.
7. fusion_lance: long lance-like barrel with three cyan rings.
8. plasma_pistol: alternate pistol with a round emitter dish.

Palette: soot #1a1614, contour #0f0c0a, steel #8a96a3, cyan glow #37d7e0, violet plasma #b45cff, warning orange #e08a2e, bone #e2d2b0. Each weapon needs one saturated glowing core; no washed grey.
```

## Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_gauss.png \
  --out client/assets/icons/equipment \
  --cols 4 --rows 4 \
  --names gauss_scout,gauss_rifle,gauss_marksman,gauss_magnum,gauss_annihilator \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_energy_plasma.png \
  --out client/assets/icons/equipment \
  --cols 4 --rows 4 \
  --names energy_pistol,plasma_carbine,energy_rifle,plasma_repeater,energy_marksman,plasma_cannon,fusion_lance,plasma_pistol \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center

python3 art_extraction/tools/thicken_icons.py \
  --dir client/assets/icons/equipment \
  --max-aspect 1.6 \
  --only gauss_scout,gauss_rifle,gauss_marksman,gauss_magnum,gauss_annihilator,energy_pistol,plasma_carbine,energy_rifle,plasma_repeater,energy_marksman,plasma_cannon,fusion_lance,plasma_pistol
```

Проверка идёт по конкретным файлам, а не по всей папке `equipment` (в ней
лежат сотни иконок): `tests/v029-gauss-energy.test.ts` проверяет 32×32 и
минимальную толщину фигуры для всех 13 предметов.

## Данные

- `scripts/add-gauss-energy-weapons.py` (идемпотентный) добавляет 13 предметов,
  5 свитков/рецептов для тиров 7–8 и раскладку по магазинам. Гранатомёты он
  больше не трогает — они в `scripts/add-real-launchers.py`.
- `gauss_magnum` (тир 6, порог 16) добавлен отдельно в
  `scripts/add-real-launchers.py`: сток `rusty_key` плюс рецепт в мастерской
  (тир 6 обнуляется NPC-витриной v0.31).
- Тесты: `tests/v029-gauss-energy.test.ts` (тиры/пороги/иконки),
  `tests/v036-real-launchers.test.ts` (гранатомёты и `gauss_magnum`).

## История

- v0.29: два листа `atlas_energy_plasma.png` + `atlas_gauss_heavy.png`, 17
  иконок, включая 5 вымышленных гранатомётов. Гаусс пришёл раскладкой 4+2+4,
  панель 9 — голая ракета.
- v0.36: гранатомёты заменены реальными (`33-real-launchers.md`), Гаусс
  перегенерирован на 5 панелей, `gauss_magnum` добавлен, `atlas_gauss_heavy.png`
  выведен из обращения.
