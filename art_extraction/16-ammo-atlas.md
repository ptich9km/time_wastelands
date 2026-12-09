# Патроны light / medium / heavy: реальные калибры и промты

Здесь «ammo» — боеприпасы, а не броня. Документ даёт два варианта:

1. **Основной лист на 3 иконки** — под текущие `ammo_light`, `ammo_medium`, `ammo_heavy`.
2. **Опциональный фракционный лист 4×3** — если позже появятся отдельные патроны для СССР/России, США, Европы и Китая.

Стиль и пайплайн — как в `05`–`13`: 2048×2048, плоская маджента `#FF00FF`, толстый контур, читаемость на 32×32, никаких тонких гильз, игл, надписей и теней.

## 1. Реальные калибры, 1950 — сегодня

Некоторые патроны появились до 1950 года, но производятся и состоят на вооружении после него; это отмечено.

| Класс | СССР / Россия | США | Европа | Китай |
|---|---|---|---|---|
| **light** | 9×18 мм Макарова (1951), 9×19 мм 7N21/7N31 (1990-е–2000-е) | 9×19 мм Parabellum (производство после 1950; M17 с 2017), .40 S&W (1990) | 9×19 мм NATO, 5.7×28 мм FN (1990), 4.6×30 мм HK (2001) | 5.8×21 мм DAP92 (1994), 9×19 мм |
| **medium** | 5.45×39 мм (1974), 7.62×39 мм (1943) | 5.56×45 мм NATO (1960-е), 6.8×51 мм NGSW (2022) | 5.56×45 мм NATO, 7.62×39 мм, 4.73×33 мм caseless (опытный HK G11) | 5.8×42 мм DBP87/DBP95/DBP10 (1987–2010), 7.62×39 мм |
| **heavy** | 7.62×54 мм R (1891, производится до сих пор), 12.7×108 мм (1930-е), 14.5×114 мм | 7.62×51 мм NATO (1954), .50 BMG / 12.7×99 мм (1920-е) | 7.62×51 мм NATO, .338 Lapua Magnum (1989), 12.7×99 мм NATO | 12.7×108 мм, 14.5×114 мм, 7.62×51 мм DPM-201 |

### Что из этого брать в иконки

Для читаемости на 32×32 достаточно трёх разных силуэтов в каждом классе:

- **light** — три коротких пистолетных патрона: 9×18 Макарова, 9×19 Parabellum, 5.8×21 DAP92.
- **medium** — три винтовочных патрона с бутылочной гильзой: 5.45×39, 5.56×45 NATO, 5.8×42 DBP10.
- **heavy** — два полноразмерных патрона и один крупнокалиберный: 7.62×54R, 7.62×51 NATO, 12.7×108.

Цветовые метки (не флаги и не текст):

- СССР/Россия — тёмная лакированная сталь, красный поясок у дульца.
- США — латунь, синий поясок капсюля.
- Европа — латунь/никель, жёлтый поясок.
- Китай — меднённая сталь, зелёный поясок.

## 2. Основной лист: 3 иконки

Файл: `import/atlas_ammo_classes.png`.
Рантайм: `client/assets/icons/loot/`.
Сетка: **3 колонки × 1 строка**, 2048×2048. Ячейка 682×2048, объект по центру.

> **Сделано 10.12.2026:** иконки перерезаны заново в **96×96**
> (`scripts/recut-item-icons.py`), старые 32×32 заменены.


```text
Grid sheet with exactly 3 ammunition icons, one per cell, in 3 columns and 1 row, reading order left to right. Each icon shows a small cluster of 2-3 thick cartridges, three-quarter side view, standing upright, light from the upper left, thick dark outline, chunky readable silhouette, worn steel/brass/copper post-apocalyptic palette, flat solid magenta #FF00FF background everywhere, no floor, no cast shadow, no scenery, no text, no labels, no numbers, no headstamps, no hands, no people, no frames.

1 LIGHT: three short pistol cartridges side by side. Left: 9x18 Makarov, short fat round-nose bullet, dark brown lacquered steel case, thick red case-mouth band. Centre: 9x19 Parabellum, short tapered brass case, blue primer band. Right: 5.8x21 DAP92, short bottleneck copper-washed steel case, green band. Make the three case lengths similar but the bullet noses clearly different.
2 MEDIUM: three rifle cartridges side by side. Left: 5.45x39, long slim bottleneck, dark lacquered steel case, red band. Centre: 5.56x45 NATO, long bottleneck brass case, blue band. Right: 5.8x42 DBP10, long bottleneck copper-washed steel case, green band. All three must read as rifle rounds, not pistol rounds.
3 HEAVY: two full-power rifle cartridges and one oversized heavy-machine-gun cartridge. Left: 7.62x54R rimmed, long dark lacquered steel case with a thick protruding rim, red band. Centre: 7.62x51 NATO, long brass case, blue band. Right: 12.7x108, very fat and tall copper-washed steel case with a huge blunt bullet, green band. Add one chunky belt link between the two rifle rounds, not a thin chain.

Style: chunky cel-shaded 2D game item icons for a post-apocalyptic wasteland. Minimum detail width 24 px at source. No thin cases, no hairline rims, no micro text, no headstamps, no tiny primers, no realistic small scratches. Everything must survive 32x32. One cluster per cell, nothing crosses a cell border.

LAYOUT: ONE 2048x2048 PNG. Strict 3 columns x 1 row. Cell size 682x2048 px. Panel centres: x = 341, 1024, 1707; y = 1024. Keep every cluster inside a 560x560 px box around its centre, leaving at least 60 px of clean magenta on all sides. Object 1 is left (light), object 2 is centre (medium), object 3 is right (heavy). No extra cells.
```

Нарезка в текущие id:

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas_ammo_classes.png \
  --out client/assets/icons/loot --cols 3 --rows 1 --canvas-w 32 --canvas-h 32 \
  --figure-h 28 --align center \
  --names ammo_light,ammo_medium,ammo_heavy
```

После нарезки заменить:

- `client/assets/icons/loot/ammo_light.png`
- `client/assets/icons/loot/ammo_medium.png`
- `client/assets/icons/loot/ammo_heavy.png`

`iconImage` в `data/items.json` уже указывает на эти пути, менять его не нужно.

## 3. Опционально: фракционный лист 4×3

Нужен только если в игре появятся отдельные патроны для фракций. Сейчас `data/items.json` использует общие `ammo_light`, `ammo_medium`, `ammo_heavy`, поэтому этот лист — задел на будущее.

Файл: `import/atlas_ammo_factions.png`.
Сетка: **4 колонки × 3 строки**, 2048×2048. Ячейка 512×682.

```text
Grid sheet with exactly 12 ammunition icons, one per cell, in 4 columns and 3 rows, reading order left to right then top to bottom. Each icon shows a small cluster of 2-3 thick cartridges, three-quarter side view, standing upright, light from the upper left, thick dark outline, chunky readable silhouette, worn steel/brass/copper post-apocalyptic palette, flat solid magenta #FF00FF background everywhere, no floor, no cast shadow, no scenery, no text, no labels, no numbers, no headstamps, no hands, no people, no frames.

ROW 1 - LIGHT, short pistol cartridges:
1 USSR/Russia: 9x18 Makarov, dark lacquered steel, red band, fat round nose.
2 USA: 9x19 Parabellum, brass, blue band, short tapered case.
3 Europe: 5.7x28 FN, nickel-plated bottleneck case, yellow band, small pointed bullet.
4 China: 5.8x21 DAP92, copper-washed bottleneck steel case, green band.

ROW 2 - MEDIUM, rifle cartridges:
5 USSR/Russia: 5.45x39, long slim bottleneck, dark lacquered steel, red band.
6 USA: 5.56x45 NATO, long bottleneck, brass, blue band.
7 Europe: 5.56x45 NATO, long bottleneck, nickel/brass, yellow band; same NATO proportions as panel 6 but a clearly different case finish and band.
8 China: 5.8x42 DBP10, long bottleneck, copper-washed steel, green band.

ROW 3 - HEAVY, full-power and heavy-machine-gun cartridges:
9 USSR/Russia: 7.62x54R, long rimmed case with a thick protruding rim, dark lacquered steel, red band.
10 USA: 7.62x51 NATO, long rimless brass case, blue band.
11 Europe: .338 Lapua Magnum, long belted magnum case, brass with a wide yellow band, big pointed bullet.
12 China: 12.7x108, very fat and tall copper-washed steel case, green band, huge blunt bullet, one chunky belt link.

Style: chunky cel-shaded 2D game item icons. No thin cases, no hairline rims, no micro text, no headstamps, no realistic small scratches. Every cluster must read at 32x32. One cluster per cell, nothing crosses a cell border.

LAYOUT: ONE 2048x2048 PNG. Strict 4 columns x 3 rows. Cell size 512x682 px. Panel centres: x = 256, 768, 1280, 1792; y = 341, 1024, 1707. Keep every cluster inside a 430x430 px box around its centre, leaving at least 40 px of clean magenta on all sides. Object 1 is top-left; object 12 is bottom-right. No extra cells.
```

Нарезка (имена — только заготовки для будущих item id):

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas_ammo_factions.png \
  --out client/assets/icons/loot --cols 4 --rows 3 --canvas-w 32 --canvas-h 32 \
  --figure-h 28 --align center \
  --names ammo_light_soviet,ammo_light_usa,ammo_light_europe,ammo_light_china,ammo_medium_soviet,ammo_medium_usa,ammo_medium_europe,ammo_medium_china,ammo_heavy_soviet,ammo_heavy_usa,ammo_heavy_europe,ammo_heavy_china
```

Эти id пока не существуют в `data/items.json`; лист можно использовать как справочник или подключить позже.

## 4. Почему такие формы

- **light**: короткая гильза, круглый или слегка заострённый нос, маленький патрон; три штуки в ряд.
- **medium**: длинная бутылочная гильза, острый spitzer-нос; силуэт заметно длиннее и тоньше.
- **heavy**: длинная полноразмерная гильза или очень толстый крупнокалиберный патрон; допустим один толстый belt link, но не тонкая цепь.
- Цветные пояски — единственный безопасный способ различить страны на 32×32. Никаких флагов, гербов, букв и цифр на гильзах.
- Не просить фотореализм: нужен игровой предметный icon, а не фотография патрона.

## 5. Проверка после генерации

1. `preflight` на сыром листе.
2. `cut-grid` с командами выше.
3. Проверить, что каждый файл — PNG 32×32 с прозрачностью.
4. Посмотреть три иконки рядом с оружием в инвентаре и в бою.
5. Если тройка патронов сливается в 32×32 — уменьшить количество патронов до двух, но не утоньшать гильзы.
