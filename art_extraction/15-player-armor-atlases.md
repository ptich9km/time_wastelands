# Игрок в лёгкой, средней и тяжёлой броне: 6 анимационных атласов

Шесть листов: мужской и женский персонаж в трёх tier'ах брони. Сетка,
порядок кадров, масштаб, оружие и якорь — как в `06-battle-art-prompts.md`,
раздел 11. Меняется только силуэт тела и комплект брони.

Файлы после генерации:

```text
import/player_male_light_v0.3.0.png
import/player_male_medium_v0.3.0.png
import/player_male_heavy_v0.3.0.png
import/player_female_light_v0.3.0.png
import/player_female_medium_v0.3.0.png
import/player_female_heavy_v0.3.0.png
```

Рантайм-каталоги (подключены через `playerSpriteDir(gender, armorClass)`):

```text
client/assets/player_male_light/
client/assets/player_male_medium/
client/assets/player_male_heavy/
client/assets/player_female_light/
client/assets/player_female_medium/
client/assets/player_female_heavy/
```

Это шесть листов брони. Восьмой и седьмой каталоги — `client/assets/player/`
и `client/assets/player_female/`: те же 36 кадров без брони, fallback для
персонажа без комплекта.

## 1. Общий блок

Этот блок копировать целиком, затем заменить `CHARACTER:` на одну из строк
из раздела 2. Один лист — один персонаж и один комплект брони. Не смешивать
мужской и женский силуэты, лёгкую и тяжёлую броню в одном PNG.

```text
ROLE/PURPOSE: production animation atlas for a browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet.

CHARACTER: <вставить строку из раздела 2>

ART DIRECTION: gritty post-apocalyptic 2D game sprite, chunky readable silhouette, clean cel shading, limited palette, three-quarter top-down view about 30 degrees, light from the upper-left. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Thick outline, broad shapes, no fine detail. Practical worn wasteland gear, not fantasy plate armor, not sci-fi power armor.

SAME CHARACTER, SAME GEAR: the exact same face cover, armor pieces, colors, boots, belt, pouches and weapon in every one of the 36 frames. No costume changes, no removed helmet, no different gloves.

PROP LOCK: right hand holds a short thick pipe in idle, walk, crouch and melee frames; in shooting frames the same hand holds a compact broad pistol. The pipe and pistol must stay the same size and shape in every frame. No long thin rifles, no scopes, no loose weapons.

GAME-SCALE READ: every frame is cut down to 128x128 px. The figure must read at that size. Minimum detail width at source: 16 px. No thin straps, no wires, no separate fingers, no thin gun barrels, no hair strands, no tiny pouches, no micro bolts, no hairline cracks.

BACKGROUND: flat solid magenta #FF00FF chroma key in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame.

LOCKS: identical scale, identical light direction, identical outline weight, identical armor across all 36 panels; exactly one figure per panel; no duplicates; nothing touches a neighboring panel. Keep the same feet baseline in every frame so the animation does not bob.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, extra objects, duplicated panels, gore, blood, smoke clouds, shell casings, sexualized poses, exaggerated anatomy, childlike proportions.

LAYOUT: ONE 2048x2048 PNG. Strict 6 columns x 6 rows. Cell size 341x341 px. Panel centers: x = 171, 512, 853, 1195, 1536, 1877; same y values. Keep every figure inside a 300x300 px box around its center, leaving at least 20 px of clean magenta on all sides. The character faces right in every frame; the engine mirrors it for left-facing movement. No rotation of the whole sheet. Reading order left to right, then top to bottom:

ROW 1 - IDLE, 6-frame breathing loop: 1 neutral stance; 2 slight inhale, shoulders up; 3 chest up, pipe hand relaxed; 4 hold; 5 exhale, shoulders down; 6 settle back to neutral.

ROW 2 - WALK, 6-frame loop: 1 contact step, left foot forward; 2 down, weight on left; 3 passing pose; 4 contact step, right foot forward; 5 down, weight on right; 6 passing pose. The armor must not clip through the legs or change shape.

ROW 3 - CROUCH, 6-frame low idle loop: 1 crouch down, compact silhouette; 2 low idle; 3 low breathing in; 4 low hold; 5 low breathing out; 6 low settle. Keep the head and pipe visible; do not turn into a ball.

ROW 4 - SHOOT STANDING, 6 frames: 1 raise compact pistol; 2 aim, both hands on the grip; 3 fire, broad orange muzzle flash; 4 recoil, shoulders back; 5 recover to aim; 6 lower the pistol.

ROW 5 - SHOOT CROUCHING, 6 frames: 1 raise pistol from low stance; 2 aim from crouch; 3 fire, broad orange muzzle flash; 4 recoil from crouch; 5 recover to low aim; 6 lower the pistol.

ROW 6 - MELEE AND THROW WINDUP, 6 frames: 1 windup with pipe pulled back; 2 full windup, weight on back foot; 3 swing or throw, body rotated forward; 4 follow-through, arm extended; 5 recover, pipe lowered; 6 ready stance. The same row must also read as a grenade throw windup if the engine swaps the prop.

No extra row, no extra column, no text anywhere on the sheet.
```

## 2. Шесть вариантов

### 2.1 Мужчина, лёгкая броня

```text
adult male wasteland fighter in LIGHT wasteland armor: soot-stained brown leather jacket over a patched canvas shirt, canvas trousers, worn thick boots, wide dust scarf, large goggles hiding the eyes, short dark hair, one thick leather shoulder strap and two small belt pouches. No helmet, no steel chest plate, no heavy shoulder blocks. Broad male shoulders, square build, practical and worn. The silhouette stays light and mobile; the leather jacket is the outermost layer.
```

### 2.2 Мужчина, средняя броня

```text
adult male wasteland fighter in MEDIUM wasteland armor: a broad army vest with thick stitched plates over a patched canvas coat, a wide combat helmet with a visor and thick chin strap, reinforced canvas trousers with wide knee pads, thick boots, dust scarf under the visor, one fat shoulder pad on the right shoulder, two belt pouches. Medium bulk: visibly protected but still able to run and crouch. No titan plate, no full-body steel shell.
```

### 2.3 Мужчина, тяжёлая броня

```text
adult male wasteland fighter in HEAVY wasteland armor: a massive titan chest plate with broad shoulder blocks, a heavy combat helmet with a wide visor, thick armored leg plates over reinforced trousers, heavy armored boots, a wide dust scarf tucked under the helmet, thick belt and a compact back plate. Heavy, slow, chunky silhouette with broad shoulders and a low center of gravity. No exposed torso, no sci-fi glowing parts, no cape.
```

### 2.4 Женщина, лёгкая броня

```text
adult female wasteland fighter in LIGHT wasteland armor: the same light gear family as the male sheet, with a fitted but practical brown leather jacket over a patched canvas shirt, canvas trousers, worn thick boots, wide dust scarf, large goggles hiding the eyes. No pin-up pose, no glamour, no revealing outfit, no high heels, no makeup. Female silhouette reads at 128x128 through slightly narrower shoulders, a defined waist under the jacket and one thick tied-back braid or a broad knotted head-wrap. The braid is a single chunky shape at least 16 px wide at source; no loose hair, no separate strands. No helmet, no steel chest plate.
```

### 2.5 Женщина, средняя броня

```text
adult female wasteland fighter in MEDIUM wasteland armor: the same medium gear family as the male sheet, with a broad army vest and thick stitched plates over a patched canvas coat, a wide combat helmet with a visor and thick chin strap, reinforced canvas trousers with wide knee pads, thick boots, dust scarf under the visor, one fat shoulder pad on the right shoulder. Practical, worn, dirty field clothing; no pin-up pose, no glamour, no revealing outfit, no high heels, no makeup. Female silhouette: slightly narrower shoulders, a defined waist under the vest, and a thick braid visible under the helmet or a broad knotted head-wrap. Medium bulk: protected but still mobile.
```

### 2.6 Женщина, тяжёлая броня

```text
adult female wasteland fighter in HEAVY wasteland armor: the same heavy gear family as the male sheet, with a massive titan chest plate with broad shoulder blocks, a heavy combat helmet with a wide visor, thick armored leg plates over reinforced trousers, heavy armored boots, a wide dust scarf tucked under the helmet, thick belt and a compact back plate. Practical, worn, dirty field clothing; no pin-up pose, no glamour, no revealing outfit, no high heels, no makeup. Female silhouette: slightly narrower shoulders, a defined waist under the chest plate, a thick braid tucked under the helmet or a broad knotted head-wrap. Heavy, slow, chunky silhouette with a low center of gravity. No exposed torso, no sci-fi glowing parts, no cape.
```

## 3. Нарезка

Имена кадров и команда те же, что в `06`:

```bash
NAMES=player_idle_1,player_idle_2,player_idle_3,player_idle_4,player_idle_5,player_idle_6,player_walk_1,player_walk_2,player_walk_3,player_walk_4,player_walk_5,player_walk_6,player_crouch_1,player_crouch_2,player_crouch_3,player_crouch_4,player_crouch_5,player_crouch_6,player_shoot_1,player_shoot_2,player_shoot_3,player_shoot_4,player_shoot_5,player_shoot_6,player_shoot_crouch_1,player_shoot_crouch_2,player_shoot_crouch_3,player_shoot_crouch_4,player_shoot_crouch_5,player_shoot_crouch_6,player_melee_1,player_melee_2,player_melee_3,player_melee_4,player_melee_5,player_melee_6

for tier in male_light male_medium male_heavy female_light female_medium female_heavy; do
  python3 art_extraction/tools/sprite_tools.py cut-rows "import/player_${tier}_v0.3.0.png" \
    --out "client/assets/player_${tier}" --rows 6 \
    --canvas-w 128 --canvas-h 128 --figure-h 112 --feet-y 118 --names "$NAMES"
done
```

`cut-rows` is required here, not `cut-grid`: the generated 6×6 sheets are not aligned to
the nominal 341 px cells, so a fixed cell can contain a slice of the neighbouring
figure and squeeze the real sprite. `cut-rows` projects the sheet into six horizontal
bands first, then splits each band on empty columns; this also keeps detached muzzle
flashes attached to their frame.

## 4. Проверка

- Все 36 кадров на месте, нет пустых и дублированных панелей.
- Силуэт не «плывёт» между кадрами; при проблемах перегенерировать лист, а не растягивать отдельные кадры.
- Один и тот же комплект брони во всех кадрах.
- Мужской и женский листы одного tier'а совпадают по масштабу и baseline.
- Тяжёлая броня читается тяжелее средней, средняя — защищённее лёгкой, но все три остаются одним персонажем.
- Проверить `prefers-reduced-motion` не нужно: это статичные кадры, анимацию проигрывает клиент.
