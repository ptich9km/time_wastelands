# Промты для Kimi: 7 атласов для игры

Статус: промты собраны по данным проекта и по контракту из `01-pipeline.md` — `04-toolbox.md`. **Не проверено на реальной генерации в Kimi**: сетка 5×5 у моделей часто ломается, поэтому сначала делается пробная полоса, потом полный лист.

Боевые ассеты v0.4 (анимация игрока, широкие фоны локаций и данжей, hotspot-пометки для кликабельных зданий) вынесены в `06-battle-art-prompts.md`. Атлас 36 стволов СССР/РФ — `07-ussr-rf-firearms-atlas.md`. Атласы США/Европы/Китая — `09`–`11`. Метательное, ракетницы, энергетика и физика взрыва 1 клетки — `12-special-weapons-prompts.md`. Ресурсы и доисторическое однозарядное оружие — `13-resources-prehistoric-weapons-prompts.md`. Квартирмейстеры фракций и запасные NPC (8 лиц) — `17-quartermaster-portraits.md`. Атласы брони по уровням и классам (8 листов, 24 сета, качество) — `18-armor-level-atlas.md`. Анимированные боссы (5 листов 6×6) — `19-boss-animation-atlas.md`; техническая часть — `specs/spec-14-boss-animation.txt`. Ремонтные цели и караванная техника (роботы, турели, машины, грузовики) — `20-repair-targets-caravans.md`. Лица руководителей кружков — `21-guild-leaders.md`. Раса самодельных роботов (Integral, Arduino, STM32, Orange Pi, Raspberry Pi, Repka Pi) — `22-robot-race.md`.

## Запомненное правило пользователя

- Просить **именно спрайтшит/атлас для игры**, а не иллюстрацию, постер или концепт-арт.
- **Не использовать мелкие и узкие элементы**: цепочки, нити, провода, тонкие стволы, тонкие ветки, микро-болты, волосяные трещины. Минимальная толщина детали на исходном листе: 28 px для иконок 32×32, 24 px для мобов/препятствий, 13 px для портретов.
- Фон листа — плоский маджентовый хромакей `(255,0,255)`; прозрачность получаем резкой по маске, а не «прозрачным фоном от модели». См. `sprite_tools.py` и `02-recipes.md`.
- Никаких надписей, цифр, лейблов, рамок-макетов, сетки, теней и пола в кадре.

## Что проверено в данных

| Атлас | Запрошено | Есть в данных | Решение |
|---|---:|---:|---|
| 1. Оружие/броня | 25 | 8 оружий + 8 брони = 16 (`data/items.json`) | Добавлены 5 эмблем категорий оружия и 4 эмблемы пустых слотов — все из `ui.weapon_category.*` / `ui.inventory.slot.*`. |
| 2. Расходники/лут/валюта | 25 | 6 расходников + 3 патрона + 6 misc = 15 (`data/items.json`) | Добавлены 10 крупных вариантов лута/валюты (стопки, обломки, кости и т.п.). |
| 3. Портреты NPC | 4 | 3 NPC (`data/npcs.json`: koval, vera, molchun) | 4-й слот — нищий из `ui.location.button.beggar`; это **новый** образ, в `npcs.json` его нет. |
| 4. Мобы | 16 | 14 (`data/mobs.json`) | 15–16 — элитные версии `rat_elder` и `rust_hulk` (в данных есть их `elite`-множители). |
| 5. Действия/статусы | 25 | 8 действий + 4 позы + 4 зоны (`data/i18n/ru.json`, `battle.json`) | Добавлены 5 исходов попадания и 4 ресурса. |
| 6. Панели | 6 | нет готового арта | 6 типов UI-заготовок под текущую тёмную палитру. |
| 7. Препятствия | 25 | 4 типа (`server/game/battle/start.ts`: wall, rock, tree, crate) | 8/6/6/5 вариантов этих же четырёх типов. `crate` не блокирует LOS, остальные блокируют. |
| 8. Мобы v0.4 | 10 + 6 | 24 моба, 10 без спрайта; 6 элитных кандидатов | 10 базовых (лист 8A) + 6 элитных (лист 8B). Золотые — перекраска `gold_variant.py`, не генерация. **Готово 30.11.2026:** оба листа нарезаны в `client/assets/mobs`, золото сгенерировано; элита `spore_hound` взята перекраской (`--preset elite`), потому что панель 8B уехала от базового силуэта. |
| 9. Предметы крафта | 20 | 50 предметов, 20 без `iconImage` (все из `recipes.json` 1.2) | Только 20 нужных иконок, без запасных: 4×5 ячеек ровно. **Готово 30.11.2026:** 20 PNG в `client/assets/icons/{equipment,loot}`, `iconImage` прописан. |
| 10. Портреты персонажей | 8 | 8 готовых спрайтов | 4 женских и 4 мужских bust-портрета; сетка 4×2, срез 128×128. **Готово 30.11.2026:** исходник `import/sprite_sheet_atlas_v0.3.0.png`, 8 PNG в `client/assets/portraits`, выбор встроен в создание персонажа вместе с кропом своего фото. |

Палитра взята из `data/world.json`: `#3a322c`, `#1a1614`, `#2a2420`, `#0f0c0a`, `#3a5a3a`. Остальные цвета — производные ржавые/споровые оттенки.

## Общий технический блок

Вставляется **в начало каждого промта** ниже. Фразы `SIDE VIEW`, `lean`, `character sheet`, `full body`, `side by side` в промт НЕ добавлять — по `03-pitfalls.md` они ломают позу и силуэт.

```text
ROLE/PURPOSE: production sprite-sheet atlas for a browser game. ONE PNG sheet only. Not an illustration, not a poster.
ART DIRECTION: gritty post-apocalyptic 2D game asset, chunky readable silhouette, clean cel shading, limited palette, three-quarter top-down view about 30 degrees, light from upper-left. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Name colors by part: steel plates, orange cloth tabard, brown belt — never just "armor".
GAME-SCALE READ: these sprites are cut down to 32x32 for items, 48x48 for mobs and obstacles, 128x128 for portraits. Everything must survive that size. No thin chains, strings, wires, thin barrels, thin branches, narrow spikes, micro bolts, hairline cracks. Minimum detail width at source: 28 px for item icons, 24 px for mob and obstacle icons, 13 px for portraits.
BACKGROUND: flat solid magenta #FF00FF chroma key in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame.
LOCKS: identical scale, identical light direction, identical outline weight across all panels; exactly one object per panel; no duplicates; nothing touches a neighboring panel.
EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, extra objects, duplicated panels, small details, narrow details.
```

## 1. Оружие и броня — 25 иконок

```text
[ОБЩИЙ ТЕХНИЧЕСКИЙ БЛОК]

SUBJECT: 25 equipment icons in this exact reading order, row by row:
1 rusted short pipe with a thick taped grip; 2 hunting knife with a broad brown handle; 3 heavy fire axe with a wide steel blade and orange grip wrap; 4 sawed-off double-barrel shotgun, short and thick, wooden stock; 5 compact army pistol with a chunky slide.
6 rusty carbine with a thick stock and short barrel; 7 sniper rifle drawn compact with a fat scope, not a long thin barrel; 8 machine gun with a broad drum magazine and thick body; 9 brown leather jacket with wide collar and steel rivets; 10 heavy canvas pants with thick belt loops.
11 worn brown boots with broad soles; 12 welder mask with a wide dark visor; 13 army vest with thick green plates and wide straps; 14 spore cloak, dull olive with fat mushroom-shaped patches; 15 hi-tech vest, large dark panels with orange markers.
16 category emblem: chunky gloved fist and short blade for melee; 17 category emblem: compact broad pistol for light weapons; 18 category emblem: stubby carbine for medium weapons; 19 category emblem: broad machine gun silhouette for heavy weapons; 20 category emblem: short rifle with a big scope for sniper weapons.
21 empty weapon slot emblem: thick hollow weapon outline; 22 empty head slot emblem: thick helmet outline; 23 empty torso slot emblem: thick vest outline; 24 empty legs slot emblem: thick trouser outline; 25 empty boots slot emblem: thick boot outline.

LAYOUT_TAIL: ONE 2048x2048 PNG. Strict 5 columns x 5 rows. Panel centers: x = 200, 610, 1024, 1438, 1848; y = 200, 610, 1024, 1438, 1848. Keep every object inside a 300x300 px box around its center, leaving at least 55 px of clean magenta on all sides. Object 1 is row 1 column 1, object 25 is row 5 column 5. No extra row, no extra column, no rotation of the whole sheet.
```

## 2. Расходники, лут, валюта — 25 иконок

```text
[ОБЩИЙ ТЕХНИЧЕСКИЙ БЛОК]

SUBJECT: 25 loot and consumable icons in this exact reading order, row by row:
1 white medkit case with a thick red cross; 2 tightly rolled bandage with wide red stripe; 3 chunky glass vial of green spore antidote; 4 fat stimpack syringe with orange fluid; 5 large hard medical case with broad latches.
6 stimulant blister pack with three big tablets; 7 three fat light cartridges; 8 three fat rifle cartridges; 9 two heavy belt-linked rounds; 10 bent scrap-metal plate with thick edges.
11 folded rat pelt with a broad tail; 12 fat mushrooms in a stubby sample jar; 13 oversized old coin with a deep relief; 14 chunky military flashlight with a wide lens; 15 oversized army dog tag with a thick hole.
16 stack of three army dog tags; 17 stack of oversized old coins; 18 pile of thick bolts and nuts; 19 broken chunky gear; 20 rat skull with broad teeth.
21 large bone fragment; 22 tied bundle of rags; 23 swollen spore sac; 24 dented metal water flask; 25 thick filter cartridge.

LAYOUT_TAIL: ONE 2048x2048 PNG. Strict 5 columns x 5 rows. Panel centers: x = 200, 610, 1024, 1438, 1848; y = 200, 610, 1024, 1438, 1848. Keep every object inside a 300x300 px box around its center, leaving at least 55 px of clean magenta on all sides. Object 1 is row 1 column 1, object 25 is row 5 column 5. Do not draw tiny loose bullets or tiny coins: every stack must be chunky.
```

## 3. Портреты NPC — 4

```text
[ОБЩИЙ ТЕХНИЧЕСКИЙ БЛОК]

SUBJECT: four head-and-shoulders portraits in this exact reading order:
1 Old Koval, blacksmith: bald crown, thick grey beard, heavy soot-stained leather apron, broad shoulders, warm brown and soot-grey palette.
2 Vera, field medic: short dark hair, faded olive coat, wide red armband, tired but steady face, green and bone-white palette.
3 Molchun, miner: heavy helmet with a large lamp, thick dust mask, broad soot-dark coat, dusty brown and steel palette.
4 Beggar, a new character for this project: ragged heavy hood, gaunt face, thick patched blanket, a large tin cup, desaturated grey and rust palette.

VIEW: head-and-shoulders bust only, same three-quarter angle and same framing for all four; faces occupy the central 60% of each panel height.
GAME-SCALE READ: cut down to 128x128 px. No thin glasses, no thin wires on the helmet lamp, no tiny tools, no individual hair strands. Beard, hood, lamp and cup must be broad shapes.

LAYOUT_TAIL: ONE 2048x2048 PNG. Strict 2 columns x 2 rows. Panel centers: x = 512, 1536; y = 512, 1536. Keep each bust inside an 800x800 px box around its center, leaving at least 112 px of clean magenta on all sides. Object 1 is top-left, object 4 is bottom-right. No extra panels.
```

## 4. Иконки мобов — 16

```text
[ОБЩИЙ ТЕХНИЧЕСКИЙ БЛОК]

SUBJECT: 16 monster icons in this exact reading order, row by row:
1 pipe rat: fat grey rodent with a broad pink nose and chunky teeth; 2 ash dog: soot-grey mongrel with a thick muzzle; 3 spore youth: hunched humanoid with wide olive mushroom cap; 4 rust digger: human in a thick brown apron holding a broad shovel; 5 rot walker: bulky undead in ragged green rags.
6 rat elder: larger grey rat with a thick scar and broad ears; 7 bandit scout: lean but broad-shouldered human in a dark hood; 8 bandit brute: massive human in a wide rusty steel plate; 9 bandit shooter: human with a chunky short pistol; 10 spore shooter: humanoid with a fat green spore sac and a short thick launcher.
11 spore hound: four-legged beast with a wide mushroom crest; 12 spore priest: hooded humanoid with a large capped mushroom staff head; 13 rust hulk: huge bulky mutant with thick plated shoulders; 14 gray widow: fat pale insect with a broad abdomen, not thin legs; 15 elite rat elder: same rat as panel 6, 30% bulkier, with bold red markings; 16 elite rust hulk: same hulk as panel 13, 30% bulkier, with bold red markings.

LAYOUT_TAIL: ONE 2048x2048 PNG. Strict 4 columns x 4 rows. Panel centers: x = 256, 768, 1280, 1792; y = 256, 768, 1280, 1792. Keep every creature inside a 420x420 px box around its center, leaving at least 46 px of clean magenta on all sides. Object 1 is row 1 column 1, object 16 is row 4 column 4. No extra panels.
```

## 5. Действия и статусы — 25 иконок

```text
[ОБЩИЙ ТЕХНИЧЕСКИЙ БЛОК]

SUBJECT: 25 action and status icons in this exact reading order, row by row:
1 movement: thick boot with a broad arrow; 2 shoot: chunky muzzle flash and fat bullet; 3 aim: wide crosshair with bold rings; 4 stance change: broad up-down chevrons; 5 reload: fat magazine and thick curved arrow.
6 use item: white medical case with thick red cross; 7 flee: broad running boot and curved arrow; 8 end turn: thick hourglass; 9 stand: upright broad human silhouette; 10 crouch: compact bent human silhouette.
11 run: wide leaning human silhouette with motion blocks; 12 cover: thick wall block with a compact figure behind it; 13 head zone: broad head outline; 14 torso zone: broad chest outline; 15 arms zone: broad paired arm outlines.
16 legs zone: broad paired leg outlines; 17 hit: bold impact star; 18 critical hit: bold red impact star with wide fracture blocks; 19 miss: thick broken arrow; 20 death: heavy crossed mark, no gore.
21 dodge: wide curved arrow around a compact figure; 22 action points: thick lightning bolt; 23 health: broad heart shape; 24 ammo: three fat cartridges; 25 experience: thick upward arrow with a broad star.

LAYOUT_TAIL: ONE 2048x2048 PNG. Strict 5 columns x 5 rows. Panel centers: x = 200, 610, 1024, 1438, 1848; y = 200, 610, 1024, 1438, 1848. Keep every symbol inside a 300x300 px box around its center, leaving at least 55 px of clean magenta on all sides. Object 1 is row 1 column 1, object 25 is row 5 column 5. Signs and arrows must be wide, never hairline.
```

## 6. Текстуры панелей — 6

```text
ROLE/PURPOSE: production UI panel atlas for a browser game. ONE PNG sheet only. These six shapes are the UI art itself, not a mockup around it.
ART DIRECTION: gritty post-apocalyptic dark UI, chunky bevels, broad rivets, subtle rust speckle, flat center area suitable for stretching, three-quarter light from upper-left. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, rust #7a3b2a, warning orange #c27a33.
GAME-SCALE READ: shapes are used at 1:1 or mildly scaled, so borders must be at least 48 px thick at source. No hairline borders, no thin engraving, no tiny rivets.
BACKGROUND: flat solid magenta #FF00FF outside every shape. No drop shadow, no floor, no gradient background, no grid, no text.
LOCKS: same palette, same bevel width, same rivet size across all six panels.

SUBJECT: six panel textures in this exact reading order:
1 main panel body: wide dark rectangle with a 48 px thick rusty border and a nearly flat soot center; 2 header bar: heavy horizontal band with four broad rivets and a warm rust top edge; 3 inventory slot frame: thick square border with chunky corner notches and an empty center; 4 primary button: raised bevel with a warm rust face and thick orange edge; 5 secondary or disabled button: flat desaturated dark face with a broad grey border; 6 tooltip and result overlay backing: solid dark slab with a thick border, wide corner plates, empty center.

LAYOUT_TAIL: ONE 2048x2048 PNG. Strict 3 columns x 2 rows. Panel centers: x = 341, 1024, 1707; y = 512, 1536. Keep every shape inside a 560x560 px box around its center, leaving at least 60 px of clean magenta on all sides. Object 1 is top-left, object 6 is bottom-right. No letters, no numbers, no mockup frame around the sheet.
```

## 7. Препятствия для боя — 25

```text
[ОБЩИЙ ТЕХНИЧЕСКИЙ БЛОК]

SUBJECT: 25 battle obstacle icons in this exact reading order, row by row. Obstacles sit on hex cells, so each one needs a compact footprint and a readable height:
1 concrete slab wall; 2 thick brick wall stub; 3 rusted steel barrier; 4 factory wall chunk; 5 ruined wall with a broad broken edge; 6 bundle of thick pipes; 7 heavy timber mine support; 8 solid palisade of broad planks.
9 large boulder; 10 rubble pile; 11 concrete chunk; 12 mine rock; 13 slag chunk; 14 mossy rock.
15 dead pine; 16 charred thick trunk; 17 dense conifer; 18 broken stump; 19 spore tree with a wide cap; 20 leaning heavy trunk.
21 wooden crate; 22 metal crate; 23 barrel stack; 24 supply box; 25 low sandbag stack.

GAMEPLAY READ: panels 1-20 are tall: they block both movement and line of sight, so show real height and a solid body. Panels 21-25 are low, waist-high cover: they block movement but NOT line of sight, so keep them short and broad. No thin fences, no wire mesh, no thin branches, no narrow rebar, no long thin planks.

LAYOUT_TAIL: ONE 2048x2048 PNG. Strict 5 columns x 5 rows. Panel centers: x = 200, 610, 1024, 1438, 1848; y = 200, 610, 1024, 1438, 1848. Keep every obstacle inside a 300x300 px box around its center, leaving at least 55 px of clean magenta on all sides. Object 1 is row 1 column 1, object 25 is row 5 column 5.
```

## 8. Мобы v0.4: 10 новых + 6 элитных

Нужен для мобов из `data/mobs.json`, у которых нет спрайта. Золотые варианты **не рисуются моделью** — их делает `tools/gold_variant.py`, потому что золотой моб в оригинале был палитровым свапом того же спрайта.

Формат промта здесь другой, чем в №1–7: он повторяет рабочие генераторы из `C:\Work\Allodshome\tests\gen_items_atlas_kodik.py` / `gen_loot_icons_kodik.py` — **предмет описания идёт первым**, раскладка и стиль — последним абзацем, никаких заголовков `SUBJECT:` / `ART DIRECTION:` / `LAYOUT_TAIL:` в самом тексте (это имена переменных в коде, а не разметка для модели). Проверено: 4×4 «сетка с ровно N иконками, по одной в ячейке, порядок слева-направо, сверху-вниз» работает.

### 8A. 10 базовых мобов (4 колонки × 3 ряда, 2 ячейки пустые)

```text
Grid sheet with exactly 10 creature icons, one per cell, in 4 columns and 3 rows, reading order left to right then top to bottom: 1 cave bat - broad leathery bat with a thick wing membrane and a blunt muzzle; 2 spore wolf - grey wolf on four legs with wide olive mushroom patches on its back; 3 mutated bear - massive brown bear with a humped back and exposed ribs; 4 marauder - heavy human raider in a thick patched jacket holding a broad machete; 5 cultist - hooded human in a wide dark robe with a big round fungus medallion; 6 bandit leader - broad warlord in a heavy steel chest plate with a thick fur collar and one big shoulder pad; 7 spore shaman - hunched humanoid with a wide mushroom crown and a thick gnarled staff; 8 spore brute - squat muscular mutant with huge shoulders and a wide fungal skull plate; 9 spore titan - giant bulky mutant with a massive torso, thick arms and a wide cap-like head; 10 plague hound - wide-jawed dog with swollen green sacs along its back. Cells 11 and 12 stay completely flat magenta with nothing drawn in them. Style for every icon: chunky cel-shaded 2D game sprite for a post-apocalyptic wasteland, seen from about 30 degrees above, thick dark outline, rust brown and spore green palette with muted orange accents, light from the upper left, the whole creature visible with a clear empty margin, flat solid magenta #FF00FF background everywhere, no ground, no cast shadow, no scenery, no grid lines, no text, no labels, no numbers, no frames. IMPORTANT: every creature is entirely inside its own cell and never touches or crosses a cell border, never draw one creature across two cells.
```

### 8B. 6 элитных (4 колонки × 2 ряда, 2 ячейки пустые)

Опционально: если элитные панели уедут от базового силуэта, дешевле и точнее `gold_variant.py --preset elite` (красный вариант того же спрайта).

```text
Grid sheet with exactly 6 elite creature icons, one per cell, in 4 columns and 2 rows, reading order left to right then top to bottom: 1 elite bandit brute - massive human in a wide rusty steel plate, broader than an ordinary brute; 2 elite spore hound - four-legged beast with a wide mushroom crest; 3 elite spore priest - hooded humanoid with a large capped mushroom staff head; 4 elite mutated bear - massive brown bear with a humped back and exposed ribs; 5 elite bandit leader - broad warlord in a heavy steel chest plate with a thick fur collar; 6 elite spore titan - giant bulky mutant with a massive torso and a wide cap-like head. Everything about the silhouette stays the same as the normal version of that creature, only 30 percent bulkier, and every elite carries bold red scar paint across the body and shoulders. Cells 7 and 8 stay completely flat magenta with nothing drawn in them. Style for every icon: chunky cel-shaded 2D game sprite for a post-apocalyptic wasteland, seen from about 30 degrees above, thick dark outline, rust brown and spore green palette with bold red markings, light from the upper left, the whole creature visible with a clear empty margin, flat solid magenta #FF00FF background everywhere, no ground, no cast shadow, no scenery, no grid lines, no text, no labels, no numbers, no frames. IMPORTANT: every creature is entirely inside its own cell and never touches or crosses a cell border.
```

## 9. Иконки предметов v0.3/v0.4 (крафт) — 20 штук

Закрывает предметы из `data/recipes.json` версии 1.2, у которых нет `iconImage`. Запасных ячеек здесь нет: 4 колонки × 5 рядов = ровно 20.

> **Сделано 10.12.2026:** лист `import/game_item_icons_2048x2560.png`
> перерезан заново в **96×96** (`scripts/recut-item-icons.py`, `--figure-h 88`,
> `--align center --despill`). Девять панелей — экипировка (`combat_shotgun`,
> `assault_rifle`, `hunting_rifle`, `minigun`, `katana`, `combat_helmet`,
> `reinforced_pants`, `titan_armor`, `stalker_cloak`), десять — лут
> (`large_medkit`, `super_stimpack`, `universal_antidote`, `combat_stim`,
> `electronics`, `chemicals`, `rare_crystal`, `energy_cell`, `ammo_energy`,
> `ammo_ap`). Панель 4 (`plasma_pistol`) пропущена: у неё теперь арт из
> `atlas_energy_plasma.png`.


```text
Grid sheet with exactly 20 game item icons, one per cell, in 4 columns and 5 rows, reading order left to right then top to bottom: 1 combat shotgun - broad pump shotgun with a fat receiver and a short thick barrel; 2 assault rifle - chunky rifle with a wide curved magazine; 3 hunting rifle - bolt rifle with a fat wooden stock and a short scope; 4 plasma pistol - bulky pistol with a wide glowing coil chamber; 5 minigun - very thick multi-barrel gun with a large drum body; 6 katana - broad single-edged blade in a thick lacquered scabbard with a wide guard; 7 combat helmet - heavy helmet with a wide visor plate and a thick chin strap; 8 reinforced pants - bulky trousers with wide stitched knee plates; 9 titan armor - massive chest plate with broad shoulder blocks and thick orange straps; 10 stalker cloak - heavy hooded cloak in dull olive with wide wraps; 11 large medkit - wide hard case with two big latches and a bold red cross; 12 super stimpack - fat double-chamber syringe with bright orange fluid; 13 universal antidote - squat bottle with a broad green cap and a thick label plate; 14 energy ammo - two fat glowing cells with wide contacts; 15 armor-piercing ammo - three heavy rounds with black tips and thick belt links; 16 electronics - chunky circuit board block with one big capacitor; 17 chemicals - squat canister with a broad warning band; 18 rare crystal - big faceted crystal, thick and opaque, not a thin shard; 19 energy cell - wide battery block with a bold gauge; 20 combat stim - wide injector pod with an orange band. Style for every icon: chunky cel-shaded 2D game item icon, three-quarter view, thick dark outline, rust brown and steel grey palette with muted orange accents, light from the upper left, one object per cell, object fully inside its cell, flat solid magenta #FF00FF background everywhere, no ground, no cast shadow, no scenery, no grid lines, no text, no labels, no numbers, no frames. IMPORTANT: no thin blades, no thin scopes, no hairline wires, no tiny loose rounds, every item must read as one chunky mass at 32x32 pixels.
```

## 10. Портреты персонажей — 8 вариантов

Для выбора внешности при создании персонажа. Первый ряд — женские варианты, второй — мужские. Имена панелей построчно слева направо. Исходный лист: `import/sprite_sheet_atlas_v0.3.0.png`; после резки 8 PNG лежат в `client/assets/portraits/`, а в игре также доступна загрузка своего фото с квадратным кропом.

| Панель | Имя файла | Образ |
|---:|---|---|
| 1 | `female_scavenger.png` | короткие тёмные волосы, толстый кожаный капюшон, ржавый шарф |
| 2 | `female_medic.png` | светлые волосы, широкая оливковая косынка, красная повязка |
| 3 | `female_raider.png` | плотная коса, широкий ржавый металлический наплечник, тёмный шарф |
| 4 | `female_spore.png` | тяжёлый оливковый капюшон, крупная грибная застёжка |
| 5 | `male_miner.png` | лысая макушка, густая седая борода, тяжёлый шлем с большой лампой |
| 6 | `male_bandit.png` | широкий тёмный капюшон, толстый коричневый шарф, ржавый наплечник |
| 7 | `male_trader.png` | широкий меховой ворот, большие очки с толстой оправой, плотный брезентовый плащ |
| 8 | `male_wanderer.png` | короткие тёмные волосы, широкий ворот пальто, толстые ремни рюкзака |

```text
ROLE/PURPOSE: production sprite-sheet atlas for a browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet.

SUBJECT: eight head-and-shoulders character portraits in this exact reading order. Row 1: 1 female scavenger - cropped dark hair, thick leather hood, rust-red neck scarf, soot-stained brown jacket; 2 female field medic - short light hair, wide olive headscarf, broad red armband, tired but steady expression; 3 female raider - thick braid, wide rusty steel shoulder plate, dark brown scarf, hard expression; 4 female spore wanderer - heavy dull olive hood, large mushroom-shaped clasp, muted green coat. Row 2: 5 male miner - bald crown, thick grey beard, heavy helmet with one large lamp, dusty brown coat; 6 male bandit - broad dark hood, thick brown scarf, wide rusty steel shoulder plate; 7 male trader - wide fur collar, large round goggles with a very thick frame, heavy canvas coat; 8 male wanderer - short dark hair, broad coat collar, thick backpack straps, weary expression.

VIEW: head-and-shoulders bust only for every portrait, same three-quarter angle about 30 degrees, same framing and same head size, faces occupy the central 60 percent of each panel height. No full bodies, no hands, no weapons.

ART DIRECTION: gritty post-apocalyptic 2D game asset, chunky readable silhouette, clean cel shading, limited palette, light from upper-left. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Name colors by part: thick leather hood, rust-red scarf, broad steel plate, olive coat — never just "clothes". All eight characters must look clearly different from each other. No glamour pose, no exaggerated anatomy.

GAME-SCALE READ: portraits are cut down to 128x128 px. Everything must survive that size. Minimum detail width at source: 13 px. No thin glasses, no thin helmet wires, no individual hair strands, no tiny scars, no narrow jewelry, no micro bolts, no hairline cracks. Hoods, scarves, collars, beards and shoulder plates must be broad chunky shapes.

BACKGROUND: flat solid magenta #FF00FF chroma key in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame.

LOCKS: identical scale, identical light direction, identical outline weight across all eight panels; exactly one bust per panel; no duplicates; nothing touches a neighboring panel.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, extra objects, duplicated panels, small details, narrow details.

LAYOUT_TAIL: ONE 2048x2048 PNG. Strict 4 columns x 2 rows. Panel centers: x = 256, 768, 1280, 1792; y = 512, 1536. Keep every bust inside a 420x700 px box around its center, leaving at least 46 px of clean magenta on the left and right and at least 162 px above and below. Portrait 1 is top-left, portrait 8 is bottom-right. No extra row, no extra column, no rotation of the whole sheet.
```

Резка после генерации:

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas10.png --out client/assets/portraits --cols 4 --rows 2 --names female_scavenger,female_medic,female_raider,female_spore,male_miner,male_bandit,male_trader,male_wanderer --canvas-w 128 --canvas-h 128 --figure-h 112 --feet-y 118
```

## После генерации

1. На каждом листе: `py -3 art_extraction\tools\sprite_tools.py preflight import\atlasN.png --panels 25` (для №3 `--panels 4`, №6 `--panels 6`). Для сеток N×M `preflight` смотрит только самую широкую полосу и честно падает на `figures`/`feet_line` — это нормально: проверяй сетку нарезкой (§3) и контактным листом.
2. Если сетка сломана: `layout`, затем резка по компонентам; не перегенерировать весь лист сразу — сначала `--pick` по годным ячейкам (`01-pipeline.md`, шаги 3–4).
3. Резка сеток N×M — по ячейкам: `py -3 art_extraction\tools\sprite_tools.py cut-grid import\atlas8a.png --out client\assets\mobs --cols 4 --rows 3 --names cave_bat,spore_wolf,mutated_bear,marauder,cultist,bandit_leader,spore_shaman,spore_brute,spore_titan,plague_hound --canvas-w 48 --canvas-h 48 --figure-h 40 --feet-y 46`. Имена — построчно слева-направо, хвостовые пустые ячейки не называются. `cut` с `--panels` оставь для однополосных листов. Иконки предметов режутся в 32×32 (`--canvas-w 32 --canvas-h 32 --figure-h 28 --feet-y 30`), элиты — в `client\assets\mobs` с суффиксом `_elite` в имени.
4. Просмотр в реальном размере: иконки 32×32, мобы/препятствия 48×48, портреты 128×128. Картинка не готова, пока не проверена в игре.
5. Позолота мобов — **после** импорта базовых спрайтов: `py -3 art_extraction\tools\gold_variant.py --force --preview %TEMP%\golden_preview.png`. Скрипт пишет `<mob>_golden.png` для каждого базового спрайта и собирает контактный лист «база сверху, золото снизу». Если элитная панель из №8B уехала от базы — `--preset elite --only <mob>` даёт красный вариант с тем же силуэтом.
