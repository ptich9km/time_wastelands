# Боссы v0.7: анимированные атласы

Дополнение к `06-battle-art-prompts.md`. Здесь только боссы, которых уже
использует игра:

- `rat_elder` — Матёрый крыс;
- `spore_priest` — Споровый жрец;
- `rust_hulk` — Ржавый громила;
- `bandit_leader` — Главарь банды;
- `spore_titan` — Споровый титан.

`rust_hulk`, `bandit_leader` и `spore_titan` помечены `boss_candidate`.
`rat_elder` и `spore_priest` входят в динамические ростеры шахтных боссов
(`data/dungeons.json`, `mine.boss.mobIds`). Поэтому анимируются все пять.

## 1. Контракт ассета

| Параметр | Значение |
|---|---|
| Исходник | один PNG 2048×2048 на босса |
| Сетка | 6 колонок × 6 строк |
| Ячейка | 341×341 px |
| Рантайм-кадр | 192×192 px |
| Фон | плоская маджента `#FF00FF`, без пола и теней |
| Направление | все кадры лицом вправо, клиент зеркалит |
| Масштаб | задаётся в рантайме, не в нарезке |
| Прозрачность | получается резкой `sprite_tools.py`, не «альфой» модели |

6 строк = 6 клипов по 6 кадров:

| Строка | Клип | Назначение |
|---|---|---|
| 1 | `idle` | дыхание/покачивание, циклично |
| 2 | `walk` | тяжёлый шаг/ползком/переваливание, циклично |
| 3 | `attack` | базовая атака: удар, укус, выстрел |
| 4 | `special` | сигнатурная способность: slam, spore cloud, warcry, screech |
| 5 | `phase` | переход во вторую фазу/ярость |
| 6 | `death` | падение/оседание, последний кадр низкий |

Правила:

- ровно одна фигура в кадре;
- никаких миньонов, второй крысы, второго бандита или фоновых силуэтов;
- никаких тонких проводов, цепочек, игл, волосяных трещин и тонких стволов;
- оружие и посохи — толстые, читаемые на 192×192;
- никаких надписей, цифр, рамок, сетки, крови, расчленёнки, дыма на весь кадр;
- все кадры одного босса — один и тот же силуэт, костюм и масштаб.

## 2. Общий блок промта

Вставлять в начало каждого промта. В конце добавить строки `BOSS`, `ATTACK`,
`SPECIAL`, `PHASE`, `DEATH` из таблицы ниже.

```text
ROLE/PURPOSE: production animation atlas for a browser game boss. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet.

SUBJECT: one boss creature shown in 36 animation frames. The same creature, same silhouette, same costume, same gear and same scale in every frame. Exactly one figure per panel, no minions, no second character, no background characters.

ART DIRECTION: gritty post-apocalyptic 2D game sprite, chunky readable silhouette, clean cel shading, limited palette, three-quarter top-down view about 30 degrees, light from the upper-left. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33, bone #d4c9b8. Thick outline, broad shapes, no fine detail.

GAME-SCALE READ: every frame is cut down to 192x192 px. The figure must read at that size. Minimum detail width at source: 20 px. No thin straps, no wires, no separate fingers, no thin gun barrels, no hair strands, no tiny pouches, no micro bolts, no hairline cracks.

BACKGROUND: flat solid magenta #FF00FF chroma key in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame.

LOCKS: identical scale, identical light direction, identical outline weight, identical costume and silhouette across all 36 panels; exactly one figure per panel; no duplicates; nothing touches a neighboring panel.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, extra objects, duplicated panels, extra creatures, gore, blood, smoke covering the whole panel, shell casings, UI, frames.

LAYOUT: ONE 2048x2048 PNG. Strict 6 columns x 6 rows. Cell size 341x341 px. Panel centers: x = 171, 512, 853, 1195, 1536, 1877; same y values. Keep every figure inside a 300x300 px box around its center, leaving at least 20 px of clean magenta on all sides. The boss faces right in every frame; the engine mirrors it for left-facing movement. No rotation of the whole sheet. Reading order left to right, then top to bottom:

ROW 1 - IDLE, 6-frame breathing loop: 1 neutral stance; 2 inhale, shoulders/chest rise; 3 weight shifts slightly; 4 hold; 5 exhale, shoulders/chest lower; 6 settle back to neutral.
ROW 2 - WALK, 6-frame heavy locomotion loop: 1 contact step; 2 weight down; 3 passing pose; 4 opposite contact step; 5 weight down; 6 passing pose. The boss is heavy; the body lags behind the step.
ROW 3 - ATTACK, 6-frame basic attack: 1 windup; 2 full windup; 3 strike or fire; 4 impact/recoil; 5 recover; 6 return to neutral.
ROW 4 - SPECIAL, 6-frame signature ability: 1 charge; 2 full charge; 3 release; 4 peak effect; 5 recovery; 6 neutral. The effect is broad and chunky, not a thin particle stream.
ROW 5 - PHASE, 6-frame phase transition/roar: 1 brace; 2 tense; 3 roar or burst; 4 peak transformation; 5 settle into the new stance; 6 ready.
ROW 6 - DEATH, 6-frame collapse: 1 hit reaction; 2 lose balance; 3 fall; 4 hit the ground; 5 body settles; 6 final low pose. No gore, no blood, no detached limbs.

BOSS: <replace with the boss description>
ATTACK: <replace with the basic attack>
SPECIAL: <replace with the signature ability>
PHASE: <replace with the phase transition>
DEATH: <replace with the death collapse>

No extra row, no extra column, no text anywhere on the sheet.
```

## 3. Строки для каждого босса

### 3.1 `rat_elder`

```text
BOSS: a calf-sized matriarch rat, the pack leader. Matted brown-grey fur, bare scarred back, huge yellow incisors, ragged ears, thick front claws, bone and wire trophies tied into the fur, one milky eye. Heavy low body, long thick tail. No extra rats, no swarm.
ATTACK: lunge forward and bite with the huge incisors, front claws spread, body low and coiled.
SPECIAL: rear up and unleash a plague screech, mouth wide, green spittle, fur bristling, tail whipping; the sound is shown as broad jagged rings, not thin lines.
PHASE: enraged, eyes glow sickly green, scars light up, fur spikes rise, body lowers for a charge.
DEATH: collapse sideways, limbs slack, tail curled, final frame low and still.
```

### 3.2 `spore_priest`

```text
BOSS: a tall hooded former human, now a servant of the Rot. Layered rotten robes, wide mushroom crown growing from the hood, thick gnarled staff with a broad capped mushroom head, green glow under the hood, bony hands. The staff must be thick and chunky, never a thin stick.
ATTACK: overhead staff smash, both hands on the thick shaft, body rotated forward.
SPECIAL: raise the staff and call a broad green spore cloud around the hands and staff head; chunky mushroom-shaped clouds, no thin particle stream.
PHASE: the crown bursts into a wider cap, robes split, a green core glows in the chest, the staff head splits open; still the same humanoid silhouette.
DEATH: fold inward, robes collapse, the staff falls, final frame a low heap with a faint green glow.
```

### 3.3 `rust_hulk`

```text
BOSS: a massive spore mutant wrapped in rusted steel plates. Huge shoulders, one oversized arm, exposed ribs, small sunken head, thick metal slabs bolted into the back and arms, rust streaks and spore vents. Slow, heavy, top-heavy silhouette. No thin wires or chains.
ATTACK: wide hooking punch with the oversized arm, body twisted, steel plates shifting.
SPECIAL: overhead double-fist slam into the ground, broad shockwave ring and cracked ground, dust and spores bursting outward.
PHASE: metal plates crack and shift, red eyes ignite, spore vents open, the hulk hunches into a rage stance.
DEATH: fall forward like a collapsing wall, one arm forward, final frame low among the plates.
```

### 3.4 `bandit_leader`

```text
BOSS: a broad human warlord, head of the bandits. Heavy steel chest plate, thick fur collar, one oversized shoulder pad, scarred face, dark red sash, wide belt, thick boots. Holds a broad chunky carbine in both hands. No thin rifle, no scope, no tiny details.
ATTACK: shoulder the broad carbine, aim, fire with a wide orange muzzle flash, recoil, recover.
SPECIAL: raise the carbine overhead and roar a warcry, wide stance, red face, chest out, fur collar shaking; no second character.
PHASE: enraged, tear open the collar, red glow in the eyes, weapon gripped low, body hunched forward.
DEATH: drop the carbine, stagger back, fall, final frame low on one knee and then flat.
```

### 3.5 `spore_titan`

```text
BOSS: a giant spore mutant the size of a small building. Massive torso, thick arms, short heavy legs, a wide cap-like head fused with metal scrap, rusted plates embedded in the chest and shoulders, green spore vents, tiny glowing eyes. Titan silhouette, top-heavy, slow. No thin pipes or wires.
ATTACK: huge overhead fist or stomp, body weight behind it, ground cracking under the impact.
SPECIAL: stomp and release a broad spore burst, green cloud and jagged ground cracks, both arms spread wide.
PHASE: chest plates crack open, a green core is exposed, spore vents flare, eyes turn red, the titan rises to full height.
DEATH: topple like a tower, arms first, final frame a low collapsed mass with a faint green glow.
```

## 4. Нарезка

Пример для одного босса. Имена генерируются из клипов, чтобы не писать 36
имён вручную.

```bash
boss=rust_hulk
clips=(idle walk attack special phase death)
names=""
for clip in "${clips[@]}"; do
  for n in 1 2 3 4 5 6; do
    names+="${boss}_${clip}_${n},"
  done
done

python3 art_extraction/tools/sprite_tools.py cut-grid "import/boss_${boss}.png" \
  --out "client/assets/bosses/${boss}" --cols 6 --rows 6 \
  --canvas-w 192 --canvas-h 192 --figure-h 176 --feet-y 188 \
  --names "${names%,}"
```

Повторить для `rat_elder`, `spore_priest`, `bandit_leader`, `spore_titan`.
Проверять контактным листом и в реальном 192×192:

```bash
python3 art_extraction/tools/sprite_tools.py sheet \
  client/assets/bosses/rust_hulk/*.png \
  --out client/assets/bosses/rust_hulk/_contact.png
```

Если кадры «плывут» по масштабу, перегенерировать лист. Не растягивать
отдельные кадры: это ломает походку и анимацию атаки.

## 5. Чего не делать

- Не просить «босса в стиле Dark Souls» — модель уйдёт в иллюстрацию.
- Не просить несколько боссов на одном листе: 36 кадров одного босса уже
  перегружают сетку.
- Не добавлять миньонов и второй силуэт: один кадр — одна фигура.
- Не делать золотые/элитные листы покадрово: для анимированных боссов
  используется фильтр в рантайме, см. `specs/spec-14-boss-animation.txt`.
- Не рисовать кровь и расчленение: проект обходится без gore.
- Не использовать тонкие посохи, провода, цепи и тонкие стволы.
