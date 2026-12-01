# Спецоружие: метательное, ракетницы, энергетика и взрывы

Промты под три отдельных атласа и техническая физика взрыва на 1 клетку.
Стиль и пайплайн — как в `05`–`11`; источник промтов — правила из `01-pipeline.md`
и `03-pitfalls.md`.

## 1. Метательное оружие — 25 иконок

Файл: `import/atlas_throwing_weapons.png` → `client/assets/icons/equipment/`.
Рантайм: 32×32. Сетка 5×5, 2048×2048.

```text
Grid sheet with exactly 25 throwing-weapon icons, one per cell, in 5 columns and 5 rows, reading order left to right then top to bottom. Each icon shows a single complete object, three-quarter top-down view, light from the upper left, thick dark outline, chunky readable silhouette, rust/olive/steel post-apocalyptic palette, flat solid magenta #FF00FF background everywhere, no floor, no cast shadow, no scenery, no text, no labels, no numbers, no hands, no people, no frames.

1 Soviet F1 defensive grenade with a thick ribbed body and UZRG fuse; 2 RGD-5 offensive grenade with a smooth oval body and short fuse; 3 RGO defensive grenade with a fat segmented body; 4 RGN offensive grenade with a smooth body and impact fuse; 5 American M67 fragmentation grenade with a smooth round body and thick safety lever; 6 old stick grenade with a broad wooden handle; 7 Molotov cocktail with a thick glass bottle, rag wick and metal cap; 8 smoke grenade with a wide cylindrical body and colored band; 9 flashbang with a short fat body and bright band; 10 throwing knife with a broad blade and thick wrapped handle; 11 balanced throwing axe with a wide steel head; 12 heavy hatchet with a short handle; 13 spore sac bomb with a thick fungal shell; 14 chemical grenade with a broad warning band; 15 incendiary canister with a thick nozzle; 16 improvised pipe bomb with a fat body and short fuse; 17 cluster grenade with three chunky submunitions; 18 EMP grenade with a thick copper coil band; 19 flare grenade with a wide burning cap; 20 smoke canister with a broad pull ring; 21 shuriken with four thick broad blades; 22 weighted dart with a fat metal tip; 23 throwing spear with a broad leaf-shaped head; 24 bola with three heavy weights and thick cords; 25 satchel charge with a wide canvas bag and thick strap.

Style: chunky cel-shaded 2D game item icons for a post-apocalyptic wasteland, minimum detail width 24 px at source, no thin wires, no thin pins, no hairline rings, no micro text. Everything must survive 32×32. One object per cell, nothing crosses a cell border.

LAYOUT: ONE 2048x2048 PNG. Strict 5 columns x 5 rows. Cell size 409x409 px. Panel centers: x = 205, 614, 1024, 1434, 1843; same y values. Keep every object inside a 340x340 px box around its center, leaving at least 34 px of clean magenta on all sides. Object 1 is row 1 column 1; object 25 is row 5 column 5. No extra row or column.
```

## 2. Ракетницы и сигнальные пистолеты — 12 иконок

Файл: `import/atlas_flare_guns.png`. Сетка 4×3, 2048×2048.

```text
Grid sheet with exactly 12 flare-gun and signal-pistol icons, one per cell, in 4 columns and 3 rows, reading order left to right then top to bottom. Each icon shows a single complete weapon, three-quarter side view, muzzle right, no hands, thick dark outline, chunky silhouette, worn steel and orange flare accents, flat solid magenta #FF00FF background everywhere, no floor, no shadow, no scenery, no text, no labels, no numbers, no frames.

1 Soviet SPSh-44 flare pistol with a very thick short barrel and broad grip; 2 break-open signal pistol with a wide hinge and two fat barrels; 3 naval flare launcher with a thick cylindrical body; 4 modern compact flare gun with a broad polymer frame; 5 orange survival flare pistol with a fat barrel; 6 double-barrel flare pistol with a wide break action; 7 signal cartridge with a thick rimmed case and bright orange cap; 8 red parachute flare cartridge with a broad cap; 9 green flare cartridge with a wide band; 10 white smoke flare cartridge with a thick cap; 11 star cluster cartridge with a fat segmented body; 12 reload clip with three chunky flare shells.

GAME-SCALE: cut to 32×32. No thin barrels, no hairline triggers, no tiny hinges, no narrow shells. One object per cell, nothing crosses a cell border.

LAYOUT: ONE 2048x2048 PNG. Strict 4 columns x 3 rows. Cell size 512x682 px. Panel centers: x = 256, 768, 1280, 1792; y = 341, 1024, 1707. Keep every weapon inside a 430x430 px box around its center, leaving at least 40 px of clean magenta on all sides. Object 1 is top-left; object 12 is bottom-right. No extra cells.
```

## 3. Энергетическое оружие — 36 иконок

Файл: `import/atlas_energy_weapons.png`. Сетка 6×6, 2048×2048.

```text
Grid sheet with exactly 36 energy-weapon icons, one per cell, in 6 columns and 6 rows, reading order left to right then top to bottom. Each icon shows one complete weapon, three-quarter side view, muzzle right, no hands, thick dark outline, chunky post-apocalyptic sci-fi silhouette, dark steel with cyan/amber energy cells, flat solid magenta #FF00FF background everywhere, no floor, no shadow, no scenery, no text, no labels, no numbers, no frames.

1 compact plasma pistol with a fat coil chamber; 2 heavy plasma pistol with a broad heat sink; 3 laser pistol with a thick emitter lens; 4 pulse pistol with a boxy capacitor; 5 tesla pistol with a wide coil ring; 6 microwave pistol with a broad dish emitter.
7 plasma SMG with a fat magazine and glowing chamber; 8 laser carbine with a wide lens block; 9 pulse carbine with a thick battery stock; 10 tesla carbine with two broad coils; 11 arc rifle with a wide emitter fork; 12 photon SMG with a compact cell.
13 plasma rifle with a long heat sink and fat cell; 14 laser rifle with a broad focusing barrel; 15 pulse rifle with a boxy receiver; 16 gauss rifle with a thick rail block; 17 tesla rifle with a large coil cage; 18 arc rifle with a wide fork muzzle.
19 heavy plasma rifle with a massive chamber; 20 laser marksman rifle with a long lens; 21 pulse marksman rifle with a broad stock; 22 gauss marksman rifle with a thick rail; 23 plasma sniper with a long cooled barrel; 24 laser sniper with a huge focusing lens.
25 plasma cannon with a wide muzzle and heat vents; 26 laser cannon with a fat emitter; 27 pulse cannon with a broad capacitor bank; 28 tesla cannon with a cage of thick coils; 29 arc cannon with a wide fork; 30 gauss cannon with a massive rail block.
31 energy cells pack with three fat glowing cells; 32 plasma canister with a thick orange band; 33 laser battery with a broad blue gauge; 34 tesla capacitor with a wide copper coil; 35 fusion cell with a fat armored shell; 36 overcharged core with a thick containment ring.

GAME-SCALE: cut to 32×32. No thin coils, no hairline wires, no narrow lenses, no micro lights. Everything must read as a chunky weapon or cell at 32×32. One object per cell, nothing crosses a cell border.

LAYOUT: ONE 2048x2048 PNG. Strict 6 columns x 6 rows. Cell size 341x341 px. Panel centers: x = 171, 512, 853, 1195, 1536, 1877; same y values. Keep every object inside a 300x300 px box around its center, leaving at least 20 px of clean magenta on all sides. Object 1 is row 1 column 1; object 36 is row 6 column 6. No extra cells.
```

## 4. Взрыв на 1 клетку: физика

Это спецификация, не арт. Реализация — отдельный этап, после появления действий `throw`/`fireFlare`/`shootEnergy`.

- Центр взрыва — выбранный гекс; радиус — **1 клетка**, то есть центр + 6 соседей.
- Урон по центру: `baseDamage`.
- Урон по соседям: `baseDamage × 0.5`, округление вниз.
- Броня и укрытие применяются к каждой цели отдельно; укрытие даёт свой обычный `coverMod`, но не отменяет урон полностью.
- LOS от центра к соседу не требуется: взрыв огибает угол, но стена/укрытие всё равно снижают урон через `armorAbsorb`.
- Дружественный огонь включён: свои и чужие получают одинаковый урон.
- Огонь/споры/осколки — отдельные эффекты с `ttlRounds`; урон от них тикает в начале раунда.
- Осколки: 0–2 дополнительных попадания по соседям с шансом 35%, урон 25% от базового.
- Броня и прочность: взрыв изнашивает броню на 1 за каждое попадание в зону; оружие не изнашивается.
- Дым/вспышка: дым даёт `coverTarget` на 1–2 раунда; вспышка даёт `stun`/`hitPenalty` на 1 раунд.
- Радиус не увеличивается: 1 клетка — игровой потолок, иначе карта 16×8 ломается.
- Стоимость: `throw` — 8 ОД, `fireFlare` — 6 ОД, `shootEnergy` — по категории оружия.
- Скаттер: если бросок промаха, граната уходит на соседний гекс с шансом 25%; взрыв всё равно происходит.
- Нельзя бросать в гекс без LOS, кроме дыма/вспышки (они не требуют прямой видимости).

## 5. Связанный атлас

Ресурсы и четыре доисторических однозарядных ствола — `13-resources-prehistoric-weapons-prompts.md`.

## 6. Что нужно сгенерировать

1. `atlas_throwing_weapons.png` — 25 иконок.
2. `atlas_flare_guns.png` — 12 иконок.
3. `atlas_energy_weapons.png` — 36 иконок.

После нарезки: `client/assets/icons/equipment/`, 32×32, `iconImage` в `data/items.json`.

## 7. Нарезка и живые id

В игре сейчас только шесть предметов из этих листов. Остальные панели — задел,
их не надо класть в рантайм: режем нужные ячейки, лист остаётся в `import/`
как запас.

### Лист 1 — метательное (5×5)

Живые панели: 1 `grenade_f1`, 7 `molotov`, 8 `smoke_grenade`, 9 `flashbang`,
10 `throwing_knife`. Панели 2–6 получают имена-заготовки, иначе `cut-grid`
не дойдёт до седьмой.

```bash
py -3 art_extraction\tools\sprite_tools.py cut-grid import\atlas_throwing_weapons.png \
  --out import\throwables_reserve --cols 5 --rows 5 \
  --names grenade_f1,grenade_rgd5,grenade_rgo,grenade_rgn,grenade_m67,grenade_stick,molotov,smoke_grenade,flashbang,throwing_knife \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center
```

В рантайм копируются пять файлов в `client/assets/icons/equipment/`.

### Лист 2 — ракетницы (4×3)

Живые панели: 1 `flare_pistol` (в `icons/equipment/`), 7 «signal cartridge» —
это готовый `ammo_flare` (в `icons/loot/`, перекрывает старую иконку). Панели
2–6 — заготовки.

```bash
py -3 art_extraction\tools\sprite_tools.py cut-grid import\atlas_flare_guns.png \
  --out import\flare_reserve --cols 4 --rows 3 \
  --names flare_pistol,signal_pistol,naval_flare_launcher,compact_flare_gun,survival_flare_gun,double_flare_pistol,ammo_flare \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center
```

### Лист 3 — энергетика (6×6) — пока не нужен

Живой энергетический предмет один, `plasma_pistol`, и у него уже есть иконка
(панель 4 листа крафта). Генерировать 36 панелей под один предмет — трата.
Лист имеет смысл только после появления энергоарсенала; тогда режем панель 1
именем `plasma_pistol` и перекрываем текущую иконку.
