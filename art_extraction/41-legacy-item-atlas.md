# 41. Стартовые вещи: атлас на перегенерацию

Статус: **лист получен и нарезан 10.12.2026; все 12 иконок 96×96 установлены.**
Причина: семь старых предметов брони и пять стволов были сгенерированы в
самом начале проекта и после растяжки до 96×96 читаются смазанно. Это не
сеты, а одиночные предметы.

## Контракт

| Параметр | Значение |
|---|---|
| Формат | один PNG, **1:1, 2048×2048** |
| Раскладка | 4 колонки × 3 ряда, 512×683 ячейки, все 12 панелей заняты |
| Рантайм | 96×96 RGBA в `client/assets/icons/equipment/` |
| Нарезка | `cut-grid --cols 4 --rows 3 --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill` |

## Промт

```text
ONE 2048x2048 PNG, strict 4 columns x 3 rows, 512x683 cells, exactly 12 used panels and no empty panel. Flat solid magenta #FF00FF background everywhere. Exactly ONE item per panel, hollow and empty as if laid flat or hovering: no person, no mannequin, no body, no hands, no hanger, no full outfit. A pair of boots counts as one item.

STYLE: gritty post-apocalyptic 2D game item icon, chunky readable silhouette, clean cel shading, three-quarter view, light from the upper-left, thick dark contour. Practical worn wasteland gear, not fantasy armor, not clean sci-fi. Icons are cut to 96x96: minimum detail width at 2048 is 28 px. No thin straps, strings, wires, laces, chains, spikes, narrow visors, hairline cracks or micro bolts. Every shape is one chunky mass with broad stitching, wide plates and thick edges. No text, letters, numbers, labels, watermarks, cast shadows, floor, gradient, grid lines or panel borders.

Row 1:
1. LEATHER JACKET: worn brown leather jacket, broad patched elbows, heavy front zipper, wide collar, scuffed seams.
2. WORN BOOTS: pair of scuffed brown leather boots, broad worn soles, thick laces, creased ankles.
3. WELDER MASK: heavy welding mask, dark rectangular visor, rusted steel shell, thick leather straps and ear guard.
4. ARMY VEST: olive ballistic vest, thick front and back plates, wide shoulder straps, two broad pouches, worn kevlar texture.

Row 2:
5. SPORE CLOAK: heavy grey-green cloak of resin-stiffened fabric, broad hood, thick hem, a few chunky fungal plates on the shoulders, no thin tendrils.
6. HITECH VEST: sleek composite chest armor, dark grey-blue plates, thick amber indicator lights, worn edges, no thin wiring.
7. CANVAS PANTS: sturdy tan canvas trousers, broad knee patches, wide belt loops, dirt stains, thick cuffs.
8. ASSAULT RIFLE: late-war stamped-receiver assault rifle, curved 30-round magazine, short barrel, worn gunmetal and scratched olive furniture, side view facing right.

Row 3:
9. MACHINE GUN: belt-fed light machine gun, thick barrel shroud, broad ammo box with a short chunky belt, thick bipod, worn steel and olive paint, side view facing right.
10. SNIPER RIFLE: bolt-action sniper rifle, long barrel, compact scope, worn olive wood stock, thick bolt handle, side view facing right.
11. RUSTY CARBINE: compact semi-auto carbine, heavy rust patches, worn wooden stock, working receiver, short magazine, side view facing right.
12. SAWN-OFF: double-barrel sawn-off shotgun, short thick barrels, worn wooden pistol grip, broad metal hinge, side view facing right.

Palette: soot #1a1614, dark contour #0f0c0a, rust #7a3b2a, olive #4a5038, dirty brass #b08a52, leather brown #6b4a2f, canvas #b9a47a, steel #6a6f72, amber #c27a33.
```

## Нарезка

```bash
.tools/art-venv/bin/python art_extraction/tools/sprite_tools.py cut-grid \
  import/legacy_starter_atlas.png --out /tmp/legacy \
  --cols 4 --rows 3 \
  --names leather_jacket,worn_boots,welder_mask,army_vest,spore_cloak,hitech_vest,canvas_pants,assault_rifle,machine_gun,sniper_rifle,rusty_carbine,sawnoff \
  --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill

cp /tmp/legacy/*.png client/assets/icons/equipment/
```

## Предметы

| Панель | id | RU |
|---:|---|---|
| 1 | `leather_jacket` | Кожаная куртка |
| 2 | `worn_boots` | Стоптанные ботинки |
| 3 | `welder_mask` | Сварочная маска |
| 4 | `army_vest` | Армейский бронежилет |
| 5 | `spore_cloak` | Споровый плащ |
| 6 | `hitech_vest` | Хай-тек жилет |
| 7 | `canvas_pants` | Брезентовые штаны |
| 8 | `assault_rifle` | Штурмовая винтовка |
| 9 | `machine_gun` | Ручной пулемёт |
| 10 | `sniper_rifle` | Снайперская винтовка |
| 11 | `rusty_carbine` | Ржавый карабин |
| 12 | `sawnoff` | Обрез |

## Дополнительный лист: 4 старых ствола

Первые 12 предметов уже перерезаны. Четыре ранних ствола в тот лист не
попали; для них отдельный лист **1:1, 2048×2048**, 2×2, все четыре панели
заняты. Готовый файл: `import/legacy-item-atlas_add.png`. Фон пришёл тёмно-
малиновым (`#AD3662`), а не `#FF00FF`, и с Qwen-водяным знаком в правом
нижнем углу — перед нарезкой удалить его маской по цвету, не задевая топор.

```text
ONE 2048x2048 PNG, strict 2x2 grid, 1024x1024 cells, all four panels used, no empty panel. Flat solid magenta #FF00FF background everywhere. Exactly ONE item per panel, hollow, as if laid flat: no hands, no person, no body, no hanger. Gritty post-apocalyptic 2D game item icon, chunky readable silhouette, clean cel shading, three-quarter view, light from the upper-left, thick dark contour. Cut to 96x96: minimum detail width at 2048 is 28 px; no thin straps, wires, laces, chains, hairline cracks or micro bolts. No text, letters, numbers, watermarks, cast shadows, floor, gradient, grid lines or panel borders.

1. ARMY PISTOL: worn military semi-automatic pistol, compact slide, exposed hammer, short barrel, scratched olive-grey steel and worn brown grip panels, side view facing right.
2. RUSTY PIPE: heavy steel pipe used as a club, chipped dark red-brown paint, thick rust patches, wrapped grip at one end, broad blunt head.
3. HUNTING KNIFE: broad hunting knife, dark stained blade, thick leather-wrapped handle, simple brass guard, no sheath.
4. FIRE AXE: heavy fire axe, worn red-painted handle, chipped steel head with a broad blade and a thick spike, leather grip wrap.

Palette: soot #1a1614, dark contour #0f0c0a, rust #7a3b2a, steel #6a6f72, olive #4a5038, leather brown #6b4a2f, warning red #a83a3a, dirty brass #b08a52.
```

Нарезка:

```bash
.tools/art-venv/bin/python art_extraction/tools/sprite_tools.py cut-grid \
  import/legacy-item-atlas_add.png --out /tmp/legacy_weapons \
  --cols 2 --rows 2 \
  --names army_pistol,rusty_pipe,hunting_knife,fire_axe \
  --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill

cp /tmp/legacy_weapons/*.png client/assets/icons/equipment/
```
