# 18. Атласы брони: 8 уровней × 3 класса

Статус: **арт сгенерирован и нарезан 03.12.2026**, 120 иконок лежат в
`client/assets/icons/equipment/`; предметы, сеты и рецепты добавлены в игру.
Промты ниже оставлены для перегенерации отдельных листов.

Заменяет ранний черновик «8 уровней × 5 слотов». Новый контракт:

- **8 уровней**, на каждом — **три комплекта**: лёгкий, средний, тяжёлый.
- **5 слотов куклы**: `head`, `torso`, `jacket`, `legs`, `boots`.
- **24 сета × 5 предметов = 120 новых предметов**.
- Один атлас на уровень: **5 колонок × 3 ряда = 15 панелей**.
  Ряд — класс брони, колонка — слот.
- Старые 11 предметов брони не удаляются и не перезаписываются: новые сеты —
  отдельная линейка. ID всех 120 новых предметов проверены на конфликты.
- Качество (синий/жёлтый/сиреневый) — это **свойство экземпляра**, а не
  отдельный арт. Иконка одна; цвет рамки/подписи и множитель статов — в коде.

Готовые данные для проверки и внедрения: `docs/armor-sets-proposal.json`
(24 сета, 120 предметов, 120 рецептов; это proposal, игрой пока не грузится).

## 1. Промт: общий блок + блок уровня

Модель получает один лист за раз. Скопируй общий блок, затем вставь **один**
блок уровня из §2. Все 8 блоков уже написаны.

```text
ROLE/PURPOSE: production sprite-sheet atlas for a browser game. ONE PNG sheet only. Not an illustration, not a poster, not a character sheet, not a concept sheet.

SUBJECT: exactly 15 separate clothing and armor item icons, one per panel, in 5 columns and 3 rows. Each column is one paper-doll slot in this exact order: head, torso, jacket, legs, boots. Each row is one complete armor set: LIGHT at the top, MEDIUM in the middle, HEAVY at the bottom. Every panel contains exactly ONE item, shown alone and hollow, as if laid flat or hovering. Do not draw a person, mannequin, body, hands, hanger or a full outfit. A pair of boots or trousers counts as one item.

ART DIRECTION: gritty post-apocalyptic 2D game item icon, chunky readable silhouette, clean cel shading, limited palette, three-quarter view, light from the upper-left. Palette anchors: soot #1a1614, dust #3a322c, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Name colors by part: brown leather, dull olive canvas, steel plate, orange strap — never just "armor" or "clothes". Practical worn wasteland gear, not fantasy plate armor, not clean sci-fi power armor.

SET RECOGNITION: each of the three rows must read as one recognizable set. Every piece in a row repeats the same signature material, color and one bold shape language named in the row block. A player must recognize the set from any single piece. Do not mix the light, medium and heavy signatures.

GAME-SCALE READ: these icons are cut down to 32x32 px. Everything must survive that size. Minimum detail width at source: 28 px. No thin straps, strings, wires, buckles, laces, chains, spikes, narrow visors, hairline cracks or micro bolts. Every shape must be one chunky mass with broad stitching, wide plates and thick edges.

BACKGROUND: flat solid magenta #FF00FF chroma key in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame.

LOCKS: identical scale, identical light direction, identical outline weight across all 15 panels; exactly one item per panel; no duplicates; nothing touches or crosses a neighboring panel.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, extra objects, duplicated panels, bodies, hands, mannequins, hangers, small details, narrow details.

LAYOUT: ONE 2048x2048 PNG. Strict 5 columns x 3 rows. Panel centers: x = 200, 610, 1024, 1438, 1848; y = 341, 1024, 1707. Keep every item inside a 300x520 px box around its center, leaving at least 40 px of clean magenta on all sides. Reading order left to right, then top to bottom. No extra row, no extra column, no text anywhere on the sheet.

ROWS:
<вставить блок уровня>
```

## 2. Блоки уровней

### Уровень 1 — рвань и мусор

```text
LEVEL 1, three set rows.

ROW 1 — LIGHT SET: SCARECROW / ПУГАЛО. SET SIGNATURE: faded burlap, straw tufts and thick rope ties. 1 burlap hood with stitched eye holes and a thick rope tie; 2 patched burlap shirt with a wide rope belt and straw poking from the seams; 3 ragged straw-stuffed coat with a broad torn hem and thick rope cords; 4 rope-tied burlap trousers with wide patched knees; 5 straw-wrapped boots with thick rope soles.

ROW 2 — MEDIUM SET: DRIFTER / БРОДЯГА. SET SIGNATURE: worn brown leather, faded canvas and a wide dust belt. 1 wide-brim leather cap with a thick stitched band; 2 patched leather vest with broad front panels and wide straps; 3 long brown duster with a wide collar and heavy belt; 4 canvas trousers with big knee patches and thick cuffs; 5 worn leather boots with broad folded cuffs.

ROW 3 — HEAVY SET: SCRAPPER / МУСОРЩИК. SET SIGNATURE: scrap steel, tire rubber and thick welding rivets. 1 scrap-metal helmet with a wide brow plate and thick rivets; 2 tire-rubber vest with bolted steel plates and broad shoulder straps; 3 welded scrap coat with a heavy steel collar and wide plate panels; 4 plate-reinforced trousers with thick knee guards and a wide belt; 5 steel-toe boots with broad metal caps and thick rubber soles.
```

### Уровень 2 — кожа и ткань

```text
LEVEL 2, three set rows.

ROW 1 — LIGHT SET: FOX / ЛИС. SET SIGNATURE: rust-red leather, narrow silhouette and crossed straps. 1 rust-red leather hood with a narrow face opening and two short ear-like flaps; 2 fitted leather vest with crossed straps and a broad chest panel; 3 short rust-red cloak with a wide collar and thick hem; 4 wrapped leather trousers with broad knee wraps; 5 soft leather boots with thick wrapped ankles.

ROW 2 — MEDIUM SET: NOMAD / КОЧЕВНИК. SET SIGNATURE: sand-colored cloth, large round goggles and layered wraps. 1 dust mask with large round goggles and a thick head wrap; 2 layered cloth vest with wide horizontal wraps and a heavy belt; 3 long sand-colored coat with a broad collar and wide hem; 4 baggy cloth trousers with thick knee wraps and wide cuffs; 5 leather boots with broad cloth wraps and thick soles.

ROW 3 — HEAVY SET: BEAR / МЕДВЕДЬ. SET SIGNATURE: bear fur, bone clasps and heavy leather. 1 bear-fur hood with a broad face opening and a thick bone clasp; 2 fur-and-bone vest with wide shoulder fur and heavy straps; 3 heavy bear-hide coat with a broad fur collar and thick belt; 4 fur trousers with wide bone clasps and thick knee pads; 5 heavy fur boots with broad bone buckles and thick soles.
```

### Уровень 3 — караван и кузница

```text
LEVEL 3, three set rows.

ROW 1 — LIGHT SET: SHADE / ТЕНЬ. SET SIGNATURE: charcoal cloth, wide face shadow and hidden straps. 1 charcoal hood with a wide face shadow and a thick stitched edge; 2 dark fitted vest with broad cloth panels and hidden straps; 3 short black cloak with a wide collar and heavy hem; 4 wrapped dark trousers with broad knee wraps; 5 soft dark boots with thick wrapped ankles.

ROW 2 — MEDIUM SET: CARAVANER / КАРАВАНЩИК. SET SIGNATURE: brown leather, brass buttons and broad shoulder plates. 1 brass-buckled leather cap with a wide brim; 2 brown leather vest with brass buttons and a broad chest panel; 3 long caravan coat with brass buttons, wide shoulder plates and a heavy belt; 4 wide-belt trousers with thick knee patches and broad cuffs; 5 reinforced leather boots with brass buckles and thick soles.

ROW 3 — HEAVY SET: SMITH / КУЗНЕЦ. SET SIGNATURE: thick leather apron, dark welder visor and a steel shoulder yoke. 1 welder mask with a wide dark visor and thick side buckles; 2 thick leather apron with a broad chest panel and heavy steel rivets; 3 forge coat with a wide steel shoulder yoke and a thick leather collar; 4 heavy leather trousers with broad steel knee plates; 5 steel-toe boots with broad metal caps and thick leather straps.
```

### Уровень 4 — армейские излишки

```text
LEVEL 4, three set rows.

ROW 1 — LIGHT SET: SCOUT / РАЗВЕДЧИК. SET SIGNATURE: grey-green camo cloth, webbing and broad pouches. 1 camo hood with a wide face opening and a thick chin strap; 2 webbing vest with broad pouches and wide straps; 3 camo jacket with a wide collar and broad chest pockets; 4 camo trousers with wide cargo pockets and thick knee wraps; 5 scout boots with thick soles and broad ankle guards.

ROW 2 — MEDIUM SET: SOLDIER / СОЛДАТ. SET SIGNATURE: olive army surplus, rectangular plates and heavy canvas. 1 combat helmet with a wide visor plate and a thick chin strap; 2 flak vest with broad rectangular plates and thick shoulder straps; 3 field coat with a wide collar, thick belt and two large chest pockets; 4 field trousers with wide cargo pockets and thick knee reinforcements; 5 combat boots with thick soles, broad toe caps and heavy laces.

ROW 3 — HEAVY SET: ASSAULT / ШТУРМОВИК. SET SIGNATURE: dark steel plate carrier, heavy neck guard and wide shoulder pads. 1 assault helmet with a wide visor, thick brow plate and a heavy neck guard; 2 plate carrier with a thick chest plate and broad shoulder pads; 3 assault coat with wide armored shoulders and heavy front plates; 4 armored trousers with broad thigh plates and thick knee guards; 5 assault boots with heavy steel toe caps and wide ankle plates.
```

### Уровень 5 — тактика

```text
LEVEL 5, three set rows.

ROW 1 — LIGHT SET: GHILLIE / ТИХОХОД. SET SIGNATURE: muted green ghillie strips and layered cloth. 1 ghillie hood with broad cloth strips and a wide face opening; 2 ghillie vest with broad hanging strips and thick straps; 3 ghillie cloak with wide layered strips and a heavy hem; 4 wrapped trousers with broad cloth strips and thick knee wraps; 5 soft boots with broad cloth wraps and thick flat soles.

ROW 2 — MEDIUM SET: OPERATOR / ОПЕРАТОР. SET SIGNATURE: dark kevlar panels with bold orange markers. 1 kevlar helmet with a low wide brim, thick side rails and a broad chin strap; 2 hi-tech vest with large dark panels, thick orange markers and a heavy collar; 3 assault jacket with a high collar, thick armored shoulders and wide chest panels; 4 reinforced pants with wide stitched knee plates and heavy belt loops; 5 tactical boots with thick lug soles, wide ankle guards and broad toe caps.

ROW 3 — HEAVY SET: IRONCLAD / БРОНЕНОСЕЦ. SET SIGNATURE: riveted iron plates with a dull blackened finish. 1 riveted iron helmet with a wide brow and a thick neck guard; 2 iron chest plate with broad shoulder blocks and heavy rivets; 3 iron coat with wide plate panels and a thick steel collar; 4 iron trousers with broad thigh plates and heavy knee guards; 5 iron boots with massive steel toe caps and thick ankle plates.
```

### Уровень 6 — пустошь

```text
LEVEL 6, three set rows.

ROW 1 — LIGHT SET: PATHFINDER / СЛЕДОПЫТ. SET SIGNATURE: dull olive cloth, wide wraps and a deep hood shadow. 1 olive pathfinder hood with a wide face shadow and a thick wrap; 2 compact pathfinder vest with broad pouches and thick straps; 3 heavy hooded cloak in dull olive with wide wraps and a broad front opening; 4 pathfinder trousers with wide thigh pockets and thick cloth wraps; 5 soft pathfinder boots with broad wrapped ankles.

ROW 2 — MEDIUM SET: RAIDER / РЕЙДЕР. SET SIGNATURE: mixed steel plates, dark leather and a broad red sash. 1 raider helmet with a wide brow plate and a thick red scarf; 2 raider vest with mixed steel plates and broad leather straps; 3 raider coat with wide armored shoulders and a heavy red sash; 4 raider trousers with broad knee plates and thick belts; 5 raider boots with steel toe caps and thick ankle straps.

ROW 3 — HEAVY SET: TITAN / ТИТАН. SET SIGNATURE: massive steel plate with thick orange straps. 1 titan helmet with a wide visor slit, thick neck ring and broad side plates; 2 titan vest with a thick chest plate, broad shoulder blocks and wide straps; 3 titan cuirass, massive chest plate with broad shoulder blocks and thick orange straps; 4 titan trousers with wide armored thigh plates and heavy knee guards; 5 titan boots with massive steel toe caps, thick ankle plates and broad soles.
```

### Уровень 7 — высокие технологии

```text
LEVEL 7, three set rows.

ROW 1 — LIGHT SET: GHOST / ПРИЗРАК. SET SIGNATURE: pale grey composite with a dark narrow visor. 1 pale grey hood with a wide dark visor and thick smooth seams; 2 ghost vest with broad smooth panels and a heavy collar; 3 ghost cloak with wide smooth panels and a thick hem; 4 ghost trousers with broad smooth panels and thick knee guards; 5 ghost boots with broad smooth toe caps and thick flat soles.

ROW 2 — MEDIUM SET: CENTURION / ЦЕНТУРИОН. SET SIGNATURE: segmented composite plates with a deep red belt. 1 centurion helmet with a broad forehead plate and a thick neck guard; 2 segmented composite vest with broad plates and heavy straps; 3 centurion coat with wide shoulder plates and a thick red belt; 4 centurion trousers with broad armored panels and heavy knee guards; 5 centurion boots with thick composite toe caps and wide ankle plates.

ROW 3 — HEAVY SET: FORTRESS / КРЕПОСТЬ. SET SIGNATURE: siege plate, massive brow and a thick steel collar. 1 fortress helmet with a massive brow plate and a thick neck guard; 2 fortress chest plate with broad shoulder blocks and heavy side plates; 3 fortress coat with wide siege plates and a thick steel collar; 4 fortress trousers with broad thigh plates and heavy knee guards; 5 fortress boots with massive steel toe caps and thick ankle plates.
```

### Уровень 8 — прототипы

```text
LEVEL 8, three set rows.

ROW 1 — LIGHT SET: PHANTOM / ФАНТОМ. SET SIGNATURE: black-violet composite with angular panels. 1 black-violet hood with an angular dark visor and thick smooth seams; 2 phantom vest with broad angular panels and a heavy collar; 3 phantom cloak with wide angular panels and a thick hem; 4 phantom trousers with broad angular panels and thick knee guards; 5 phantom boots with broad composite toe caps and thick flat soles.

ROW 2 — MEDIUM SET: PROTOTYPE / ПРОТОТИП. SET SIGNATURE: dark composite panels with bold orange seams. 1 prototype helmet with a wide dark visor, thick orange seams and a heavy neck ring; 2 prototype vest with a thick segmented chest plate and broad orange markers; 3 prototype coat with broad shoulder plates, thick orange seams and a wide belt; 4 prototype trousers with wide armored panels and thick orange seams; 5 prototype boots with broad composite toe caps and thick orange seams.

ROW 3 — HEAVY SET: COLOSSUS / КОЛОСС. SET SIGNATURE: massive violet-grey composite plate with thick orange straps. 1 colossus helmet with a massive brow plate, a wide visor slit and a thick neck ring; 2 colossus chest plate with broad shoulder blocks and heavy side plates; 3 colossus armor with a massive chest plate, broad shoulder blocks and thick orange straps; 4 colossus trousers with wide armored thigh plates and heavy knee guards; 5 colossus boots with massive composite toe caps and thick ankle plates.
```

## 3. Нарезка

Файлы: `import/armor_l1_v0.3.0.png` … `import/armor_l8_v0.3.0.png`.
15 имён на лист идут построчно: light head/torso/jacket/legs/boots, затем
medium, затем heavy.

```bash
cut_armor() {
  local lv="$1"; shift
  local names="$1"
  python3 art_extraction/tools/sprite_tools.py cut-grid "import/armor_l${lv}_v0.3.0.png" \
    --out client/assets/icons/equipment --cols 5 --rows 3 \
    --names "$names" --canvas-w 32 --canvas-h 32 --figure-h 28 --feet-y 30 --align center
}

cut_armor 1 "scarecrow_hood,scarecrow_shirt,scarecrow_coat,scarecrow_trousers,scarecrow_boots,drifter_cap,drifter_vest,drifter_coat,drifter_trousers,drifter_boots,scrapper_helmet,scrapper_vest,scrapper_coat,scrapper_trousers,scrapper_boots"
cut_armor 2 "fox_hood,fox_vest,fox_cloak,fox_trousers,fox_boots,nomad_mask,nomad_vest,nomad_coat,nomad_trousers,nomad_boots,bear_hood,bear_vest,bear_coat,bear_trousers,bear_boots"
cut_armor 3 "shade_hood,shade_vest,shade_cloak,shade_trousers,shade_boots,caravaner_cap,caravaner_vest,caravaner_coat,caravaner_trousers,caravaner_boots,smith_mask,smith_apron,smith_coat,smith_trousers,smith_boots"
cut_armor 4 "scout_hood,scout_vest,scout_jacket,scout_trousers,scout_boots,soldier_helmet,soldier_vest,soldier_coat,soldier_trousers,soldier_boots,assault_helmet,assault_vest,assault_coat,assault_trousers,assault_boots"
cut_armor 5 "ghillie_hood,ghillie_vest,ghillie_cloak,ghillie_trousers,ghillie_boots,operator_helmet,operator_vest,operator_jacket,operator_trousers,operator_boots,ironclad_helmet,ironclad_vest,ironclad_coat,ironclad_trousers,ironclad_boots"
cut_armor 6 "pathfinder_hood,pathfinder_vest,pathfinder_cloak,pathfinder_trousers,pathfinder_boots,raider_helmet,raider_vest,raider_coat,raider_trousers,raider_boots,titan_helmet,titan_vest,titan_cuirass,titan_trousers,titan_boots"
cut_armor 7 "ghost_hood,ghost_vest,ghost_cloak,ghost_trousers,ghost_boots,centurion_helmet,centurion_vest,centurion_coat,centurion_trousers,centurion_boots,fortress_helmet,fortress_vest,fortress_coat,fortress_trousers,fortress_boots"
cut_armor 8 "phantom_hood,phantom_vest,phantom_cloak,phantom_trousers,phantom_boots,prototype_helmet,prototype_vest,prototype_coat,prototype_trousers,prototype_boots,colossus_helmet,colossus_vest,colossus_armor,colossus_trousers,colossus_boots"
```

## 4. Сеты и бонусы

Бонус даётся за **полные 5 предметов** одного сета. Бонус маленький: +1 к
стату, +2 к броне или +2 к сопротивлению яду. Качество увеличивает число
бонуса (см. §5).

| Ур. | Класс | Сет | Название | Бонус за полный сет |
|---:|---|---|---|---|
| 1 | light | `scarecrow` | Пугало | +1 AGI |
| 1 | medium | `drifter` | Бродяга | +2 брони |
| 1 | heavy | `scrapper` | Мусорщик | +1 END |
| 2 | light | `fox` | Лис | +1 AGI |
| 2 | medium | `nomad` | Кочевник | +2 сопротивления яду |
| 2 | heavy | `bear` | Медведь | +1 STR |
| 3 | light | `shade` | Тень | +1 PER |
| 3 | medium | `caravaner` | Караванщик | +1 INT |
| 3 | heavy | `smith` | Кузнец | +1 END |
| 4 | light | `scout` | Разведчик | +1 PER |
| 4 | medium | `soldier` | Солдат | +2 брони |
| 4 | heavy | `assault` | Штурмовик | +1 STR |
| 5 | light | `ghillie` | Тихоход | +1 AGI |
| 5 | medium | `operator` | Оператор | +1 INTEL |
| 5 | heavy | `ironclad` | Броненосец | +2 брони |
| 6 | light | `pathfinder` | Следопыт | +1 PER |
| 6 | medium | `raider` | Рейдер | +1 AGI |
| 6 | heavy | `titan` | Титан | +1 STR |
| 7 | light | `ghost` | Призрак | +1 AGI |
| 7 | medium | `centurion` | Центурион | +1 INT |
| 7 | heavy | `fortress` | Крепость | +1 END |
| 8 | light | `phantom` | Фантом | +1 PER |
| 8 | medium | `prototype` | Прототип | +2 сопротивления яду |
| 8 | heavy | `colossus` | Колосс | +1 STR |

Полный список ID предметов — в `docs/armor-sets-proposal.json` (`sets[].items`).

## 5. Качество: синий / жёлтый / сиреневый

Качество — свойство **экземпляра** в `inventory`, а не новый item ID. Поэтому
арт не утраивается: одна иконка, цветная рамка/подпись и лёгкий тинт в UI.

| Качество | Название | Броня | Бонус сета |
|---|---|---:|---:|
| common | Обычное | ×1.00 | +0 |
| blue | Качественное | ×1.15 | +1 |
| yellow | Редкое | ×1.30 | +2 |
| purple | Прототип | ×1.50 | +3 |

Бонус сета: `baseValue + quality.bonusAdd`, с потолком `+4` для статов и `+6`
для брони/сопротивления. То есть обычный сет даёт +1–2, сиреневый — +4–5:
это уже награда за босса, а не базовый крафт.

Откуда падает качество:

- **крафт и магазин** — только `common`;
- **босс** — 50% blue, 35% yellow, 15% purple;
- **золотой NPC** — 55% blue, 35% yellow, 10% purple;
- **военкомат** — по званию: 0–1 blue; 2–3 40% blue / 60% yellow;
  4 70% yellow / 30% purple; 5 purple.

Любой из 120 предметов может выпасть в цветном качестве из этих источников.
Один и тот же предмет в магазине всегда обычный.

## 6. Рецепты

Полные 120 рецептов лежат в `docs/armor-sets-proposal.json`. Они строятся по
одной формуле, чтобы не расписывать 120 строк вручную.

Базовая посылка — **средний торс** уровня:

| Ур. | Материалы (medium torso) | Время |
|---:|---|---:|
| 1 | rat_pelt ×2, wood ×1, scrap_metal ×1 | 0 |
| 2 | rat_pelt ×3, scrap_metal ×2, polymer ×1 | 30 |
| 3 | rat_pelt ×3, scrap_metal ×3, polymer ×2, chemicals ×1 | 60 |
| 4 | scrap_metal ×5, polymer ×2, chemicals ×2, electronics ×1 | 90 |
| 5 | scrap_metal ×6, chemicals ×3, electronics ×2 | 120 |
| 6 | scrap_metal ×7, chemicals ×3, electronics ×3 | 150 |
| 7 | scrap_metal ×9, electronics ×4, rare_crystal ×1 | 180 |
| 8 | scrap_metal ×11, electronics ×6, rare_crystal ×2, energy_cell ×1 | 240 |

Множители:

- класс: light ×0.8, medium ×1.0, heavy ×1.25;
- слот: head ×0.7, torso ×1.0, jacket ×1.1, legs ×0.8, boots ×0.6.

Количество каждого материала: `max(1, ceil(base × class × slot))`. Цена:
`roundTo10(basePrice × class × slot)`, где `basePrice` среднего торса —
70 / 160 / 320 / 650 / 1300 / 2800 / 4000 / 6000 по уровням.

Пример: `colossus_armor` (L8, heavy, jacket) требует
scrap_metal ×16, electronics ×9, rare_crystal ×3, energy_cell ×2 и 240 секунд.
Все 120 рецептов проверены на `vendorSellValue(output) <= сумма price(inputs)`.

Броня считается так: базовый торс по уровням 14 / 28 / 42 / 56 / 70 / 90 / 115 / 140;
класс light ×0.7, medium ×1.0, heavy ×1.35; слот head 0.55 торса, jacket 0.8 торса
(плюс 0.4 в руки и 0.4 в ноги), legs 0.42, boots 0.14.

## 7. Порядок внедрения

1. Сгенерировать и нарезать 8 листов по §1–§3.
2. Проверить 120 PNG: 32×32, прозрачный фон, нет пустых/срезанных панелей.
3. Перенести `items` из `docs/armor-sets-proposal.json` в `data/items.json`;
   добавить `setId` в схему предмета и в `GET /api/inventory`.
4. Добавить 24 сета в новый `data/armor-sets.json` + Zod-схему; считать
   полный сет по надетым предметам.
5. Добавить 120 рецептов в `data/recipes.json`. L1 — `starter: true`,
   L2–L4 учит Коваль, L5–L8 не учатся: их одноразовые свитки
   (`type: "recipe"`, `recipeId`) падают с боссов, золотых NPC и наград
   военкомата. Свиток расходуется при старте крафта.
6. Добавить i18n: `item.<id>.name/desc`, `recipe.craft_<id>.name/desc`,
   `armor_set.<id>.name`, `ui.quality.*`.
7. Добавить `inventory.quality` (explicit migration) и множители качества в
   расчёт брони/бонуса сета.
8. Подключить quality-roll в боссов, золотых NPC и награды военкомата.
9. `npm run validate-data`, `npm run validate-i18n`, `npm test`.
