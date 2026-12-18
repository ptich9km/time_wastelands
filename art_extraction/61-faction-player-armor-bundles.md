# v1.04 фракционные бандлы игрока (Qwen, 5×6, 30 кадров)

Канонический формат фракционной брони: **один лист 2048×2048 на
фракцию × класс брони (light/medium/heavy)**, сетка **5 колонок × 6 рядов**
(30 кадров, по 5 кадров на клип). Проверено на
`atlas_player_soviet_light.png` и `atlas_player_soviet_medium.png` —
оба получились идеально с этим промтом.

## Раскладка

| Ряд | Клип | Кадры |
|---|---|---|
| 1 | `idle` | 5 разных живых поз: стойка с пистолетом у бедра, осмотр пистолета, рука у лица («ковыряет нос»), перенос веса, возврат в стойку |
| 2 | `walk` | 5-кадровый цикл шага с явным чередованием ног (пистолет в кобуре, руки свободны) |
| 3 | `shoot` | 5 кадров: поднять пистолет, прицелиться, выстрел с оранжевой вспышкой, отдача, опустить |
| 4 | `shoot_crouch` | 5 кадров: присед на колено, прицел, выстрел, отдача, опустить из приседа |
| 5 | `melee` | 5 кадров: взять трубу, замах, удар, проводка, **кадр 5 — аптечка в руке** (клип `item`) |
| 6 | `death` | 5 кадров: попадание, падение на колено, подкашиваются ноги, падение, лежащее тело; тело в верхней левой части ячейки, низ-право ячейки — чистая маджента |

Рантайм: `player_{idle,walk,shoot,shoot_crouch,melee,death}_{1..5}.png`
(128×128) + `player_crouch_1..5.png` — копия `player_shoot_crouch_5.png`.
Каталоги: `client/assets/player_<faction>_<tier>/`; выбор —
`playerSpriteDir(gender, armorClass, factionId)`. Фракционные листы
используют фракционные NPC/патрули; сам игрок сохраняет обычные листы
`player_<gender>_<armorClass>` (v1.04fix: привязка скина к
`characters.faction_id` ошибочно переодевала персонажа в броню фракции).
`item` (использование аптечки/расходника) — `FACTION_CLIPS.item =
player_melee_5`; в бою `useItem` пишет `meta.itemUse` → `effects.playerItem`.

## Канонический промт (проверен)

Перед блоком подставить конкретную строку `CHARACTER:`.
Обязательно сохранять в промте блок `BACKGROUND` и запрет теней в `EXCLUDE` —
Qwen иначе рисует тень под ногами и грязную магенту (не `#FF00FF`).

```text
PRODUCTION ANIMATION ATLAS for a browser game. ONE 2048x2048 PNG sheet, strict 5 columns x 6 rows, 30 equal cells (410x341 px), 30 animation frames, no empty cells. BACKGROUND: completely flat, even, pure solid magenta #FF00FF everywhere; absolutely no shadows: no cast shadow, no contact shadow, no shadow under the boots or feet, no pink or dark stain on the ground; the area between and under the boots must be the same flat #FF00FF as the rest of the background. No floor, no ground plane, no scenery, no grid lines, no text, no watermark. Gritty post-apocalyptic 2D game sprite in the same style as the existing wasteland player: chunky readable silhouette, clean cel shading, limited muted palette, slight three-quarter top-down view, light from upper-left, thick dark outline, broad shapes, practical worn gear, not fantasy plate, not sci-fi power armor. ONE SAME CHARACTER in every frame: exact same armor pieces, helmet or cap, colors, boots, belt, pouches; no costume changes. Every figure faces RIGHT, stays inside its cell with padding, same scale and feet baseline. Runtime frame 128x128; minimum detail width 16 px; no thin straps, wires, fingers, long barrels, hair strands, micro bolts. Each cell is a DIFFERENT pose; never repeat the same static silhouette across a row. ROWS top to bottom, 5 frames per row, reading left to right: ROW 1 IDLE, 5 distinct alive poses: 1 relaxed stance, compact pistol held low at the hip; 2 lifts the pistol slightly and checks it; 3 raises the free left hand and picks or scrubs his nose, pistol lowered; 4 shifts weight to the other leg, looks sideways; 5 settles back to neutral, pistol at the hip. Every frame must show a clearly different arm and body pose, not five identical copies. ROW 2 WALK, 5-frame looping walk cycle with strongly alternating legs, compact pistol holstered at the belt and both arms swinging freely: 1 contact, left leg stretched forward, right leg back; 2 weight down on left leg, right knee bent; 3 passing pose, right leg lifted under the body; 4 contact, right leg stretched forward, left leg back; 5 passing pose, left leg lifted to return to frame 1. Boots visibly change position in every frame, legs apart in 1 and 4, never standing still. ROW 3 SHOOT STANDING, 5 frames: 1 raises compact pistol into a two-handed ready stance; 2 aims carefully; 3 fires with a broad orange muzzle flash and recoil; 4 recovers the aim; 5 lowers the pistol. ROW 4 SHOOT CROUCHING, 5 frames: 1 crouches low on one knee with the pistol ready; 2 aims from the crouch; 3 fires from the crouch with a broad orange muzzle flash; 4 recoils and recovers low; 5 lowers the pistol while staying crouched. ROW 5 MELEE AND SPECIAL, 5 frames: 1 grabs a short thick pipe from the belt; 2 full windup with the pipe raised high; 3 wide powerful pipe strike, body rotated forward; 4 follow-through, pipe lowered; 5 holds a compact medkit in the left hand, pipe tucked at the belt. ROW 6 DEATH, 5 frames: 1 hit reaction, body jolts back; 2 staggers down on one knee; 3 knees buckle, falling sideways; 4 body hits the ground; 5 motionless body lying low, final frame still, pipe dropped beside the body; keep the body in the upper-left area of its cell and leave clean magenta in the bottom-right corner of the cell; no gore, no blood. EXCLUDE: text, letters, numbers, labels, captions, signatures, extra objects, duplicates, extra characters, smoke, shell casings, gore, blood, repeated identical standing frames in rows 1 and 2, frozen legs in row 2, weapons other than the same compact pistol and short thick pipe, any shadow under the feet. CHARACTER: <строка фракции/класса>
```

Строки `CHARACTER:`:
- Soviet light/medium/heavy — оливковая ватная куртка / стальной нагрудник с красной звездой / тяжёлая танковая броня.
- USA light/medium/heavy — песочный пыльник со шляпой / тактический жилет и каска со звездой / тяжёлая броня со звездой и синим визором.
- Europe light/medium/heavy — тёмно-синий плащ с циановым шарфом / сине-серый сегментный панцирь / тяжёлая плита с белой полосой и циановым ядром.
- China light/medium/heavy — зелёный халат с соломенной шляпой / зелёный ламелляр с латунью / тяжёлый нефритово-бронзовый ламелляр с золотом.

## Нарезка и чистка

```bash
# 1. Водяной знак Qwen на кадре 30 (row 6, col 5): вырезать ячейку и
#    зачистить clean_watermark.py, вставить обратно (чистый исходник
#    сохранить как import/atlas_player_<faction>_<tier>_clean.png).
# 2. Нарезка (обязательно --despill: маджента может быть тёмной/яркой, а под
#    ногами бывает тень с маджентовым оттенком):
NAMES=""
for clip in idle walk shoot shoot_crouch melee death; do
  for n in 1 2 3 4 5; do
    NAMES+="player_${clip}_${n}"
    [ "$clip$n" != "death5" ] && NAMES+=","
  done
done
python3 art_extraction/tools/sprite_tools.py cut-grid \
  "import/atlas_player_${faction}_${tier}_clean.png" \
  --out "client/assets/player_${faction}_${tier}" \
  --cols 5 --rows 6 --canvas-w 128 --canvas-h 128 \
  --figure-h 112 --feet-y 118 --despill --names "$NAMES"
# 3. Стойка приседа: 5 копий 5-го кадра shoot_crouch.
for n in 1 2 3 4 5; do
  cp "client/assets/player_${faction}_${tier}/player_shoot_crouch_5.png" \
     "client/assets/player_${faction}_${tier}/player_crouch_${n}.png"
done
```

## Готово (все 12)

`client/assets/player_<faction>_<tier>/` — у каждого каталога 35 файлов
(30 кадров 5×6 + 5 копий `player_crouch_*`):

soviet_light, soviet_medium, soviet_heavy, usa_light, usa_medium, usa_heavy,
europe_light, europe_medium, europe_heavy, china_light, china_medium,
china_heavy.

Исходники: `import/atlas_player_<faction>_<tier>.png` (оригиналы человека)
и `import/atlas_player_<faction>_<tier>_clean.png` (чистые версии без
водяного знака на кадре 30). У `china_light` дополнительно убрана
оранжевая вспышка «выстрела» на ряду 5 кадре 3 (удар трубой) — исправлено
в чистом исходнике.

Патрули фракций (`soviet_patrol`, `usa_patrol`, `europe_patrol`,
`china_patrol`) получают `factionId` и `armorClass` по уровню в
`buildMobParticipant`: light < 6, medium 6–11, heavy 12+, поэтому на поле
они рисуются фракционными анимированными листами, а не базовым игроком.
Игрок `factionId` в бой не получает и рисуется обычными листами
`player_<gender>_<armorClass>`.
