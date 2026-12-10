# 40. Профессиональная броня: 12 сетов (псионик / инженер)

Статус: **листы получены и нарезаны 10.12.2026; 60 иконок 96×96 в `client/assets/icons/equipment/`.**
Контракт дизайна: `docs/profession-armor-sets.md`.

## Контракт

| Параметр | Значение |
|---|---|
| Формат | один PNG на сет, **1:1, 2048×2048** |
| Раскладка | 3 колонки × 2 ряда, 682×1024 ячейки |
| Панели | 5 занято: head, torso, jacket, legs, boots; 6-я — пустая маджента |
| Рантайм | 96×96 RGBA в `client/assets/icons/equipment/` |
| Нарезка | `cut-grid --cols 3 --rows 2 --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill-fringe` |

В каждом сете ровно пять предметов, все с одним `requirements.profession`
(`psionik` или `engineer`). Сеты слабее боевых: 85 % брони и **нет AP/HP-тиров**,
вместо них профессиональные бонусы.

## Общий блок (вставлять перед каждым сетом)

```text
ONE 2048x2048 PNG, strict 3 columns x 2 rows, 682x1024 cells. Five used panels in reading order: head, torso, jacket, legs, boots. Panel 6 MUST be pure flat magenta #FF00FF and empty. Flat solid magenta #FF00FF background everywhere. Exactly ONE clothing or armor item per panel, hollow and empty as if laid flat or hovering: no person, no mannequin, no body, no hands, no hanger, no full outfit. A pair of boots counts as one item.

STYLE: gritty post-apocalyptic 2D game item icon, chunky readable silhouette, clean cel shading, three-quarter view, light from the upper-left, thick dark contour. Practical worn wasteland gear, not fantasy plate armor, not clean sci-fi power armor.

GAME-SCALE READ: icons are cut to 96x96. Minimum detail width at 2048 is 28 px. No thin straps, strings, wires, laces, chains, spikes, narrow visors, hairline cracks or micro bolts. Every shape is one chunky mass with broad stitching, wide plates and thick edges.

LOCKS: identical scale, identical light direction, identical outline weight across all five panels; exactly one item per panel; nothing touches or crosses a neighbouring panel; no duplicates.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, extra objects, cast shadows, floor, ground plane, gradient, grid lines, scenery, mockup frame, panel borders.
```

## Псионик

Палитра линии: пепельно-серая ткань, слоновая кость, тусклый фиолетовый,
латунь, бледно-янтарный кристалл. Силуэт — капюшон + слоистая ткань; броня
появляется только со среднего веса, но всегда с фиолетовой подкладкой.

### 6 — Послушник (лёгкий)

```text
SET: PSI ACOLYTE / ПОСЛУШНИК, light psi set, gate 6. Signature: crude ash-grey canvas, one thick brass ear disc, dull violet lining, bone toggles. Novice gear, patched but intact.

1 HEAD: soft ash-grey hood with a wide face opening, one thick brass disc on the left side, broad stitched brow band.
2 TORSO: patched canvas vest with layered chest panel, three bone toggles and broad shoulder straps.
3 JACKET: short ragged cloak with a wide collar, one brass shoulder stud and a thick hem.
4 LEGS: wrapped canvas trousers with broad knee pads and thick cord wraps.
5 BOOTS: soft leather boots with broad wrapped ankles and thick stitched soles.

Colors: ash grey, dull violet, bone white, dirty brass, soot shadows.
```

### 9 — Медиум (лёгкий)

```text
SET: PSI MEDIUM / МЕДИУМ, light psi set, gate 9. Signature: layered ash wraps, two thick brass ear discs, violet underlayer, bone-and-brass harness. More refined than the acolyte.

1 HEAD: deep layered hood with two thick brass ear discs and a padded brow band.
2 TORSO: close-fitting padded vest with bone toggles, a broad brass chest ring and wide straps.
3 JACKET: asymmetric long cloak with a wide shoulder mantle and thick brass clasps.
4 LEGS: reinforced wrapped trousers with segmented broad knee pads.
5 BOOTS: strapped leather boots with thick layered cuffs and wide soles.

Colors: ash grey, ivory, dull violet, brass, bone white, soot shadows.
```

### 12 — Оракул (средний)

```text
SET: PSI ORACLE / ОРАКУЛ, medium psi set, gate 12. Signature: ivory plates over violet padding, one amber crystal, thick brass trim.

1 HEAD: armored hood with a broad brass brow visor and a thick circular third-eye plate holding one amber crystal.
2 TORSO: segmented ivory chest plates over a violet padded vest, one amber core at the sternum.
3 JACKET: short armored cloak with wide shoulder plates and a violet lining.
4 LEGS: plated trousers with broad knee guards and thick straps.
5 BOOTS: armored boots with broad brass shin plates.

Colors: ivory, dull violet, brass, amber, soot shadows.
```

### 15 — Провидец (средний)

```text
SET: PSI SEER / ПРОВИДЕЦ, medium psi set, gate 15. Signature: dark ash plates, large violet chest crystal, thick brass crescent collar.

1 HEAD: high-collar hood with a thick brass crescent collar behind the head and a broad dark brow band.
2 TORSO: heavy chest armor with one large central violet crystal and thick brass ribs.
3 JACKET: long seer coat with layered shoulder plates and a violet lining.
4 LEGS: reinforced trousers with broad crystal-inset knee guards.
5 BOOTS: heavy boots with wide brass toe caps and thick soles.

Colors: dark ash, violet, brass, bone white, soot shadows.
```

### 18 — Ясновидец (лёгкий)

```text
SET: PSI VISIONARY / ЯСНОВИДЕЦ, light psi set, gate 18. Signature: smooth ash-grey light armor, wide dark visor band, violet shoulder crystal, long coat.

1 HEAD: smooth ash-grey hood with a wide dark visor band and thick brass temple discs.
2 TORSO: fitted padded vest with a small violet crystal at the sternum and broad brass studs.
3 JACKET: long light coat with a high collar, violet inner lining and a thick hem.
4 LEGS: wrapped light trousers with broad knee pads and thick cuffs.
5 BOOTS: light leather boots with broad wrapped ankles and thick soles.

Colors: ash grey, charcoal, violet, brass, soot shadows.
```

### 21 — Аватар (средний)

```text
SET: PSI AVATAR / АВАТАР, medium psi set, gate 21. Signature: ornate ivory ceramic plates, violet inlay, gold-brass trim, large crystal core. Endgame ceremonial armor.

1 HEAD: full ivory face mask with a broad brass eye band and one crystal set in the forehead.
2 TORSO: layered ivory plates over violet padding, one large central violet crystal and thick brass ribs.
3 JACKET: long ceremonial cloak with heavy shoulder plates and thick brass trim.
4 LEGS: plated trousers with violet inlay and broad knee guards.
5 BOOTS: armored boots with brass plates and violet inlay.

Colors: ivory, violet, gold brass, pale amber, soot shadows.
```

## Инженер

Палитра линии: охра, тёмная сталь, медь, кожаный ремень, тусклая латунь.
Силуэт — рабочая каска/сварочный шлем, широкие ремни, тяжёлые пластины;
никаких тонких проводов и микроболтов.

### 6 — Механик (средний)

```text
SET: ENGINEER MECHANIC / МЕХАНИК, medium engineer set, gate 6. Signature: ochre canvas, dark steel patches, copper rivets, thick leather tool loops.

1 HEAD: welding helmet with a thick dark visor and a broad leather brow strap.
2 TORSO: ochre canvas vest with broad tool loops, one steel chest patch and thick buckles.
3 JACKET: short work jacket with rolled cuffs and broad leather shoulder pads.
4 LEGS: reinforced work trousers with large square knee patches and a wide belt.
5 BOOTS: steel-toe work boots with thick soles and broad ankle straps.

Colors: ochre, soot black, steel, copper, leather brown.
```

### 9 — Ремонтник (тяжёлый)

```text
SET: ENGINEER REPAIRMAN / РЕМОНТНИК, heavy engineer set, gate 9. Signature: heavy welding gear, soot-black steel, copper rivets, thick canvas.

1 HEAD: heavy welding helmet with a broad rectangular visor and a thick neck guard.
2 TORSO: steel chest plate over black canvas with thick shoulder straps and one tool ring.
3 JACKET: long heavy shop coat with steel panels, a wide collar and thick cuffs.
4 LEGS: heavy trousers with broad steel knee guards and a wide belt.
5 BOOTS: armored steel boots with broad toe caps and thick soles.

Colors: soot black, steel, ochre canvas, copper, leather brown.
```

### 12 — Техник (средний)

```text
SET: ENGINEER TECHNICIAN / ТЕХНИК, medium engineer set, gate 12. Signature: olive-grey utility gear, hard hat with a thick lamp housing, modular pouches.

1 HEAD: hard hat with a thick lamp housing on the front and broad ear guards.
2 TORSO: utility vest with large square pouches, a steel buckle and thick shoulder straps.
3 JACKET: technical jacket with rolled sleeves and padded shoulders.
4 LEGS: cargo trousers with broad knee pockets and thick cuffs.
5 BOOTS: utility boots with thick soles and broad ankle straps.

Colors: olive grey, steel, ochre, copper, soot shadows.
```

### 15 — Конструктор (тяжёлый)

```text
SET: ENGINEER CONSTRUCTOR / КОНСТРУКТОР, heavy engineer set, gate 15. Signature: riveted steel frame, ochre plates, heavy copper bolts.

1 HEAD: riveted steel helmet with a wide brow plate and thick cheek guards.
2 TORSO: massive chest rig with layered steel plates and a broad leather harness.
3 JACKET: armored construction coat with steel shoulder segments and a thick collar.
4 LEGS: heavy plate trousers with broad knee guards and a wide belt.
5 BOOTS: steel boots with broad toe caps and thick soles.

Colors: steel, ochre, copper, soot black, leather brown.
```

### 18 — Мастер (средний)

```text
SET: ENGINEER MASTER / МАСТЕР, medium engineer set, gate 18. Signature: refined engineer coat, brass fittings, dark steel, thick leather harness.

1 HEAD: engineer helmet with a broad brass visor frame and thick ear cups.
2 TORSO: steel-reinforced vest with brass buckles, thick tool loops and a wide belt.
3 JACKET: long master coat with brass trim, a wide collar and steel shoulder plates.
4 LEGS: reinforced trousers with broad brass knee plates and thick cuffs.
5 BOOTS: sturdy boots with brass buckles and thick stitched soles.

Colors: dark steel, brass, ochre canvas, leather brown, soot shadows.
```

### 21 — Архитектор (тяжёлый)

```text
SET: ENGINEER ARCHITECT / АРХИТЕКТОР, heavy engineer set, gate 21. Signature: thick steel ribs, copper inlay, ivory-ochre plates, heavy frame. Endgame construction armor.

1 HEAD: heavy architect helmet with thick steel ribs, a wide visor and a broad neck guard.
2 TORSO: massive ribbed chest frame with copper inlay and one amber core.
3 JACKET: long armored coat with thick steel ribs and copper trim.
4 LEGS: heavy plated trousers with thick ribbed knee guards.
5 BOOTS: massive armored boots with steel ribs and broad toe caps.

Colors: steel, copper, ivory ochre, soot black, amber.
```

## Нарезка и имена

Имена файлов листов и предметов:

| Лист | Предметы |
|---|---|
| `PSI_06_ACOLYTE_set.png` | `psi_l6_acolyte_head, ..._torso, ..._jacket, ..._legs, ..._boots` |
| `PSI_09_MEDIUM_set.png` | `psi_l9_medium_*` |
| `PSI_12_ORACLE_set.png` | `psi_l12_oracle_*` |
| `PSI_15_SEER_set.png` | `psi_l15_seer_*` |
| `PSI_18_VISIONARY_set.png` | `psi_l18_visionary_*` |
| `PSI_21_AVATAR_set.png` | `psi_l21_avatar_*` |
| `ENG_06_MECHANIC_set.png` | `eng_l6_mechanic_*` |
| `ENG_09_REPAIRMAN_set.png` | `eng_l9_repairman_*` |
| `ENG_12_TECHNICIAN_set.png` | `eng_l12_technician_*` |
| `ENG_15_CONSTRUCTOR_set.png` | `eng_l15_constructor_*` |
| `ENG_18_MASTER_set.png` | `eng_l18_master_*` |
| `ENG_21_ARCHITECT_set.png` | `eng_l21_architect_*` |

Пример:

```bash
.tools/art-venv/bin/python art_extraction/tools/sprite_tools.py cut-grid \
  import/PSI_06_ACOLYTE_set.png --out /tmp/psi6 --cols 3 --rows 2 \
  --names psi_l6_acolyte_head,psi_l6_acolyte_torso,psi_l6_acolyte_jacket,psi_l6_acolyte_legs,psi_l6_acolyte_boots,_empty \
  --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill-fringe
```
