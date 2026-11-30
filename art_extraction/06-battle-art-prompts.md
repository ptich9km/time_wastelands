# Боевой арт v0.4: спрайт игрока, фоны локаций, фоны данжей

Дополнение к `05-kimi-atlas-prompts.md`. Здесь только боевые ассеты:

1. анимационный атлас игрока (стоит, идёт, присел, выстрел, выстрел сидя, замах/удар/бросок);
2. широкие фоны для 22 локаций из `data/world.json`;
3. широкие фоны для 6 данжей из `data/dungeons.json`;
4. правила, чтобы фон данжа был один, а схема перемещений рисовалась поверх него кодом;
5. hotspot-пометки: где на фоне локации будут кликабельные магазин, NPC, верстак, отдых и вход в данж — как в оригинальном TZ, где кликали по зданиям на виде локации.

## Запомненные правила

- Просить **игровой ассет**, не иллюстрацию, не постер и не концепт-арт.
- Спрайты — только на плоском маджентовом `#FF00FF`, без пола, теней, сетки и подписей.
- Фоны — без мадженты, без UI, без гексов, без стрелок, без текста. Это именно фон, а не готовая карта.
- Никаких мелких и узких деталей: проводов, цепочек, тонких стволов, тонких веток, иголок, микро-болтов, волосяных трещин.
- Игрок в бою — один и тот же силуэт во всех кадрах. Оружие в руках — обобщённое и толстое, чтобы читалось в 128×128.
- Фон данжа рисуется **один на данж**, а не на каждую комнату. Комнаты/коридоры — это крупные визуальные ориентиры; узлы и линии перемещения накладывает клиент.

## Целевые размеры в игре

| Ассет | Исходник | Рантайм |
|---|---|---|
| Игрок, кадр | 2048×2048, сетка 6×6 | 128×128 на кадр |
| Фон локации | 2048×820, 2.5:1 | вписывается в широкое поле ~1000×400 |
| Фон данжа | 2048×820, 2.5:1 | то же, поверх рисуется схема перемещений |

Если модель не умеет 2048×820: генерировать 2048×2048 и держать весь смысл в центральной полосе 2048×820; потом обрезать. Не растягивать квадрат в широкий фон.

---

## 11. Анимационный атлас игрока

Файл после генерации: `import/atlas11_player_battle.png`.
Рантайм: `client/assets/player/`.

### 11A. Промт

```text
ROLE/PURPOSE: production animation atlas for a browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet.

SUBJECT: one player character shown in 36 animation frames. The character is a gender-neutral wasteland fighter: heavy patched canvas coat, broad belt, thick boots, wide dust scarf and large goggles that hide most of the face, so the sprite works with any portrait. Same costume, same proportions and same gear in every frame. Right hand holds a short thick pipe in idle, walk, crouch and melee frames; in shooting frames the same hand holds a compact broad pistol. No long thin rifles, no scopes, no loose weapons, no extra characters.

ART DIRECTION: gritty post-apocalyptic 2D game sprite, chunky readable silhouette, clean cel shading, limited palette, three-quarter top-down view about 30 degrees, light from the upper-left. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Thick outline, broad shapes, no fine detail.

GAME-SCALE READ: every frame is cut down to 128x128 px. The figure must read at that size. Minimum detail width at source: 16 px. No thin straps, no wires, no separate fingers, no thin gun barrels, no hair strands, no tiny pouches, no micro bolts, no hairline cracks.

BACKGROUND: flat solid magenta #FF00FF chroma key in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame.

LOCKS: identical scale, identical light direction, identical outline weight, identical costume across all 36 panels; exactly one figure per panel; no duplicates; nothing touches a neighboring panel.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, extra objects, duplicated panels, gore, blood, smoke clouds, shell casings.

LAYOUT: ONE 2048x2048 PNG. Strict 6 columns x 6 rows. Cell size 341x341 px. Panel centers: x = 171, 512, 853, 1195, 1536, 1877; same y values. Keep every figure inside a 300x300 px box around its center, leaving at least 20 px of clean magenta on all sides. The character faces right in every frame; the engine mirrors it for left-facing movement. No rotation of the whole sheet. Reading order left to right, then top to bottom:

ROW 1 - IDLE, 6-frame breathing loop: 1 neutral stance; 2 slight inhale, shoulders up; 3 chest up, pipe hand relaxed; 4 hold; 5 exhale, shoulders down; 6 settle back to neutral.
ROW 2 - WALK, 6-frame loop: 1 contact step, left foot forward; 2 down, weight on left; 3 passing pose; 4 contact step, right foot forward; 5 down, weight on right; 6 passing pose.
ROW 3 - CROUCH, 6-frame low idle loop: 1 crouch down, compact silhouette; 2 low idle; 3 low breathing in; 4 low hold; 5 low breathing out; 6 low settle. Keep the head and pipe visible; do not turn into a ball.
ROW 4 - SHOOT STANDING, 6 frames: 1 raise compact pistol; 2 aim, both hands on the grip; 3 fire, broad orange muzzle flash; 4 recoil, shoulders back; 5 recover to aim; 6 lower the pistol.
ROW 5 - SHOOT CROUCHING, 6 frames: 1 raise pistol from low stance; 2 aim from crouch; 3 fire, broad orange muzzle flash; 4 recoil from crouch; 5 recover to low aim; 6 lower the pistol.
ROW 6 - MELEE AND THROW WINDUP, 6 frames: 1 windup with pipe pulled back; 2 full windup, weight on back foot; 3 swing or throw, body rotated forward; 4 follow-through, arm extended; 5 recover, pipe lowered; 6 ready stance. The same row must also read as a grenade throw windup if the engine swaps the prop.

No extra row, no extra column, no text anywhere on the sheet.
```

Если нужен отдельный мужской/женский силуэт — генерировать **второй лист с той же сеткой 6×6 и тем же порядком кадров**, не смешивать два тела в одном листе. Для первого прохода достаточно одного андрогинного бойца в респираторе: он не конфликтует с портретами и кастомными фото.

### 11B. Резка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas11_player_battle.png \
  --out client/assets/player --cols 6 --rows 6 \
  --canvas-w 128 --canvas-h 128 --figure-h 112 --feet-y 118 \
  --names player_idle_1,player_idle_2,player_idle_3,player_idle_4,player_idle_5,player_idle_6,player_walk_1,player_walk_2,player_walk_3,player_walk_4,player_walk_5,player_walk_6,player_crouch_1,player_crouch_2,player_crouch_3,player_crouch_4,player_crouch_5,player_crouch_6,player_shoot_1,player_shoot_2,player_shoot_3,player_shoot_4,player_shoot_5,player_shoot_6,player_shoot_crouch_1,player_shoot_crouch_2,player_shoot_crouch_3,player_shoot_crouch_4,player_shoot_crouch_5,player_shoot_crouch_6,player_melee_1,player_melee_2,player_melee_3,player_melee_4,player_melee_5,player_melee_6
```

Проверять каждый кадр в 128×128. Если силуэт «плывёт» между кадрами — перегенерировать лист, а не растягивать отдельные кадры.

### 11C. Женский вариант игрока

Отдельный лист для женского персонажа. Сетка, порядок кадров, костюмный набор, масштаб и якорь — **те же**, что в 11A, поэтому листы взаимозаменяемы в рантайме. Не смешивать два тела в одном листе и не менять позы. Отличия только в силуэте: чуть уже плечи, читаемая талия под пальто, толстая завязанная коса или широкий узел платка. Коса — единая чанковая форма шириной от 16 px в исходнике, без отдельных прядей и волосков.

Файл после генерации: `import/atlas11_player_female.png`.
Рантайм-каталог при нарезке: `client/assets/player_female/` (имена кадров те же). `BattleState` передаёт `gender` игрока в участнике боя, и клиент выбирает каталог кадров по нему; для старых сохранений без поля используется мужской лист.

```text
ROLE/PURPOSE: production animation atlas for a browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet.

SUBJECT: one female player character shown in 36 animation frames. She is a wasteland fighter in the same gear family as the male sheet: heavy patched canvas coat, broad belt, thick boots, wide dust scarf and large goggles that hide most of the face. Practical, worn, dirty field clothing; no pin-up pose, no glamour, no revealing outfit, no high heels, no makeup. Her female silhouette must read at 128x128 through a slightly narrower shoulder line, a defined waist under the coat and one thick tied-back braid or a broad knotted head-wrap. The braid is a single chunky shape at least 16 px wide at source; no loose hair, no separate strands, no flying hair. Right hand holds a short thick pipe in idle, walk, crouch and melee frames; in shooting frames the same hand holds a compact broad pistol. No long thin rifles, no scopes, no loose weapons, no extra characters.

ART DIRECTION: gritty post-apocalyptic 2D game sprite, chunky readable silhouette, clean cel shading, limited palette, three-quarter top-down view about 30 degrees, light from the upper-left. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Thick outline, broad shapes, no fine detail.

MATCH THE MALE SHEET: identical costume colours, identical props, identical outline weight, identical frame scale and identical feet baseline, so the two sheets can replace each other without rescaling.

GAME-SCALE READ: every frame is cut down to 128x128 px. The figure must read at that size. Minimum detail width at source: 16 px. No thin straps, no wires, no separate fingers, no thin gun barrels, no hair strands, no tiny pouches, no micro bolts, no hairline cracks.

BACKGROUND: flat solid magenta #FF00FF chroma key in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame.

LOCKS: identical scale, identical light direction, identical outline weight, identical costume across all 36 panels; exactly one figure per panel; no duplicates; nothing touches a neighboring panel.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, extra objects, duplicated panels, gore, blood, smoke clouds, shell casings, sexualized poses, exaggerated anatomy, childlike proportions.

LAYOUT: ONE 2048x2048 PNG. Strict 6 columns x 6 rows. Cell size 341x341 px. Panel centers: x = 171, 512, 853, 1195, 1536, 1877; same y values. Keep every figure inside a 300x300 px box around its center, leaving at least 20 px of clean magenta on all sides. The character faces right in every frame; the engine mirrors it for left-facing movement. No rotation of the whole sheet. Reading order left to right, then top to bottom:

ROW 1 - IDLE, 6-frame breathing loop: 1 neutral stance; 2 slight inhale, shoulders up; 3 chest up, pipe hand relaxed; 4 hold; 5 exhale, shoulders down; 6 settle back to neutral.
ROW 2 - WALK, 6-frame loop: 1 contact step, left foot forward; 2 down, weight on left; 3 passing pose; 4 contact step, right foot forward; 5 down, weight on right; 6 passing pose.
ROW 3 - CROUCH, 6-frame low idle loop: 1 crouch down, compact silhouette; 2 low idle; 3 low breathing in; 4 low hold; 5 low breathing out; 6 low settle. Keep the head and pipe visible; do not turn into a ball.
ROW 4 - SHOOT STANDING, 6 frames: 1 raise compact pistol; 2 aim, both hands on the grip; 3 fire, broad orange muzzle flash; 4 recoil, shoulders back; 5 recover to aim; 6 lower the pistol.
ROW 5 - SHOOT CROUCHING, 6 frames: 1 raise pistol from low stance; 2 aim from crouch; 3 fire, broad orange muzzle flash; 4 recoil from crouch; 5 recover to low aim; 6 lower the pistol.
ROW 6 - MELEE AND THROW WINDUP, 6 frames: 1 windup with pipe pulled back; 2 full windup, weight on back foot; 3 swing or throw, body rotated forward; 4 follow-through, arm extended; 5 recover, pipe lowered; 6 ready stance. The same row must also read as a grenade throw windup if the engine swaps the prop.

No extra row, no extra column, no text anywhere on the sheet.
```

Нарезка — та же команда из 11B, меняются только исходник и `--out` (`client/assets/player_female`). Проверка кадров и контактный лист те же.

---

## 12. Фоны локаций

Общий блок ниже + одна строка `LOCATION:` из таблицы. Это один промт; строку локации вставлять в конец общего блока.

### 12A. Общий блок фона

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: <вставить строку локации>
```

### 12B. Строки локаций

| id | Строка для промта |
|---|---|
| `zarya` | fortified trade town at dawn, patched concrete wall across the back, one broad watchtower on the left, factory chimney on the right, empty market street in the center, low fog, cold soot and dust palette. |
| `ash_road` | broken asphalt road cutting across the frame, rusty car bodies on the shoulders, collapsed wooden fence, deep ash drifts, overcast grey-brown sky, no people. |
| `old_crossing` | empty crossroad of two cracked highways, one thick dead signpost, broken concrete and rubble at the edges, wide open center, dry dust palette. |
| `pepel` | mining town at the edge of a pit, heavy headframe tower, low barracks, black mine opening, fog and coal dust, rusted metal and soot palette. |
| `pine_guard` | forest outpost clearing, crooked pine trees at the sides, low wooden fence, stacked supply crates, packed dirt center, cold green-brown palette. |
| `pine_forest` | old pine forest with thick trunks and fallen logs, deep moss, narrow open clearing in the center, no rot yet, muted green and brown palette. |
| `quiet_domes` | abandoned military base under cracked radar domes, open blast gate, mossy concrete, broken antennas, wide empty parade ground, cold grey-green palette. |
| `rotten_hollow` | spore lowland, giant thick mushrooms, green anomaly glow behind the center, heavy sweet mist, rotten wood and olive palette. |
| `institute_9` | ruined bioinstitute facade, broken glass, collapsed entrance, thick industrial pipes on the right, faint green lab glow inside, soot and rust palette. |
| `mine_entrance` | mine portal framed by thick rusted steel, dark tunnel mouth, stacked crates and a low cover box, wet black rock, almost no sky. |
| `deep_mine` | flooded deep mine drift, black water in the center, thick timber supports, green spore glow far back, wet rock and coal palette. |
| `waste_edge` | open windswept wasteland, thin rain, scattered broad rocks, flat horizon, grey sky, low contrast ground for units. |
| `rusty_key` | former factory trade hub, smokestacks and thick pipes, fog, patched concrete wall, empty loading yard, rust and soot palette. |
| `ash_fields` | grey ash fields to the horizon, shallow drifts, broken fence and rubble at the edges, fog, almost monochrome dust palette. |
| `bone_yard` | field of bleached bones and broad ribs, pale rocks, dry cracked ground, cold overcast light, bone-white and dust palette. |
| `dead_forest` | forest of barkless grey trunks standing like columns, thick fungus mat underfoot, spore mist, no leaves, no birds, muted grey-green palette. |
| `rusty_factory` | rusted factory workshop, wide broken roof, heavy machines and crates at the edges, fog, open concrete center, rust and coal palette. |
| `old_hospital` | ruined hospital ward, moldy walls, rows of empty beds along the sides, collapsed ceiling, wide central aisle, sickly green-grey palette. |
| `coal_pit` | open coal pit, wet black walls, thick wooden supports, broken cart and crates at the edges, dark ground, cold blue-black palette. |
| `south_road` | cracked southern highway, leaning poles without wires, broken fence, rubble on the shoulder, flat grey sky, dust palette. |
| `hunter_camp` | small hunter camp, two heavy canvas tents, low campfire, stacked crates, pines at the edges, open dirt center, warm brown palette. |
| `caravan_stop` | caravan stop under a broad canvas awning, fire pit, stacked crates, low fence, open packed-dirt center, dry brown palette. |

### 12C. Hotspot-пометки для промта

Эту строку добавлять в промт **после** `LOCATION:`. Координаты нормализованы к кадру 2048×820: `x` и `y` — левый верхний угол, `w` и `h` — размеры. Это не пиксели, а композиционные зоны: модель должна поставить туда читаемый объект, а клиент потом наложит hover-подсветку и подпись.

| id | HOTSPOTS для промта |
|---|---|
| `zarya` | HOTSPOTS: a broad market stall with a thick awning at x=0.64..0.82, y=0.38..0.66; Koval's forge with a wide chimney at x=0.08..0.26, y=0.34..0.66; Vera's medical tent with a broad red cross cloth at x=0.36..0.52, y=0.32..0.62; a workbench under a lean-to at x=0.84..0.96, y=0.45..0.70; a barracks doorway for rest at x=0.18..0.30, y=0.68..0.82. Keep every landmark unobstructed. No text, no buttons, no icons. |
| `pepel` | HOTSPOTS: a shop counter under a corrugated awning at x=0.62..0.80, y=0.38..0.66; Molchun's mine office doorway at x=0.08..0.26, y=0.34..0.64; a workbench in an open repair shed at x=0.82..0.96, y=0.45..0.70; a barracks doorway for rest at x=0.36..0.50, y=0.64..0.80. No text, no buttons, no icons. |
| `rusty_key` | HOTSPOTS: a shop counter built into a wide loading dock at x=0.58..0.78, y=0.38..0.66; a workbench under a steel lean-to at x=0.82..0.96, y=0.45..0.70; a barracks doorway for rest at x=0.10..0.24, y=0.60..0.78. No text, no buttons, no icons. |
| `caravan_stop` | HOTSPOTS: one broad trader awning with a counter and stacked crates at x=0.54..0.78, y=0.36..0.68. Keep the rest of the frame open. No text, no buttons, no icons. |
| `mine_entrance` | HOTSPOTS: one large mine portal framed by thick rusted steel at x=0.40..0.62, y=0.28..0.68; keep the dark tunnel mouth unobstructed. No text, no buttons, no icons. |
| `rotten_hollow` | HOTSPOTS: one large spore cave mouth with a green glow at x=0.38..0.62, y=0.30..0.70; keep the mouth unobstructed by mushrooms. No text, no buttons, no icons. |
| `quiet_domes` | HOTSPOTS: one wide bunker gate between cracked domes at x=0.40..0.62, y=0.32..0.70; keep the gate unobstructed. No text, no buttons, no icons. |
| `pine_forest` | HOTSPOTS: one cave mouth under thick pine roots at x=0.40..0.60, y=0.34..0.70; keep the entrance unobstructed. No text, no buttons, no icons. |
| `institute_9` | HOTSPOTS: one wide laboratory entrance with a broken glass door at x=0.40..0.62, y=0.30..0.70; keep the doorway unobstructed. No text, no buttons, no icons. |
| `waste_edge` | HOTSPOTS: one deep anomaly pit with a broad safe rim at x=0.38..0.62, y=0.36..0.78; keep the rim unobstructed. No text, no buttons, no icons. |
| `ash_road`, `old_crossing`, `pine_guard`, `ash_fields`, `bone_yard`, `dead_forest`, `rusty_factory`, `old_hospital`, `coal_pit`, `south_road`, `hunter_camp` | No building hotspots. Keep the center open; these locations use only the travel/character UI outside the art. |

Важно: магазин, кузница, медпункт, верстак и вход в данж — это **разные** силуэты, а не пять одинаковых дверей. Игрок должен понимать, куда кликает, до появления подписи.

### 12D. Манифест hotspot-зон

После генерации фона координаты уточняются по фактической картинке. Формат, который потом можно положить в `data/world.json` (`art.hotspots`) или отдельный `data/location-hotspots.json`:

```json
{
  "locationId": "zarya",
  "image": "/assets/battle-bg/zarya.png",
  "hotspots": [
    { "kind": "shop", "target": "zarya_shop", "x": 0.64, "y": 0.38, "w": 0.18, "h": 0.28, "labelKey": "ui.location.button.shop" },
    { "kind": "npc", "target": "koval", "x": 0.08, "y": 0.34, "w": 0.18, "h": 0.32, "labelKey": "npc.koval.name" },
    { "kind": "npc", "target": "vera", "x": 0.36, "y": 0.32, "w": 0.16, "h": 0.30, "labelKey": "npc.vera.name" },
    { "kind": "craft", "target": null, "x": 0.84, "y": 0.45, "w": 0.12, "h": 0.25, "labelKey": "ui.craft.button.open" },
    { "kind": "rest", "target": null, "x": 0.18, "y": 0.68, "w": 0.12, "h": 0.14, "labelKey": "ui.location.button.rest" }
  ]
}
```

Правила манифеста:

- `x/y/w/h` — доли кадра, не пиксели;
- `kind`: `shop`, `npc`, `craft`, `rest`, `heal`, `dungeon`, `exit`;
- `target` — id магазина/NPC/данжа, если нужен;
- `labelKey` — существующий i18n-ключ, без новых строк в арте;
- hotspot не должен перекрывать центральную боевую полосу сильнее, чем нужно;
- на боевом экране hotspot-слой отключается, остаётся только фон.

### 12E. Имена файлов

```text
client/assets/battle-bg/<locationId>.png
```

Примеры: `zarya.png`, `ash_road.png`, `deep_mine.png`.

---

## 13. Фоны данжей

Правило: **один фон на данж**, не на комнату. Внутри могут быть 3–4 визуальные зоны (вход, коридор, зал, логово), но без подписей и без нарисованных линий. Схему перемещений, узлы и текущую комнату рисует клиент поверх фона.

### 13A. Общий блок фона данжа

```text
ROLE/PURPOSE: in-game dungeon overview background for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a ready-made minimap.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, top-down view with a slight three-quarter tilt, broad floors and thick walls. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. Show 3 to 4 large connected room clusters with clear landmarks: entrance, collapsed section, machine or altar, boss lair. Keep the floors open and uncluttered; movement nodes and lines will be drawn on top. Reserve one clean floor rectangle per room cluster for a future node marker, roughly 0.15..0.22 of the frame width each. No characters, no mobs, no corpses.

HOTSPOT/NODE RESERVATION: the dungeon screen is clickable through an overlay graph, not through painted doors. Each room cluster must have a clear, broad floor area with no rubble or thin clutter in the middle, so the client can place a node and a room label there. Do not draw node dots, connecting lines, room numbers or arrows in the art.

FORBIDDEN OVERLAY: no hex grid, no square grid, no route lines, no arrows, no node dots, no minimap frame, no labels, no text, no numbers, no icons, no UI. Do not bake the movement graph into the art.

STYLE LIMITS: no photorealistic render, no painterly poster, no thin wires, no thin pipes, no narrow rails, no hairline cracks, no micro details. Walls, supports, machines and mushrooms must be broad chunky shapes that survive downscaling to 1000x400 px.

DUNGEON: <вставить строку данжа>
```

### 13B. Строки данжей

| id | Строка для промта |
|---|---|
| `deep_mine_dungeon` | flooded deep mine, three connected chambers: a flooded entry corridor, a collapsed pump room with thick timber supports, and a rat nest at the far end with bones and rags; black water, green spore glow, coal and rust palette. |
| `institute_9_dungeon` | ruined research building, spore-covered lobby, long decayed laboratory with broken tanks, and a fungal altar chamber at the far end; cracked concrete, green glow, rusted lab equipment. |
| `quiet_domes_ruins` | abandoned military base under cracked domes, outer checkpoint, roofless barracks, and a heavy bunker at the far end; mossy concrete, broken antennas, cold grey-green palette. |
| `pine_forest_cave` | frozen cave under pine roots, entrance den with bones, wet collapsed passage, and a deep rat-elder lair; thick roots, ice, black rock, dim green fungus light. |
| `institute_9_lab` | underground research lab, mold-covered airlock, specimen corridor with broken tanks, reactor hall with heavy machines, and a hulking beast lair at the far end; teal-green emergency light, rust and concrete. |
| `waste_edge_pit` | deep anomaly pit, long slope down, rotten bottom with green seepage, and a beast lair in the far wall; cracked earth, spore glow, dark brown and sickly green palette. |

### 13C. Схема перемещений поверх данжа

Фон не содержит схемы. После генерации на него накладывается граф комнат: узлы в чистых floor-зонах, линии между ними, маркер текущей комнаты. Пример манифеста для `deep_mine_dungeon`:

```json
{
  "dungeonId": "deep_mine_dungeon",
  "image": "/assets/battle-bg/dungeon_deep_mine_dungeon.png",
  "nodes": [
    { "room": 1, "x": 0.18, "y": 0.62, "labelKey": "dungeon.deep_mine.room.1" },
    { "room": 2, "x": 0.50, "y": 0.52, "labelKey": "dungeon.deep_mine.room.2" },
    { "room": 3, "x": 0.82, "y": 0.60, "labelKey": "dungeon.deep_mine.boss" }
  ],
  "edges": [[1, 2], [2, 3]]
}
```

Правила:

- `x/y` — центр узла в долях кадра;
- узлы не ставятся на обрывы, воду, стены и кучи мусора;
- линии рисует клиент, в арте их нет;
- одна картинка на данж, даже если внутри 3–4 комнаты;
- на боевом экране граф скрыт, остаётся только фон комнаты/данжа.

### 13D. Имена файлов

```text
client/assets/battle-bg/dungeon_<dungeonId>.png
```

Примеры: `dungeon_deep_mine_dungeon.png`, `dungeon_institute_9_lab.png`.

---

## 14. Как это монтировать в игру

- Фон локации/данжа — отдельный слой под SVG-гексами. Гексы остаются полупрозрачными, чтобы фон был виден, но не мешал читать подсветку.
- Экран локации использует тот же фон, но без гексов: поверх него лежит слой hotspot-зон из 12D. Наведение подсвечивает здание, клик открывает магазин/NPC/верстак/данж. На боевом экране hotspot-слой выключен.
- Для данжа поверх фона рисуется схема: узлы комнат + линии переходов + маркер текущей комнаты. В арте этих элементов быть не должно.
- Спрайт игрока заменяет текстовый `@` в `client/js/battle/hex-render.js`. Пока анимационный контроллер не написан, можно показывать `player_idle_1` как статичный токен.
- Спрайт игрока и фоны не должны попадать в `import/` после нарезки: `import/` — только исходники, `client/assets/` — рантайм.

## 15. Чек-лист перед приёмкой

1. Игрок: все 36 кадров на месте, один и тот же силуэт, нет обрезанных рук/ног, нет магенты внутри фигуры.
2. Игрок в 128×128: поза читается, оружие не превращается в тонкую палку.
3. Фон локации: нет текста, гексов, стрелок и персонажей; центральная полоса достаточно пустая.
4. На фоне локации читаются отдельные магазин/кузница/медпункт/верстак/вход в данж, и вокруг каждого есть чистая зона под hover-подсветку.
5. Фон данжа: читаются 3–4 зоны, но нет нарисованной схемы перемещений.
6. После уменьшения до 1000×400 не появляются грязные тонкие детали и шум.
