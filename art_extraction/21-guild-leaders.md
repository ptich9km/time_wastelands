# Лица руководителей кружков — 16 панелей

Дополнение к `17-quartermaster-portraits.md` и `05-kimi-atlas-prompts.md`.
Один лист 4×4: четыре живых руководителя + одиннадцать запасных лиц + одна
пустая панель под водяной знак Qwen. Рантайм — 128×128.

## 1. Контракт ассета

| Параметр | Значение |
|---|---|
| Исходник | один PNG 2048×2048 |
| Сетка | 4 колонки × 4 строки |
| Ячейка | 512×512 px |
| Рантайм | 128×128 px |
| Фон | плоская маджента `#FF00FF` |
| Ракурс | голова и плечи, три четверти, свет сверху-слева |
| Прозрачность | резка `cut_busts.py` |

**Важно:** Qwen добавляет свой водяной знак в правый нижний угол листа.
Панель 16 обязана быть пустой маджентой. Не ставить туда живое лицо.

## 2. Порядок панелей

| # | id | Кто это |
|---|---|---|
| 1 | `broker` | торговый посредник, Гильдия торговцев |
| 2 | `trail_master` | мастер майнерского искусства, «Смелость и отвага» |
| 3 | `assassin_contact` | инструктор физвоспитания, «Динамо» |
| 4 | `koval` | инженер-руководитель, «Сделай своими руками» |
| 5 | `reserve_caravan_guard` | женщина-охранник каравана |
| 6 | `reserve_surgeon` | полевой хирург |
| 7 | `reserve_spore_hermit` | отшельник, тронутый спорами |
| 8 | `reserve_radio_operator` | радистка |
| 9 | `reserve_scout` | разведчик в капюшоне |
| 10 | `reserve_deserter` | дезертир в потрёпанной форме |
| 11 | `reserve_cultist` | культист Гнили |
| 12 | `reserve_hunter` | охотник в меховой шапке |
| 13 | `reserve_trader_guard` | охранник торгового каравана |
| 14 | `reserve_mechanic` | механик со сварочной маской на лбу |
| 15 | `reserve_medic` | пожилая медсестра-полевичка |
| 16 | — | пустая маджента, буфер под водяной знак Qwen |

## 3. Промт

```text
ROLE/PURPOSE: production portrait atlas for a browser post-apocalyptic game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet.

SUBJECT: fifteen head-and-shoulders NPC portraits in a strict 4x4 grid, reading order row by row, plus one empty magenta reserve panel in the bottom-right cell. Portraits 1-4 are the four guild/circle leaders. Portraits 5-15 are reserve faces for future NPCs. Panel 16 must contain nothing but flat magenta.

ART DIRECTION: gritty post-apocalyptic 2D game portrait, chunky readable silhouettes, clean cel shading, limited but saturated palette, three-quarter view, light from the upper-left. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #a4472f, warning orange #e08a2e, faded olive #4f7a3f, bone #e2d2b0, dirty canvas #9c7a4e, muted gold #d4a62a, steel #8a96a3, spore green #3fae86.

GAME-SCALE READ: portraits are cut down to 128x128 px. Minimum detail width at source: 13 px. No thin glasses, no thin wires, no individual hair strands, no micro bolts, no hairline cracks, no tiny jewelry. Faces, collars, caps, scars and tools must read as broad shapes.

BACKGROUND: flat solid magenta #FF00FF chroma key in every empty area. No floor, no cast shadow, no gradient, no scenery, no grid lines, no mockup frame.

LOCKS: identical framing, identical light direction, identical outline weight across all fifteen portraits; exactly one bust per panel; faces occupy the central 60% of panel height; nothing touches a neighbouring panel. Tools must be held in a visible hand, not pinned to a pocket, chest, belt or shoulder. Keep the tool below the face; the face stays unobstructed. Do not put a portrait in panel 16. The bottom-right panel is a deliberate empty magenta buffer for the generator watermark.

EXCLUDE: text, letters, numbers, labels, captions, insignia, flags, watermarks, signatures, extra objects, duplicated panels, small details, narrow details.
```

## 4. Панели

```text
1 TRADE BROKER: shrewd middle-aged trader, broad fur-collared canvas coat, large round goggles with very thick frames pushed up on the forehead, heavy leather ledger tucked under one arm, rings on thick fingers, thin knowing smile, dusty brown and brass palette.
2 MINING-ART MASTER: weathered mining mentor, broad flat cap with a chunky lamp mount, thick dust scarf around the neck, heavy canvas jacket with wide seams, soot on the cheek, calm hard face, ochre and rust palette. He grips a short thick pickaxe in one visible hand at chest height; the pickaxe is not hanging from a pocket, belt or chest badge.
3 PHYSICAL-EDUCATION INSTRUCTOR: broad-shouldered sports instructor, dark blue tracksuit with wide white chest stripes, thick whistle on a broad cord, short cropped hair, boxer's nose, a faded «Динамо»-style sports emblem without letters, hard but cheerful face, blue and bone palette.
4 ENGINEER CIRCLE LEADER: Koval-like master engineer, bald crown, thick grey beard, heavy soot-stained leather apron over an olive work shirt, broad shoulders, grease smudge on the forehead, warm brown and steel palette. He grips one large wrench in a visible hand below the face; the wrench is not resting on the shoulder and not hanging from a pocket.
5 CARAVAN GUARD WOMAN: broad headwrap over head and neck, thick scar over the brow, wide padded coat under layered leather lamellar plates, calm suspicious eyes, ochre and steel palette.
6 FIELD SURGEON: thick round goggles pushed up on the forehead, cloth mask hanging around the neck, stained pale apron over a grey coat, tired eyes, bone and rust palette.
7 SPORE HERMIT: wide dark hood, big chunky mushroom growth on one shoulder, gaunt face with broad spore-green skin patches, patched heavy cloak, olive and sickly green palette.
8 RADIO OPERATOR: short curly dark hair, thick padded headphones hanging around the neck, grease smudge on the nose, patched olive jumpsuit with wide seam plates, warm olive and brass palette.
9 RESERVE SCOUT: deep hood, broad dark scarf over the lower face, one large round goggle lens, short worn leather cape, narrow cautious eyes, grey-green palette.
10 RESERVE DESERTER: torn military cap, heavy stubble, one bandaged cheek, patched field jacket with a missing shoulder strap, exhausted angry eyes, faded olive and rust palette.
11 RESERVE CULTIST: broad hood with a thick rope belt, bone charms as large chunky shapes, spore-green markings on the chin, calm fanatical stare, dirty bone and green palette.
12 RESERVE HUNTER: thick fur hat with ear flaps, wide grey beard, heavy canvas coat with a broad fur collar, weathered squint, brown and bone palette.
13 RESERVE TRADER GUARD: thick leather cap, broad scarf, heavy quilted vest with wide seams, one large metal shoulder plate, watchful eyes, rust and canvas palette.
14 RESERVE MECHANIC: welding mask pushed up on the forehead, short singed hair, soot on the cheeks, heavy leather apron with wide straps, one thick glove on the shoulder, steel and warning-orange palette.
15 RESERVE MEDIC: older field nurse, broad headscarf, thick knitted shawl, canvas satchel strap across the chest, kind tired face, bone and faded red palette.
16 EMPTY: pure flat magenta #FF00FF, no object, no face, no text. This panel is deliberately empty for the Qwen watermark.
```

## 5. Раскладка и нарезка

```text
LAYOUT: ONE 2048x2048 PNG. Strict 4 columns x 4 rows. Cell size 512x512 px. Panel centers: x = 256, 768, 1280, 1792; y = 256, 768, 1280, 1792. Keep every bust inside a 340x430 px box around its center, leaving at least 70 px of clean magenta on the left and right and at least 40 px above and below. Portrait 1 is top-left, portrait 15 is row 4 column 3, panel 16 is bottom-right and must be empty. No extra row, no extra column, no rotation of the whole sheet.
```

`cut-grid` здесь не подходит: генератор рисует голову и длинную грудь.
Используется `cut_busts.py`; 16-я панель не нарезается.

```bash
python3 art_extraction/tools/cut_busts.py import/atlas_guild_leaders.png \
  --out import/guild_leaders --cols 4 --rows 4 \
  --names broker,trail_master,assassin_contact,koval,reserve_caravan_guard,reserve_surgeon,reserve_spore_hermit,reserve_radio_operator,reserve_scout,reserve_deserter,reserve_cultist,reserve_hunter,reserve_trader_guard,reserve_mechanic,reserve_medic
```

После проверки контактного листа четыре живых файла копируются в рантайм:

```bash
cp import/guild_leaders/broker.png client/assets/npcs/broker.png
cp import/guild_leaders/trail_master.png client/assets/npcs/trail_master.png
cp import/guild_leaders/assassin_contact.png client/assets/npcs/assassin_contact.png
cp import/guild_leaders/koval.png client/assets/npcs/koval.png
```

Одиннадцать `reserve_*.png` остаются в `import/guild_leaders/` и переезжают в
`client/assets/npcs/` только когда появится их NPC.

## 6. Связь с данными

- `broker` — `traders_guild`, Заря;
- `trail_master` — `free_stalkers`, Сосновый пост;
- `assassin_contact` — `assassins_guild` («Динамо»), Заря;
- `koval` — `diy_guild`, Заря.

После появления PNG путь задаётся в `data/npcs.json` через `portrait`.
Не перезаписывать живой `koval.png`, пока новый портрет не проверен в 128×128.

## 7. Qwen compact prompt

Для Qwen3.7-Plus использовать только этот короткий блок, не весь документ.

```text
ONE 2048x2048 portrait atlas, strict 4x4 grid, 512px cells. Head-and-shoulders busts, three-quarter view, light upper-left, chunky readable shapes, flat magenta #FF00FF background, no text, no watermark, no scenery. Cut to 128x128.

Tools must be held in a visible hand, never pinned to a pocket, chest, belt or shoulder. Keep tools below the face. Panel 16 is deliberately empty flat magenta to absorb the Qwen watermark; do not put a portrait there.

1 broker: middle-aged trader, fur-collared coat, thick round goggles on forehead, leather ledger under one arm.
2 mining master: flat cap with lamp, dust scarf, ochre jacket, holding a short thick pickaxe in one hand, not on a pocket.
3 sports instructor: blue tracksuit with white stripes, thick whistle cord, boxer nose, faded diamond sports badge without letters.
4 engineer leader: bald, grey beard, leather apron, holding one large wrench in one hand, not on shoulder or pocket.
5 caravan guard woman: headwrap, brow scar, padded coat under leather lamellar plates.
6 field surgeon: goggles on forehead, cloth mask around neck, stained pale apron, tired eyes.
7 spore hermit: dark hood, big mushroom growth on one shoulder, gaunt face with green spore patches.
8 radio operator: short curly dark hair, padded headphones around neck, patched olive jumpsuit.
9 scout: deep hood, dark scarf over lower face, one large round goggle, worn leather cape.
10 deserter: torn military cap, heavy stubble, bandaged cheek, patched field jacket.
11 cultist: broad hood, chunky bone charms, spore-green chin markings, fanatical stare.
12 hunter: thick fur hat, wide grey beard, fur-collared canvas coat, weathered squint.
13 trader guard: leather cap, broad scarf, quilted vest with metal shoulder plate.
14 mechanic: welding mask pushed up, singed hair, soot cheeks, leather apron.
15 field nurse: older woman, broad headscarf, knitted shawl, canvas satchel strap.
16 empty: pure flat magenta, no face, no object.
```

