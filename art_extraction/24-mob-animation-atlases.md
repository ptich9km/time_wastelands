# Мобы 9–25: анимированные атласы

Дополнение к `05-kimi-atlas-prompts.md`, `19-boss-animation-atlas.md` и
`22-robot-race.md`.

В v0.12 добавлены 18 мобов уровней 9–25. Своей графики у них нет: каждый
рисуется чужим спрайтом через `spriteId` (`bandit_veteran` — как
`bandit_brute`, `spore_god` — как `spore_titan` и так далее). Этот документ
закрывает дыру: по одному анимационному листу на моба.

Статус: все 18 листов сгенерированы и подключены. Одиннадцать обычных мобов
лежат в `client/assets/mobs/<id>/` через `mob-sprites.js`, семь боссовых — в
`client/assets/bosses/<id>/` через `boss-sprites.js`. Четыре боссовых листа
(`robot_titan`, `robot_annihilator`, `spore_leviathan`, `spore_god`) пришли
ландшафтными 2752×1536, а не 2048×2048; сетка всё равно 6×6, ячейка 458×256,
и нарезка сделана `cut-grid` по этой сетке.

Что уже анимировано и сюда не входит:

- 5 боссов (`rat_elder`, `spore_priest`, `rust_hulk`, `bandit_leader`,
  `spore_titan`) — `client/assets/bosses/<id>/`, контракт `19`;
- 6 роботов (`robot_arduino` … `robot_integral`) — `client/assets/mobs/<id>/`,
  контракт `22` §7.

## 1. Контракт ассета

| Параметр | Обычный моб | Боссовый моб |
|---|---|---|
| Кто | 11 мобов без `boss_candidate` | 7 мобов с `boss_candidate` |
| Исходник | один PNG 2048×2048 | один PNG 2048×2048 |
| Сетка | 4×4, ячейка 512 px | 6×6, ячейка 341 px |
| Панелей | 16: 15 кадров + 1 пустая | 36: 35 кадров + 1 пустая |
| Клипы | idle 4, walk 4, attack 4, death 3 | idle 6, walk 6, attack 6, special 6, phase 6, death 5 |
| Рантайм | 48×48 PNG | 192×192 PNG |
| Куда режется | `client/assets/mobs/<id>/` | `client/assets/bosses/<id>/` |
| Имена | `<id>_<clip>_<n>.png` | `<id>_<clip>_<n>.png` |
| Фон | плоская маджента `#FF00FF` | плоская маджента `#FF00FF` |
| Направление | лицом вправо, клиент зеркалит | лицом вправо, клиент зеркалит |
| Золото/элита | фильтр в рантайме, не генерируются | фильтр в рантайме, не генерируются |

Последняя панель листа (низ-право) всегда остаётся пустой маджентой: туда
попадает водяной знак Qwen. Поэтому кадров 15 из 16 и 35 из 36, а не полный
комплект.

Список листов:

| # | id | Формат | Семейство |
|---|---|---|---|
| 1 | `bandit_veteran` | 4×4 | бандиты |
| 2 | `bandit_marksman` | 4×4 | бандиты |
| 3 | `spore_horror` | 4×4 | споры |
| 4 | `spore_reaper` | 4×4 | споры |
| 5 | `spore_colossus` | 4×4 | споры |
| 6 | `dire_wolf` | 4×4 | звери |
| 7 | `mutant_wolf` | 4×4 | звери |
| 8 | `bear_alpha` | 4×4 | звери |
| 9 | `dire_alpha` | 4×4 | звери |
| 10 | `robot_guardian` | 4×4 | роботы |
| 11 | `robot_war_machine` | 4×4 | роботы |
| 12 | `bandit_warlord` | 6×6 | бандиты, боссовый |
| 13 | `bandit_overlord` | 6×6 | бандиты, боссовый |
| 14 | `bandit_apex` | 6×6 | бандиты, боссовый |
| 15 | `robot_titan` | 6×6 | роботы, боссовый |
| 16 | `robot_annihilator` | 6×6 | роботы, боссовый |
| 17 | `spore_leviathan` | 6×6 | споры, боссовый |
| 18 | `spore_god` | 6×6 | споры, боссовый |

## 2. Правила Qwen (обязательные)

Собрано из `01-pipeline.md`, `03-pitfalls.md` и уже принятых листов `21`–`23`.

1. **Только компактный блок.** Qwen3.7-Plus отклоняет весь файл как слишком
   длинный. Отправлять один блок из раздела 3/4/5, без заголовков документа и
   без общего раздела.
2. **Один лист — один субъект.** Не просить двух мобов на одном листе: 15–35
   кадров одного существа уже загружают сетку.
3. **4×4 и 6×6 работают.** Модель держит ровную сетку при точной раскладке и
   явных центрах панелей (проверено на роботах и боссах). Просьбы «полоса из
   N кадров» без сетки ломаются. Но сетку всё равно проверять до резки:
   `sprite_tools.py layout` и `preflight`, а не «на глаз».
4. **Пустая панель под водяной знак.** Последняя панель листа — чистая
   маджента без фигуры. Иначе лейбл Qwen попадёт на кадр смерти.
5. **Запрещённые слова:** `SIDE VIEW`, `lean`, `character sheet`,
   `side by side`, `full body`, `quadruped`, `game creature sprite`. Они
   ломают позу: зверь «встаёт», персонаж превращается в жердь.
6. **Цвета называть по частям:** `welded steel chest plate`, `orange rag at
   the belt`, `charcoal fur`, а не `wearing armor` или `armored`.
7. **Никаких эффектов на листе.** Луч, вспышка, облако спор, дым — рисует
   клиент (`hex-render.js`). На листе только поза и корпус; исключение —
   широкий силуэт удара в кадре attack, но без лучей и частиц.
8. **Толщина детали.** Минимум 24 px на исходном листе для 48×48 и 20 px для
   192×192. Никаких тонких проводов, цепочек, игл, волосяных трещин, тонких
   стволов и микро-болтов.
9. **Звери.** Для волков и медведя не писать `quadruped`, `full body`,
   `standing`. В каждом кадре явно описывать лапы: какая впереди, где вес.
   Для смерти — `sinks down`, `legs buckle`, `body settles low`, а не
   `lying` (иначе модель ставит зверя на ноги).
10. **Один силуэт на все кадры.** Та же палитра, тот же масштаб, тот же свет
    сверху-слева, та же толщина контура. Кадры не растягивать вручную:
    расхождение масштаба лечится перегенерацией листа.
11. **Пробный лист.** Первые три листа — проверка контракта: `robot_guardian`
    (формат), `bandit_veteran` (двуногий), `dire_wolf` (самый рискованный,
    зверь). Если поехала сетка или масштаб — правится промт, а не нарезка.

## 3. Обычные мобы — 11 листов 4×4

Каждый блок самодостаточен: его можно отправлять в Qwen как есть.

### 3.1. `bandit_veteran`

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One bandit veteran, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin straps, no wires, no hairline cracks, no micro bolts.

MOB: a broad scarred human bandit veteran. Welded scrap chest plate of overlapping steel slabs, one oversized riveted shoulder pad, thick leather gauntlets, dark red rag at the belt, heavy boots. Holds one thick rusty pipe wrench in the right hand. Weathered face, stubble, old scar across the brow.

ROW 1 IDLE: 4-frame loop. 1 neutral stance, wrench held low; 2 shoulders rise, chest breathes; 3 weight shifts to the left leg; 4 settle back to neutral.
ROW 2 WALK: 4-frame loop. 1 left foot contact, body tilted forward; 2 weight down, knee bends; 3 right foot contact; 4 passing pose. Heavy, top-heavy gait.
ROW 3 ATTACK: 4-frame sequence. 1 wrench raised overhead; 2 full windup, body coiled; 3 wide downward swing; 4 recoil and return to guard.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, wrench slips; 2 knees buckle; 3 body collapses low, final frame still. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second bandit, no duplicated frames, no text, no numbers, no UI.
```

### 3.2. `bandit_marksman`

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One bandit marksman, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin straps, no wires, no thin rifle barrel, no hairline cracks.

MOB: a wiry but broad-shouldered human bandit marksman. Layered ragged cloth hood and a thick patched ghillie mantle, wide dark goggles, fingerless gloves, brass cartridges in a broad belt pouch. Holds one long heavy rifle with a thick fat scope and a wide wooden stock; the barrel is short and thick, not a needle.

ROW 1 IDLE: 4-frame loop. 1 rifle held low across the body; 2 slight crouch, head scans; 3 shoulders shift; 4 return to neutral.
ROW 2 WALK: 4-frame loop. 1 left foot contact; 2 weight down, knees soft; 3 right foot contact; 4 passing pose. Careful, quiet, half-crouched step.
ROW 3 ATTACK: 4-frame sequence. 1 rifle shouldered, cheek to the stock; 2 steady aim, body still; 3 shot fired, wide orange muzzle flash and hard recoil; 4 recover to aim.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, rifle drops; 2 stagger and fall to one knee; 3 collapsed low, final frame still. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second bandit, no beam, no tracer line, no text, no numbers, no UI.
```

### 3.3. `spore_horror`

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One spore horror, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin tendrils, no wires, no hairline cracks.

MOB: a swollen hunched humanoid mutant of the Rot. Heavy asymmetric torso, torn leathery skin in olive and brown, broad mushroom growths on the back and one shoulder, one thick oversized arm ending in a wide blunt fist, small sunken head with wide milky eyes. The body must stay chunky and readable, never a thin skeleton.

ROW 1 IDLE: 4-frame loop. 1 hunched stance, arms hanging; 2 chest swells, growths pulse; 3 slight sway to the side; 4 return to neutral.
ROW 2 WALK: 4-frame loop. 1 left foot drags forward; 2 weight down, body lurches; 3 right foot drags forward; 4 passing pose. Slow, uneven, heavy.
ROW 3 ATTACK: 4-frame sequence. 1 oversized arm pulled back; 2 full windup, body twisted; 3 wide overhead double-fist smash; 4 heavy recover to the hunch.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, growths burst open flat; 2 body folds; 3 collapsed low heap, final frame still. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second mutant, no spore cloud drawn on the sheet, no gore, no text, no numbers, no UI.
```

### 3.4. `spore_reaper`

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One spore reaper, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin wires, no hairline cracks, no thin staff.

MOB: a tall gaunt hooded humanoid servant of the Rot. Deep ragged hood, long layered rotten robes with wide sleeves, bony hands, long thick arms, green glow deep inside the hood. Carries one heavy reaper scythe: a thick gnarled stalk shaft and a broad chunky curved blade. The blade must be wide, never a thin wire.

ROW 1 IDLE: 4-frame loop. 1 scythe butt on the ground, both hands on the shaft; 2 robes settle, hood tilts; 3 weight shifts; 4 return to neutral.
ROW 2 WALK: 4-frame loop. 1 left foot glides forward under the robe; 2 weight down; 3 right foot glides forward; 4 passing pose. Slow, gliding, heavy.
ROW 3 ATTACK: 4-frame sequence. 1 scythe drawn back and up; 2 full windup, body rotated; 3 wide horizontal sweep; 4 recover to guard.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, hood falls back; 2 robes collapse inward; 3 low heap with the scythe dropped flat, final frame still. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second reaper, no green particle stream, no blood, no text, no numbers, no UI.
```

### 3.5. `spore_colossus`

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One spore colossus, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin pipes, no wires, no hairline cracks.

MOB: a squat, extremely broad mutant built like a block. Huge square torso of packed muscle and stone-like growths, two thick short legs, massive shoulders, a small head sunk under a wide flat mushroom cap, thick fungal plates riveted into the chest. Slow and top-heavy; the silhouette is wider than tall.

ROW 1 IDLE: 4-frame loop. 1 planted stance; 2 chest rises, plates shift; 3 weight rocks to one side; 4 settle to neutral.
ROW 2 WALK: 4-frame loop. 1 left foot stamps down; 2 whole body sinks; 3 right foot stamps down; 4 passing pose. Each step shakes the body.
ROW 3 ATTACK: 4-frame sequence. 1 both fists raised; 2 full windup, body arched back; 3 double-fist ground slam; 4 slow recover.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, plates crack flat; 2 legs give way; 3 low collapsed mass, final frame still. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second mutant, no shockwave ring, no dust cloud, no text, no numbers, no UI.
```

### 3.6. `dire_wolf`

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One dire wolf, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. The animal faces right in every frame. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin legs, no hair strands, no thin claws, no micro spikes.

MOB: a large feral wasteland wolf. Charcoal-grey fur, broad heavy head, thick neck, heavy shoulders, thick bone spurs along the spine, one torn ear, sickly green glowing eyes, thick low tail. Chunky and scarred; clearly bigger and meaner than an ordinary wolf.

ROW 1 IDLE: 4-frame loop. 1 all four paws planted, legs slightly bent; 2 chest breathes, ears twitch; 3 tail shifts, head turns slightly; 4 return to neutral.
ROW 2 WALK: 4-frame loop. 1 front-left paw forward, rear-right paw back; 2 weight down on the front paws; 3 front-right paw forward, rear-left back; 4 passing pose with all four paws under the body.
ROW 3 ATTACK: 4-frame sequence. 1 crouched low on all four paws; 2 push-off, body stretched forward; 3 jaws clamped on the target, front paws braced; 4 recover to the crouch.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, head snaps aside; 2 legs buckle under the body; 3 body sinks down flat against the ground, final frame still. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second wolf, no pack, no blood, no drool strings, no text, no numbers, no UI.
```

### 3.7. `mutant_wolf`

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One mutant wolf, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. The animal faces right in every frame. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin legs, no hair strands, no thin claws.

MOB: a diseased mutant wolf. Patchy brown-grey fur over swollen pale lumps, thick bone plates fused along the shoulders and spine, one blind milky eye, a wide jaw with broken teeth, heavy low body, thick short tail. The lumps and plates must be broad shapes, not warts.

ROW 1 IDLE: 4-frame loop. 1 all four paws planted, legs slightly bent; 2 ribs heave, lumps pulse; 3 head lowers, tail twitches; 4 return to neutral.
ROW 2 WALK: 4-frame loop. 1 front-left paw forward, rear-right paw back; 2 weight down, body sags; 3 front-right paw forward, rear-left back; 4 passing pose with all four paws under the body.
ROW 3 ATTACK: 4-frame sequence. 1 head lowered, shoulders hunched; 2 charge push-off; 3 wide bite with the head twisted; 4 recover to a hunched stance.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, one foreleg slips; 2 body rolls onto its side; 3 body settles low, final frame still. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second wolf, no gore, no blood, no text, no numbers, no UI.
```

### 3.8. `bear_alpha`

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One alpha bear, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. The animal faces right in every frame. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin legs, no hair strands, no thin claws.

MOB: a massive scarred alpha bear. Dark brown shaggy fur, a thick ragged mane around the neck, broad humped shoulders, a heavy blunt muzzle, short thick claws, deep old scars across the face and flank. Bone plates grow along the spine. The body is wide and heavy, not a slim bear.

ROW 1 IDLE: 4-frame loop. 1 all four paws planted, legs slightly bent; 2 shoulders rise, mane shifts; 3 head swings low; 4 return to neutral.
ROW 2 WALK: 4-frame loop. 1 front-left paw forward, rear-right paw back; 2 weight down, whole body sinks; 3 front-right paw forward, rear-left back; 4 passing pose with all four paws under the body. Slow, rolling gait.
ROW 3 ATTACK: 4-frame sequence. 1 weight shifted back, arm raised; 2 full windup; 3 wide paw swipe with the whole body behind it; 4 heavy recover.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, head thrown back; 2 forelegs buckle; 3 body sinks down flat, final frame still. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second bear, no cubs, no blood, no text, no numbers, no UI.
```

### 3.9. `dire_alpha`

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One dire alpha wolf, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. The animal faces right in every frame. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin legs, no hair strands, no thin claws.

MOB: the pack leader, a huge old wasteland wolf. Dark iron-grey fur with a thick mane over the shoulders, broad skull, one chipped ear, heavy bone horns curving back from the temples, thick bone spurs along the spine, scarred muzzle, burning amber eyes. Noticeably larger and heavier than an ordinary dire wolf.

ROW 1 IDLE: 4-frame loop. 1 all four paws planted, legs slightly bent, head high; 2 mane bristles, chest rises; 3 head turns slightly, tail sways; 4 return to neutral.
ROW 2 WALK: 4-frame loop. 1 front-left paw forward, rear-right paw back; 2 weight down; 3 front-right paw forward, rear-left back; 4 passing pose with all four paws under the body. Deliberate, heavy, dominant gait.
ROW 3 ATTACK: 4-frame sequence. 1 crouched, head low; 2 explosive push-off; 3 wide bite with the head shaken; 4 recover to the crouch.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, one horn chips flat; 2 legs buckle; 3 body sinks down flat, final frame still. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second wolf, no pack, no blood, no text, no numbers, no UI.
```

### 3.10. `robot_guardian`

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One heavy guardian robot, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin wires, no thin antennas, no hairline legs, no micro bolts.

MOB: a reinforced robot built on the Integral chassis. Wide beige-grey box body, green CRT screen face, thick top handle, two broad tank tracks, a large slab shield bolted to the left arm, a short thick cannon on the right arm, riveted rusted corners, warning-orange stripe on the chest. Heavier and more armored than the base Integral.

ROW 1 IDLE: 4-frame loop. 1 neutral stop; 2 body settles, CRT flickers; 3 shield shifts; 4 return to neutral.
ROW 2 WALK: 4-frame loop. 1 left track contact; 2 body lurches down; 3 right track contact; 4 passing pose. Slow and heavy.
ROW 3 ATTACK: 4-frame sequence. 1 shield raised, cannon drawn back; 2 full brace; 3 wide shield bash with a short cannon flash; 4 recover to guard.
ROW 4 DEATH: first 3 panels only. 1 short-circuit jolt, screen glitches; 2 tilts sideways, tracks stop; 3 collapsed low heap, screen dark. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second robot, no beam, no explosion, no text, no numbers, no UI.
```

### 3.11. `robot_war_machine`

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One war machine robot, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin wires, no thin antennas, no hairline legs, no micro bolts.

MOB: an up-armored Integral chassis converted into a war machine. Wide box body, dark steel plating over the beige case, red screen face, two thick arm cannons with wide muzzles, a rack of fat stubby rockets on the right shoulder, heavy track guards, warning stripes. Broad and brutal, no delicate parts.

ROW 1 IDLE: 4-frame loop. 1 neutral brace; 2 body hums, screen pulses; 3 shoulder rack shifts; 4 return to neutral.
ROW 2 WALK: 4-frame loop. 1 left track contact; 2 body lurches down; 3 right track contact; 4 passing pose. Heavy and unstable under the weapon load.
ROW 3 ATTACK: 4-frame sequence. 1 both cannons raised; 2 full brace, muzzles glow; 3 double close-range blast with wide muzzle flashes; 4 recoil and recover.
ROW 4 DEATH: first 3 panels only. 1 short-circuit jolt, screen cracks flat; 2 tilts and drops the shoulder rack; 3 collapsed low heap, smoke-free, screen dark. Panel 4 of this row (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second robot, no rockets flying, no beams, no text, no numbers, no UI.
```

## 4. Боссовые мобы — 7 листов 6×6

Контракт тот же, что у пяти боссов из `19-boss-animation-atlas.md`: 36 панелей,
клипы idle/walk/attack/special/phase/death. Здесь последняя панель отдана под
водяной знак, поэтому у смерти 5 кадров, а не 6.

### 4.1. `bandit_warlord`

```text
ONE 2048x2048 animation atlas, strict 6x6 grid, 341px cells, 36 panels. One bandit warlord, 35 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 192x192, chunky readable shapes, thick dark contour, no thin straps, no wires, no hairline cracks, no micro bolts.

MOB: a broad human warlord ruling the bandits. Heavy welded steel chest plate, thick fur collar, one oversized spiked shoulder pad, a tall iron back-totem with a torn red banner, wide belt, heavy boots, scarred bald head. Carries a big thick machine gun with a broad drum magazine. No thin rifle parts.

ROW 1 IDLE: 6-frame loop. 1 planted stance; 2 chest rises; 3 banner sways; 4 weight shifts; 5 shadow of the banner moves; 6 settle to neutral.
ROW 2 WALK: 6-frame loop. 1 left foot contact; 2 weight down; 3 passing pose; 4 right foot contact; 5 weight down; 6 passing pose. Heavy, dominant gait.
ROW 3 ATTACK: 6-frame sequence. 1 weapon raised; 2 full windup; 3 wide burst with orange muzzle flash; 4 recoil; 5 recover; 6 return to neutral.
ROW 4 SPECIAL: 6-frame signature warcry. 1 brace; 2 chest expands; 3 head thrown back in a roar; 4 banner snaps wide; 5 settle; 6 neutral. No sound rings drawn.
ROW 5 PHASE: 6-frame enrage. 1 tense; 2 collar tears open; 3 red glow builds in the eyes; 4 banner burns as a flat shape; 5 hunched new stance; 6 ready.
ROW 6 DEATH: first 5 panels only. 1 hit reaction; 2 weapon drops; 3 stagger back; 4 fall to one knee; 5 flat on the ground, final frame low. Panel 6 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second bandit, no smoke clouds, no text, no numbers, no UI.
```

### 4.2. `bandit_overlord`

```text
ONE 2048x2048 animation atlas, strict 6x6 grid, 341px cells, 36 panels. One bandit overlord, 35 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 192x192, chunky readable shapes, thick dark contour, no thin straps, no wires, no hairline cracks.

MOB: a towering bandit overlord in a scrap exoskeleton. Heavy exo-frame of thick bars around the arms and back, a wide plated chest, a long tattered coat, a belt crowned with fat spent cartridges, a brutal horned helmet. Holds a heavy long carbine with a wide box magazine in both hands. Broad, armored, top-heavy.

ROW 1 IDLE: 6-frame loop. 1 planted wide stance; 2 exo-frame pistons shift; 3 coat sways; 4 chest rises; 5 weight shifts; 6 settle to neutral.
ROW 2 WALK: 6-frame loop. 1 left foot contact; 2 weight down, pistons compress; 3 passing pose; 4 right foot contact; 5 weight down; 6 passing pose. Slow, mechanical, heavy.
ROW 3 ATTACK: 6-frame sequence. 1 carbine shouldered; 2 aim; 3 burst with wide muzzle flash; 4 recoil; 5 recover; 6 return to aim.
ROW 4 SPECIAL: 6-frame suppressing barrage. 1 brace; 2 carbine raised high; 3 both hands wide, muzzle flash; 4 recoil; 5 settle; 6 neutral. No tracers drawn.
ROW 5 PHASE: 6-frame overdrive. 1 tense; 2 exo-frame plates split; 3 core glow builds; 4 coat whips back; 5 new low stance; 6 ready.
ROW 6 DEATH: first 5 panels only. 1 hit reaction; 2 carbine drops; 3 exo-frame buckles; 4 falls to one knee; 5 flat on the ground, final frame low. Panel 6 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second bandit, no explosions, no text, no numbers, no UI.
```

### 4.3. `bandit_apex`

```text
ONE 2048x2048 animation atlas, strict 6x6 grid, 341px cells, 36 panels. One bandit apex, 35 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 192x192, chunky readable shapes, thick dark contour, no thin straps, no wires, no hairline cracks.

MOB: the apex of the bandit line, a human in salvaged power armor. Bulky segmented armor with wide shoulder blocks, a narrow glowing visor in a blunt helmet, thick gauntlets, a heavy power backpack with two broad vents, a broad energy rifle with a fat emitter block. Every plate is thick; no exposed thin cables.

ROW 1 IDLE: 6-frame loop. 1 planted stance; 2 servos settle; 3 visor pulse; 4 weight shifts; 5 vents flutter; 6 settle to neutral.
ROW 2 WALK: 6-frame loop. 1 left foot contact; 2 weight down, knee servo compresses; 3 passing pose; 4 right foot contact; 5 weight down; 6 passing pose. Deliberate, armored stride.
ROW 3 ATTACK: 6-frame sequence. 1 rifle raised; 2 charge glow in the emitter; 3 wide energy blast with a broad muzzle flare; 4 recoil; 5 recover; 6 return to aim. Do NOT draw the beam itself.
ROW 4 SPECIAL: 6-frame shock stomp. 1 brace; 2 knee raised; 3 stomp down; 4 wide ground crack and dust burst as flat chunky shapes; 5 recover; 6 neutral.
ROW 5 PHASE: 6-frame armor purge. 1 tense; 2 outer plates split; 3 vents flare; 4 visor burns brighter; 5 slimmer fast stance; 6 ready.
ROW 6 DEATH: first 5 panels only. 1 hit reaction; 2 rifle drops; 3 armor buckles; 4 falls to one knee; 5 flat on the ground, final frame low. Panel 6 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second human, no beam, no explosion cloud, no text, no numbers, no UI.
```

### 4.4. `robot_titan`

```text
ONE 2048x2048 animation atlas, strict 6x6 grid, 341px cells, 36 panels. One titan robot, 35 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 192x192, chunky readable shapes, thick dark contour, no thin wires, no thin antennas, no hairline legs.

MOB: a titan built on the Integral chassis, the size of a small building. Tall armored tower body, a wide CRT screen face, two long thick arm cannons, heavy layered shoulder plates, a broad tank chassis with wide treads, rusted rivets, warning stripes on the chest. Massive, blocky, slow.

ROW 1 IDLE: 6-frame loop. 1 neutral tower stance; 2 body hums, screen pulses; 3 shoulder plates shift; 4 weight rocks; 5 vents flutter; 6 settle to neutral.
ROW 2 WALK: 6-frame loop. 1 left tread contact; 2 chassis sinks; 3 passing pose; 4 right tread contact; 5 chassis sinks; 6 passing pose. Every step is heavy.
ROW 3 ATTACK: 6-frame sequence. 1 both cannons raised; 2 brace; 3 twin blast with wide muzzle flashes; 4 recoil; 5 recover; 6 neutral. Do NOT draw beams.
ROW 4 SPECIAL: 6-frame missile volley. 1 shoulder rack opens; 2 raise; 3 rack fires, flat chunky smoke puffs; 4 recoil; 5 settle; 6 neutral. No flying rockets.
ROW 5 PHASE: 6-frame core exposure. 1 tense; 2 chest plates split; 3 exposed reactor glows; 4 vents flare; 5 new aggressive stance; 6 ready.
ROW 6 DEATH: first 5 panels only. 1 hit reaction, screen cracks; 2 tilt; 3 chassis collapses; 4 totter and drop; 5 flat broken heap, final frame low. Panel 6 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second robot, no beams, no flying missiles, no text, no numbers, no UI.
```

### 4.5. `robot_annihilator`

```text
ONE 2048x2048 animation atlas, strict 6x6 grid, 341px cells, 36 panels. One annihilator robot, 35 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 192x192, chunky readable shapes, thick dark contour, no thin wires, no thin antennas, no hairline legs.

MOB: a four-legged artillery robot. Low wide armored body on four thick jointed legs, a rotating turret with one enormous cannon, a glowing reactor core in the chest, broad armor plates, rusted warning stripes, two stubby sensor horns. Clearly a tracked fire platform, not a humanoid.

ROW 1 IDLE: 6-frame loop. 1 planted on four legs; 2 turret scans; 3 body settles; 4 legs adjust; 5 core pulses; 6 neutral.
ROW 2 WALK: 6-frame loop. 1 front-left leg lifts; 2 front-left plants, body sinks; 3 rear-right leg lifts; 4 rear-right plants; 5 opposite pair lifts; 6 passing pose. Stable and mechanical.
ROW 3 ATTACK: 6-frame sequence. 1 turret aligns; 2 charge glow in the barrel; 3 wide blast with a broad muzzle flare; 4 heavy recoil, legs braced; 5 recover; 6 return to aim. Do NOT draw the projectile.
ROW 4 SPECIAL: 6-frame artillery lock. 1 brace low; 2 turret raised; 3 full charge; 4 release with a broad flash; 5 vent burst; 6 neutral.
ROW 5 PHASE: 6-frame overload. 1 tense; 2 armor plates peel back; 3 reactor core exposed; 4 vents flare; 5 lower aggressive stance; 6 ready.
ROW 6 DEATH: first 5 panels only. 1 hit reaction; 2 one leg folds; 3 body tilts; 4 crashes down; 5 low broken heap, final frame still. Panel 6 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second robot, no beam, no projectile, no text, no numbers, no UI.
```

### 4.6. `spore_leviathan`

```text
ONE 2048x2048 animation atlas, strict 6x6 grid, 341px cells, 36 panels. One spore leviathan, 35 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 192x192, chunky readable shapes, thick dark contour, no thin tendrils, no wires, no hairline cracks.

MOB: a hulking amphibious spore leviathan. Massive bloated torso, thick short legs, a wide toothy mouth in the chest, four thick tentacle arms with blunt ends, layered fungal plates along the back, broad vents between the plates. Every tentacle is thick; nothing thin or stringy.

ROW 1 IDLE: 6-frame loop. 1 planted; 2 chest mouth opens slightly; 3 vents pulse; 4 weight shifts; 5 tentacles shift; 6 neutral.
ROW 2 WALK: 6-frame loop. 1 left foot contact; 2 weight down; 3 passing pose; 4 right foot contact; 5 weight down; 6 passing pose. Slow, rolling, heavy.
ROW 3 ATTACK: 6-frame sequence. 1 tentacles drawn back; 2 full windup; 3 wide double-tentacle smash; 4 impact recoil; 5 recover; 6 neutral.
ROW 4 SPECIAL: 6-frame spore burst. 1 brace; 2 back plates open; 3 broad chunky spore cloud around the shoulders; 4 cloud peak as flat mushroom shapes; 5 dissipate; 6 neutral. No thin particles.
ROW 5 PHASE: 6-frame shell split. 1 tense; 2 back plates crack; 3 green core glows; 4 vents flare wide; 5 new hunched stance; 6 ready.
ROW 6 DEATH: first 5 panels only. 1 hit reaction; 2 tentacles droop; 3 body folds; 4 sinks down; 5 low collapsed mass, final frame still. Panel 6 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second leviathan, no blood, no text, no numbers, no UI.
```

### 4.7. `spore_god`

```text
ONE 2048x2048 animation atlas, strict 6x6 grid, 341px cells, 36 panels. One spore god, 35 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 192x192, chunky readable shapes, thick dark contour, no thin tendrils, no wires, no hairline cracks.

MOB: the final colossus of the Rot. Enormous humanoid mass, four thick arms, a wide crown of mushroom caps around a sunken head, layered fungal plates fused into the chest, a glowing green core visible between the plates, thick short legs. Wider than tall at the shoulders, absolutely top-heavy.

ROW 1 IDLE: 6-frame loop. 1 planted; 2 crown caps pulse; 3 core glows; 4 arms shift; 5 weight rocks; 6 neutral.
ROW 2 WALK: 6-frame loop. 1 left foot contact; 2 weight down; 3 passing pose; 4 right foot contact; 5 weight down; 6 passing pose. The whole mass lags behind each step.
ROW 3 ATTACK: 6-frame sequence. 1 two arms drawn back; 2 full windup; 3 wide double smash; 4 impact recoil; 5 recover; 6 neutral.
ROW 4 SPECIAL: 6-frame spore storm. 1 brace; 2 crown opens; 3 broad chunky spore cloud across the shoulders; 4 peak as flat mushroom shapes; 5 sink; 6 neutral. No thin particles.
ROW 5 PHASE: 6-frame ascension. 1 tense; 2 chest plates split; 3 core flares; 4 crown expands; 5 full height stance; 6 ready.
ROW 6 DEATH: first 5 panels only. 1 hit reaction; 2 arms drop; 3 body folds; 4 sinks to the ground; 5 low collapsed mass with a faint glow, final frame still. Panel 6 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second monster, no minions, no gore, no text, no numbers, no UI.
```

## 5. Запасные новые виды (не подключены к данным)

Это будущая раса, а не текущий контент: в `data/mobs.json` таких id нет, спавна
и лута у них тоже нет. Промты лежат здесь, чтобы не изобретать их заново.
Подключать только вместе с данными и спавном — иначе арт мёртвый.

### 5.1. `rad_slug` — радиационный слизень

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One radiation slug, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin antennae, no hairline cracks.

MOB: a huge pale slug bloated with radiation. Thick segmented body of sickly grey-green flesh, broad glowing yellow nodules along the back, two stubby eye stalks, a wide drooling mouth, thick slime folds. The body is one heavy continuous mass, not a thin worm.

ROW 1 IDLE: 4-frame loop. 1 resting low; 2 body swells; 3 nodules pulse; 4 settle.
ROW 2 WALK: 4-frame loop. 1 front body stretches forward; 2 ripple passes down the body; 3 rear body pulls up; 4 compact pose. A crawling ripple, no legs.
ROW 3 ATTACK: 4-frame sequence. 1 body coils back; 2 mouth widens; 3 lunge with a wide bite; 4 pull back.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, body deflates; 2 sags flat; 3 low puddle-like mass, final frame still. Panel 4 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second slug, no acid spray, no text, no numbers, no UI.
```

### 5.2. `tunnel_worm` — тоннельный червь

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One tunnel worm, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin bristles, no hairline cracks.

MOB: a thick blind tunnel worm. Heavy segmented body in wet grey-brown rings, a wide circular mouth ringed with blunt teeth, a pale armored head plate, short blunt side spikes. All body rings are broad; the worm is as thick as a man's torso.

ROW 1 IDLE: 4-frame loop. 1 body arched up; 2 head sways; 3 rings flex; 4 settle.
ROW 2 WALK: 4-frame loop. 1 head pushes forward; 2 body rings compress; 3 rear rings pull up; 4 compact pose. No legs, only peristaltic motion.
ROW 3 ATTACK: 4-frame sequence. 1 head rears back; 2 mouth ring opens wide; 3 lunge forward; 4 withdraw.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, head drops; 2 body coils; 3 limp low coil, final frame still. Panel 4 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second worm, no dirt spray, no text, no numbers, no UI.
```

### 5.3. `scrap_drone` — дрон-падальщик

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One scrap drone, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin wires, no thin rotor blades, no hairline antennas.

MOB: a flying scavenger drone welded from scrap. Rounded box body of mismatched plates, one big ducted fan in a thick ring on top, a wide camera lens face, two stubby grab arms, a fat battery pack underneath, warning-orange patches. The fan duct is a thick ring, not a thin propeller.

ROW 1 IDLE: 4-frame loop. 1 hovering; 2 body bobs up; 3 tilts slightly; 4 settles. Fan ring stays one thick shape.
ROW 2 WALK: 4-frame loop. 1 tilt forward; 2 drift forward; 3 tilt back; 4 level hover. No legs.
ROW 3 ATTACK: 4-frame sequence. 1 grab arms spread; 2 dive; 3 grab strike; 4 pull back up.
ROW 4 DEATH: first 3 panels only. 1 hit reaction, sparks; 2 tilts hard; 3 drops low, final frame still. Panel 4 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second drone, no motion blur lines, no text, no numbers, no UI.
```

### 5.4. `hive_matriarch` — матка улья (боссовый формат)

```text
ONE 2048x2048 animation atlas, strict 6x6 grid, 341px cells, 36 panels. One hive matriarch, 35 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 192x192, chunky readable shapes, thick dark contour, no thin bristles, no hairline legs.

MOB: a giant insect queen. Bloated segmented abdomen, thick chitin plates in dark rust and bone, six heavy jointed legs, a wide armored thorax, a blunt horned head with four glowing eyes, two thick blade arms. Massive and heavy; no spindly insect limbs.

ROW 1 IDLE: 6-frame loop. 1 planted on six legs; 2 abdomen pulses; 3 plates shift; 4 head sways; 5 legs adjust; 6 neutral.
ROW 2 WALK: 6-frame loop. 1 front-left leg lifts; 2 plants, body sinks; 3 middle-right leg lifts; 4 plants; 5 rear pair lifts; 6 passing pose. Heavy, deliberate scuttle.
ROW 3 ATTACK: 6-frame sequence. 1 blade arms raised; 2 full windup; 3 wide double slash; 4 impact recoil; 5 recover; 6 neutral.
ROW 4 SPECIAL: 6-frame brood call. 1 brace; 2 abdomen lifts; 3 vents open; 4 broad chunky pulse; 5 settle; 6 neutral. No swarm drawn.
ROW 5 PHASE: 6-frame carapace split. 1 tense; 2 plates crack; 3 inner glow; 4 new aggressive stance; 5 plates settle; 6 ready.
ROW 6 DEATH: first 5 panels only. 1 hit reaction; 2 legs curl; 3 body tips; 4 crashes down; 5 low heap, final frame still. Panel 6 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No swarm, no second insect, no gore, no text, no numbers, no UI.
```

### 5.5. `ghoul_stalker` — гуль-сталкер

```text
ONE 2048x2048 animation atlas, strict 4x4 grid, 512px cells, 16 panels. One ghoul stalker, 15 animation frames plus ONE empty flat-magenta reserve panel in the bottom-right. Flat magenta #FF00FF background, no text, no watermark, no floor, no ground, no cast shadow, no scenery, no grid lines. Same silhouette, same palette, same scale, same light from upper-left in every frame. Faces right. Runtime frame 48x48, chunky readable shapes, thick dark contour, no thin limbs, no hair strands, no hairline cracks.

MOB: a gaunt hunched ghoul. Tight grey-brown skin over heavy bones, long thick arms hanging past the knees, a bent spine, a wide jaw with blunt teeth, glowing pale eyes, torn rags at the waist. Bony but chunky, never a stick figure.

ROW 1 IDLE: 4-frame loop. 1 hunched stance; 2 shoulders twitch; 3 head snaps to one side; 4 settle.
ROW 2 WALK: 4-frame loop. 1 left foot reaches forward; 2 weight down, body lurches; 3 right foot reaches forward; 4 passing pose. Uneven, twitchy gait.
ROW 3 ATTACK: 4-frame sequence. 1 arm drawn back; 2 full windup; 3 wide clawing swipe; 4 recover.
ROW 4 DEATH: first 3 panels only. 1 hit reaction; 2 knees buckle; 3 collapses low, final frame still. Panel 4 (bottom-right of the whole sheet) MUST be empty flat magenta for the Qwen watermark.

No second ghoul, no blood, no text, no numbers, no UI.
```

## 6. Нарезка

### 6.1. Обычные мобы, 4×4

```bash
mob=bandit_veteran
names=""
for clip in idle walk attack; do
  for n in 1 2 3 4; do names+="${mob}_${clip}_${n},"; done
done
for n in 1 2 3; do names+="${mob}_death_${n},"; done

python3 art_extraction/tools/sprite_tools.py cut-grid "import/atlas_mob_${mob}.png" \
  --out "client/assets/mobs/${mob}" --cols 4 --rows 4 \
  --canvas-w 48 --canvas-h 48 --figure-h 44 --feet-y 46 \
  --names "${names%,}"
```

### 6.2. Боссовые мобы, 6×6

```bash
boss=spore_god
clips=(idle walk attack special phase death)
counts=(6 6 6 6 6 5)
names=""
for i in "${!clips[@]}"; do
  clip=${clips[$i]}
  for ((n=1; n<=${counts[$i]}; n++)); do names+="${boss}_${clip}_${n},"; done
done

python3 art_extraction/tools/sprite_tools.py cut-grid "import/boss_${boss}.png" \
  --out "client/assets/bosses/${boss}" --cols 6 --rows 6 \
  --canvas-w 192 --canvas-h 192 --figure-h 176 --feet-y 188 \
  --names "${names%,}"
```

### 6.3. Статичная иконка для списка участников

`mobIcon()` в `client/js/icons.js` и статичная ветка `hex-render.js` читают
`/assets/mobs/<id>.png`. После нарезки скопировать первый кадр idle:

```bash
cp "client/assets/mobs/${mob}/${mob}_idle_1.png" "client/assets/mobs/${mob}.png"
cp "client/assets/bosses/${boss}/${boss}_idle_1.png" "client/assets/mobs/${boss}.png"
```

Золотой и элитный варианты для списка — из этой иконки:

```bash
python3 art_extraction/tools/gold_variant.py \
  --dir client/assets/mobs --only "${mob},${boss}" --force
```

Анимационные кадры золотыми/элитными **не** генерируются: в бою вариант
рисуется CSS-фильтром, как у боссов (`specs/spec-14-boss-animation.txt`).

### 6.4. Проверка

```bash
python3 art_extraction/tools/sprite_tools.py sheet \
  "client/assets/mobs/${mob}"/*.png \
  --out "client/assets/mobs/${mob}/_contact.png"
```

Смотреть контактный лист в реальном 48×48 и 192×192, а не на зуме. Масштаб
кадров не должен «дышать» между клипами; если поехал — перегенерировать лист.

## 7. Проводка в коде

Без этого шага арт не оживёт: `hex-render.js` сейчас знает только `bossArt()`
и `robotArt()`.

1. `client/js/battle/mob-sprites.js` — манифест
   `{ [mobId]: { dir, scale, clips } }` по образцу `robot-sprites.js`.
   Сначала пустой реестр; записи добавляются по мере появления листов, чтобы
   отсутствующий кадр не превращал токен в битую картинку.
2. `hex-render.js` — третья ветка: `mobArt(p.refId)`. Искать строго по
   `p.refId`, а не по `p.spriteId`, иначе высокоуровневый моб останется на
   чужом спрайте. Статичный `<id>.png` остаётся fallback.
3. `battle-map.js` — триггер `attack`/`death` по свежим логам, как у роботов.
4. `data/mobs.json` — убрать `spriteId` у тех мобов, чей лист уже принят;
   до этого поле должно оставаться, иначе иконка списка станет пустой.
5. Тест `tests/client-mob-sprites.test.js`: манифест ↔ `mobs.json` ↔ наличие
   всех файлов кадров и совпадение числа кадров с клипами.
6. Обновить `AGENTS.md`, `docs/STATE.md` и журнал.

Порядок безопасный: код с пустым реестром не меняет текущее поведение, а
каждый новый лист подключается одной записью в манифест.

## 8. Приёмка

1. Сетка ровная: 4×4 или 6×6, ни одной фигуры через границу панели.
2. Последняя панель — чистая маджента, водяной знак Qwen только там.
3. Силуэт, палитра и масштаб одинаковы во всех кадрах одного листа.
4. В реальном размере (48×48 / 192×192) читаются поза, оружие и удар.
5. Нет магенты внутри фигуры после нарезки.
6. Нет тонких проводов, цепочек, игл и волосяных трещин.
7. Нет текста, цифр, рамок, пола, тени и эффектов (лучи/облака рисует клиент).
8. Кадр смерти последним кадром действительно низкий, зверь не «стоит».
9. Контактный лист проверен, файлы кадров на месте, иконка списка совпадает с
   первым кадром idle.
10. Подключение проверено в живом бою на реальном фоне.
