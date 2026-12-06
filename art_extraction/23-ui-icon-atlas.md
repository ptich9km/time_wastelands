# UI icon atlas: атака, роли/профессии, фракции

> **Qwen3.7-Plus:** полный промт + весь документ не влезают в лимит модели
> (`Unable to prepare a prompt within the model limit`). Не отправлять файл
> целиком. Для Qwen использовать только компактный блок `Qwen compact prompt`
> в конце документа.
>
> **Внимание:** файл `import/23-ui-icon-atlas.png` сейчас содержит 6×6 лист из
> `25-panel-icon-atlas.md`, а не этот 4×4 набор. Для повторной нарезки этого
> документа нужен исходный 4×4 PNG; не запускать команду ниже на текущем файле.

Дополнение к `05-kimi-atlas-prompts.md` и `21-guild-leaders.md`.
Один атлас для компактных UI-иконок: атака, медик, наёмник, инженер, псионик,
корсар, майнер (кружок «Смелость и отвага»), четыре территориальные фракции,
остальные кружки и резервный `help`.

В этом листе только заказанные шесть ролевых иконок. Профессии `stalker`,
`trader`, `scavenger` пока остаются на emoji-фоллбэках и в этот атлас не
входят.

## 1. Контракт ассета

| Параметр | Значение |
|---|---|
| Исходник | один PNG 2048×2048 |
| Сетка | 4 колонки × 4 строки |
| Ячейка | 512×512 px |
| Рантайм | 32×32 px |
| Фон | плоская маджента `#FF00FF` |
| Стиль | плотная пиксельная/цел-шейдинг иконка, толстый контур |
| Прозрачность | резка `sprite_tools.py cut-grid` |

Порядок панелей:

| # | id | Что изображаем |
|---|---|---|
| 1 | `attack` | два скрещённых меча, широкие клинки |
| 2 | `profession_medic` | шприц и костыль |
| 3 | `profession_mercenary` | доспех и щит |
| 4 | `profession_engineer` | один разводной ключ и одна шестерня |
| 5 | `profession_psionik` | мозг |
| 6 | `archetype_corsair` | прицел на крысе |
| 7 | `faction_free_stalkers` | лопата и кирка: майнерский кружок «Смелость и отвага» |
| 8 | `faction_soviet` | алая пятиконечная звезда с золотым кантом |
| 9 | `faction_usa` | голова орла |
| 10 | `faction_europe` | синий круг с кольцом из 12 золотых звёзд |
| 11 | `faction_china` | красно-золотая голова дракона |
| 12 | `faction_traders_guild` | весы и монета |
| 13 | `faction_assassins_guild` | кинжал в спортивном ромбе |
| 14 | `faction_diy_guild` | скрещённые ключ и молоток |
| 15 | `help` | две широкие руки / щит с ладонью |
| 16 | `reserve` | пустая маджента |

Иконка `archetype_corsair` — не профессия, а роль корсара-стаб-игрока.
Иконка `faction_free_stalkers` — майнерский кружок, она же заменяет прежний
компас.

## 2. Общий блок промта

```text
ROLE/PURPOSE: production UI icon atlas for a grim post-apocalyptic browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet.

SUBJECT: sixteen square UI icons in a strict 4x4 grid, reading order row by row. Icons: crossed swords; medic profession; mercenary profession; engineer profession; psionik profession; corsair role; miner circle; Soviet faction; USA faction; Europe faction; China faction; traders guild; assassins guild; DIY guild; help hand; one empty magenta reserve panel.

ART DIRECTION: chunky readable game icons, thick dark contour, clean cel shading, controlled saturated palette, centered composition, slight top-left light. Palette anchors: soot #1a1614, dust #3a322c, dark contour #0f0c0a, rust #a4472f, warning orange #e08a2e, faded olive #4f7a3f, bone #e2d2b0, dirty canvas #9c7a4e, muted gold #d4a62a, steel #8a96a3, circuit green #3fae86.

COLOR LOCK: each panel must have one clear, saturated accent color. Do not desaturate the whole sheet. Do not use a grey wash or monochrome metal-only treatment. Steel may be grey-blue, but every icon needs a readable color identity: medic = bone white + warm red/orange kit + cyan syringe; mercenary = steel blue + rust shield; engineer = warning orange + steel; psionik = saturated violet-pink brain + cyan arcs; corsair = red crosshair + warm brown rat; miner = ochre + steel; Soviet star = saturated scarlet #c0272d + muted gold rim; USA eagle = steel blue + bone; Europe = deep blue + exactly twelve gold stars; China dragon = saturated crimson + gold; other guilds = their accent colors. Increase saturation rather than darkening. The Soviet star and the China dragon must never be gray or desaturated.

GAME-SCALE READ: every icon is cut down to 32x32 px. It must read at that size. Minimum detail width at source: 14 px. No thin blades, no thin wires, no hairline handles, no micro bolts, no tiny coins, no text, no letters, no numbers.

BACKGROUND: flat solid magenta #FF00FF in every empty area. No floor, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame.

LOCKS: exactly one icon per panel, centered with equal margins, identical outline weight and light direction across all panels; nothing touches a neighbouring panel; no duplicates. Use exactly the number of objects named in each panel: one wrench means one wrench, one gear means one gear. Do not add a second copy of a tool to fill space. Objects inside a panel must be separate and readable; no object may pierce, stab or merge into another.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, flags with text, UI frames, extra objects, gore.
```

## 3. Панели

```text
1 ATTACK: two broad crossed swords forming an X, short thick guards, clean silhouette, muted gold blades with steel edges. Designed to replace the compact attack button icon, not a large illustration.
2 MEDIC: a closed first-aid kit and one thick syringe lying side by side on the same baseline. They are separate objects with a small gap between them, both horizontal/flat, not overlapping. The kit is a broad bone-white/warm-red case with a thick handle and one bold cross plate; the syringe has a short thick needle pointing away from the kit, a wide glass barrel and a chunky plunger. Do not show a crutch. Do not stab, pierce or merge the syringe into the kit. No letters.
3 MERCENARY: a broad chestplate behind a thick round shield. The armor has a simple heavy collar and shoulder plates; the shield has a bold central boss. No insignia, no letters.
4 ENGINEER: exactly ONE thick adjustable wrench and exactly ONE large gear. The single wrench crosses in front of the single gear. The wrench jaw is wide and blocky; the gear teeth are chunky. Do not draw two wrenches, do not draw two gears, do not add a hammer, do not repeat the same tool. No thin tool, no tiny bolts.
5 PSIONIK: a broad human brain silhouette, two thick lobes and a short stem, with two small chunky psychic arcs above it. The brain is the whole object: no head, no skull, no face, no neck. Saturated violet-pink brain with cyan arcs. No text, no thin wires.
6 CORSAIR: a thick crosshair/reticle ring over the broad head silhouette of a rat. The rat has two big round ears, a pointed snout and one visible incisor; the crosshair has four thick ticks. Readable as “corsair rat”, not a realistic animal.
7 MINER / FREE STALKERS: a broad shovel crossed with a short pickaxe, both handles thick and short, blades wide and blocky. This is the mining circle “Смелость и отвага”, not a generic compass.
8 SOVIET: one broad five-pointed star in saturated scarlet red #c0272d with a thick muted-gold rim and dark contour. The star is the whole icon: no gray metal, no desaturated steel, no letters, no flag.
9 USA: a stylized eagle head with a thick beak and a shield-shaped neck base, no letters, no flag.
10 EUROPE: a blue circular roundel with a ring of exactly TWELVE broad muted-gold stars. This is the European Union symbol, NOT a plus sign, NOT a cross, NOT a gear. The stars are equal in size, evenly spaced, and form one clean outer ring; each star is chunky enough to survive 32x32. Do not add stars inside the ring, do not add letters, do not add a flagpole.
11 CHINA: a stylized dragon head with broad horns and a round eye, saturated crimson-red scales and gold horns/whiskers. It must be bright red and gold, NOT gray, NOT steel-blue, no letters, no flag.
12 TRADERS GUILD: balance scales over a thick coin, no letters.
13 ASSASSINS GUILD: a broad dagger inside a diamond-shaped sports badge, no letters.
14 DIY GUILD: a thick wrench crossed with a heavy hammer, no letters.
15 HELP: two broad open hands supporting a small shield, or a shield with a wide palm print; must read as help, not as a medical icon.
16 RESERVE: pure flat magenta #FF00FF, empty panel, no object. Do not draw anything here.
```

## 4. Раскладка и нарезка

```text
LAYOUT: ONE 2048x2048 PNG. Strict 4 columns x 4 rows. Cell size 512x512 px. Panel centers: x = 256, 768, 1280, 1792; y = 256, 768, 1280, 1792. Keep every icon inside a 360x360 px box around its center, leaving at least 70 px of clean magenta on all sides. Icon 1 is top-left, icon 16 is bottom-right and must stay an empty magenta reserve. No extra row, no extra column.
```

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas_ui_icons.png \
  --out import/ui_icons --cols 4 --rows 4 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center \
  --names attack,profession_medic,profession_mercenary,profession_engineer,profession_psionik,archetype_corsair,faction_free_stalkers,faction_soviet,faction_usa,faction_europe,faction_china,faction_traders_guild,faction_assassins_guild,faction_diy_guild,help,reserve
```

Разложить по runtime-каталогам:

```bash
mkdir -p client/assets/icons/ui client/assets/icons/professions client/assets/icons/roles client/assets/icons/factions
cp import/ui_icons/attack.png client/assets/icons/ui/attack.png
cp import/ui_icons/help.png client/assets/icons/ui/help.png
cp import/ui_icons/profession_*.png client/assets/icons/professions/
cp import/ui_icons/archetype_corsair.png client/assets/icons/roles/corsair.png
cp import/ui_icons/faction_*.png client/assets/icons/factions/
```

`reserve.png` не копировать в runtime: это пустая панель для проверки сетки.

## 5. Что уже есть в коде

- Атака использует `client/assets/icons/ui/attack.png` в
  `nearby-panel.js`; SVG-плейсхолдер удалён после нарезки атласа.
- Атлас нарезан из `import/atlas_ui_icons.png` в `import/ui_icons/` и
  разложен в `client/assets/icons/{ui,professions,roles,factions}/`.
- Профессии в `client/js/screens/profession.js` (`PROFESSION_ICONS`):
  `medic`, `mercenary`, `engineer`, `psionik` используют PNG; `stalker`,
  `trader`, `scavenger` пока остаются на emoji-fallback.
- Экран фракций (`client/js/screens/faction.js`) использует PNG для всех
  четырёх фракций и четырёх кружков.
- `nearby-panel.js` использует иконку атаки и, для корсаров, `roles/corsair.png`.
- `faction_free_stalkers` — майнерская иконка (лопата + кирка), а не компас.
- `archetype_corsair` — роль корсара-стаб-игрока, не профессия.
- У всех PNG есть emoji/текстовый fallback через `spriteIcon()`; не
  подключать отсутствующие PNG как единственный источник.

## Qwen compact prompt

Использовать только этот блок для Qwen3.7-Plus, не весь документ.

```text
ONE 2048x2048 PNG, strict 4x4 UI icon sheet, 512px cells, flat magenta #FF00FF background, chunky shapes, thick dark contour, saturated colors, no text, readable at 32x32. Exactly one icon per panel.

1 crossed swords, gold blades, steel edges.
2 medic: closed first-aid kit and one syringe lying side by side, separate, small gap, no crutch, no overlap.
3 mercenary: broad chestplate behind a round shield.
4 engineer: exactly ONE adjustable wrench and exactly ONE gear, no second wrench/gear/hammer.
5 psionik: brain only, no head/skull/face, violet-pink with cyan arcs.
6 corsair: thick crosshair ring over a rat head silhouette.
7 miner: broad shovel crossed with a short pickaxe.
8 Soviet: saturated scarlet #c0272d five-pointed star with gold rim, not gray.
9 USA: stylized eagle head with shield-shaped neck.
10 Europe: blue roundel with exactly 12 broad gold stars in one ring, no plus, no cross, no gear.
11 China: bright crimson-red dragon head with gold horns, not gray.
12 traders guild: balance scales over a coin.
13 assassins guild: broad dagger in a diamond sports badge.
14 DIY guild: thick wrench crossed with a heavy hammer.
15 help: two broad hands supporting a small shield.
16 reserve: empty flat magenta panel.

No duplicates, no extra tools, no thin details, no text, no flags with letters.
```
