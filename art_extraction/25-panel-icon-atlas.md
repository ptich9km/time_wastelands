# Panel icon atlas: навигация, услуги, бой, статы

> **Qwen3.7-Plus:** не отправлять файл целиком — лимит модели. Использовать
> только блок `Qwen compact prompt` в конце документа.

Дополнение к `23-ui-icon-atlas.md`. Тот лист закрывает атаку, профессии и
фракции. Этот — тематические иконки для панелей, кнопок навигации, городских
услуг, боевой панели и характеристик, которые сейчас живут на одних надписях
или emoji.

Фактический исходник: `import/23-ui-icon-atlas.png` (имя файла осталось от
старого листа, содержимое — этот 6×6 набор). Готовые панели: `import/panel_icons/`,
рантайм: `client/assets/icons/ui/`.

## 1. Контракт ассета

| Параметр | Значение |
|---|---|
| Исходник | один PNG 2048×2048 |
| Сетка | 6 колонок × 6 строк |
| Ячейка | 341×341 px |
| Рантайм | 32×32 px |
| Фон | плоская маджента `#FF00FF` |
| Стиль | плотная пиксельная/цел-шейдинг иконка, толстый тёмный контур |
| Прозрачность | резка `sprite_tools.py cut-grid` |

Все 36 панелей заняты. Пустых резервных панелей нет — сетка должна быть
заполнена ровно, без сдвига ряда.

## 2. Порядок панелей

| # | id | Что изображаем |
|---|---|---|
| 1 | `nav_character` | силуэт головы и плеч с воротником и жетоном |
| 2 | `nav_map` | сложенная карта с крупной стрелкой компаса |
| 3 | `nav_quests` | развёрнутый свиток с жирным восклицательным знаком |
| 4 | `nav_perks` | медаль с лавровыми ветвями и звездой |
| 5 | `nav_faction` | потрёпанное знамя на коротком древке |
| 6 | `nav_lobby` | три простых силуэта людей и радиоволны |
| 7 | `nav_feed` | транзисторный радиоприёмник с антенной и листом бумаги |
| 8 | `service_shop` | торговый ящик/прилавок с монетой и биркой без цифр |
| 9 | `service_bank` | тяжёлый сейф с монетным пазом |
| 10 | `service_contracts` | планшет с приколотой бумагой и гильзой |
| 11 | `service_workshop` | наковальня и толстый гаечный ключ |
| 12 | `service_arena` | голова крысы за скрещёнными трубами |
| 13 | `service_missions` | армейская папка со звездой-штампом |
| 14 | `service_hospital` | аптечный ящик с крестом и бутылёк |
| 15 | `service_rest` | спальный мешок и маленький костёр |
| 16 | `service_dungeon` | вход в шахту с лестницей и киркой |
| 17 | `battle_move` | тяжёлый ботинок со стрелкой движения |
| 18 | `stance_stand` | стоящая фигура в полный рост |
| 19 | `stance_crouch` | присевшая фигура с согнутыми коленями |
| 20 | `stance_run` | бегущая фигура с широким шагом |
| 21 | `stance_cover` | фигура за низкой стеной/щитом |
| 22 | `battle_reload` | магазин и круговая стрелка |
| 23 | `battle_aim` | глаз внутри толстого прицела |
| 24 | `battle_throw` | граната с широкой дугой броска |
| 25 | `battle_flare` | ракетница и крупная искра |
| 26 | `battle_ability` | светящаяся рука с пси-дугами |
| 27 | `battle_item` | ампула-стимулятор и бинт |
| 28 | `battle_switch` | две винтовки со стрелками обмена |
| 29 | `battle_endturn` | песочные часы с крупным песком |
| 30 | `battle_flee` | ботинок, выходящий в дверной проём |
| 31 | `battle_tactical` | шахматный конь на клетчатом планшете |
| 32 | `stat_hp` | сердце с крестом/швами |
| 33 | `stat_psi` | глаз со спиралью и пси-дугами |
| 34 | `stat_ap` | толстая молния |
| 35 | `stat_money` | армейский жетон со звездой |
| 36 | `service_caravan` | бронированный грузовик с ящиками |

## 3. Общий блок промта

```text
ROLE/PURPOSE: production UI icon atlas for a grim post-apocalyptic browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet, not a mockup.

SUBJECT: thirty-six square UI icons in a strict 6x6 grid, reading order row by row. Icons: character sheet; world map; quest scroll; perk medal; faction banner; lobby group; radio/chronicle; shop; bank safe; contract board; workshop anvil; arena rat; mission folder; hospital; rest; mine entrance; move boot; stand; crouch; run; cover; reload magazine; aim eye; grenade; flare gun; psi hand; stimulant and bandage; weapon swap; hourglass; flee; tactical chess knight; HP heart; psi eye; AP lightning; army tag; caravan truck.

ART DIRECTION: chunky readable game icons, thick dark contour, clean cel shading, controlled saturated palette, centered composition, slight top-left light. Palette anchors: soot #1a1614, dust #3a322c, dark contour #0f0c0a, rust #a4472f, warning orange #e08a2e, faded olive #4f7a3f, bone #e2d2b0, dirty canvas #9c7a4e, muted gold #d4a62a, steel #8a96a3, circuit green #3fae86, blood red #a83232, psi violet #8a5cff, cyan #55c7d8.

COLOR LOCK: navigation icons = muted gold + bone accents; service icons = rust/orange/olive/steel variety; battle icons = steel + warning orange with one clear accent; HP = blood red, psi = violet/cyan, AP = gold, money = olive/bone dog tag. Every icon needs a readable color identity; never a grey wash or metal-only treatment.

GAME-SCALE READ: every icon is cut down to 32x32 px. It must read at that size. Minimum detail width at source: 14 px. No thin blades, no thin wires, no hairline handles, no micro bolts, no tiny coins, no text, no letters, no numbers, no punctuation.

BACKGROUND: flat solid magenta #FF00FF in every empty area. No floor, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame, no panel borders.

LOCKS: exactly one icon per panel, centered inside a 240x240 px box around the panel center, equal margins, identical outline weight and light direction across all panels; nothing touches a neighbouring panel; no duplicates. Use exactly the objects named in each panel: one grenade means one grenade, one truck means one truck. Do not add a second copy to fill space. No object may pierce, stab or merge into another.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, UI frames, extra objects, gore.
```

## 4. Панели

```text
1 CHARACTER: head-and-shoulders silhouette with a simple high collar and one round dog-tag disc, muted gold and bone, no face detail.
2 MAP: one folded paper map with three broad fold panels and one thick compass arrow, canvas/gold, no tiny roads or text.
3 QUESTS: one partly unrolled scroll with a bold exclamation mark, bone paper and rust wax seal.
4 PERKS: one thick medal on a short ribbon between two broad laurel branches, gold and olive.
5 FACTION: one tattered rectangular banner on a short thick pole, rust cloth with a bold star emblem, no letters.
6 LOBBY: three simple head-and-shoulders silhouettes in a row plus two thick radio arcs, steel and gold.
7 FEED: one chunky transistor radio with a short antenna and one paper sheet beside it, olive/orange, no dial numbers.
8 SHOP: one wide supply crate with a bold coin and a blank price tag, rust/orange/canvas, no numbers.
9 BANK: one heavy square safe with a thick circular handle and a coin slot, steel and gold.
10 CONTRACTS: one clipboard holding a pinned paper sheet, one spent casing beside it, canvas/rust, no writing lines.
11 WORKSHOP: one broad anvil with exactly ONE thick wrench leaning on it, steel and warning orange.
12 ARENA: one rat head silhouette behind two thick crossed pipes, warm brown rat and steel pipes.
13 MISSIONS: one thick military folder with a bold five-pointed star stamp, olive and gold.
14 HOSPITAL: one broad medical case with a thick cross plate and one bottle beside it, bone white, blood red, cyan glass.
15 REST: one rolled bedroll and one small campfire with three chunky flames, canvas and orange.
16 DUNGEON: one square mine entrance with a short ladder and one pickaxe leaning inside, dark stone, steel, ochre.
17 MOVE: one heavy boot silhouette with one thick motion arrow, rust leather and gold arrow.
18 STAND: one simple standing human silhouette with a broad chest and short legs, steel/gold, no weapon.
19 CROUCH: one crouched human silhouette, knees bent, compact and readable, steel/gold.
20 RUN: one running human silhouette with a wide stride and one bent arm, steel/gold.
21 COVER: one human silhouette behind a low thick wall segment, steel figure and bone wall.
22 RELOAD: one thick box magazine with one bold circular arrow around it, steel and warning orange.
23 AIM: one wide eye inside a thick four-tick crosshair, bone eye and gold reticle.
24 THROW: one chunky hand grenade with a broad dotted arc, olive grenade and orange arc.
25 FLARE: one short flare pistol pointing up-right with one large spark, steel and bright orange.
26 ABILITY: one open hand with three thick psi arcs above it, violet hand and cyan arcs.
27 ITEM: one fat stimulant ampoule and one rolled bandage crossing slightly, cyan glass and bone cloth.
28 SWITCH: exactly TWO broad rifles crossed with two short exchange arrows, steel, olive, gold.
29 END TURN: one thick hourglass with a broad sand pile, gold frame and orange sand.
30 FLEE: one boot stepping through a simple doorway with a thick exit arrow, leather and gold.
31 TACTICAL: one chunky chess knight on a small four-square plan board, bone knight and steel/gold board.
32 HP: one broad heart with a thick medical cross and two stitch marks, blood red and bone.
33 PSI: one wide eye with a spiral pupil and three thick psychic arcs, violet and cyan.
34 AP: one very thick lightning bolt, muted gold with orange edge, no thin tips.
35 MONEY: one broad army dog tag with a five-pointed star, olive/bone metal and gold rim.
36 CARAVAN: one armored cargo truck with three visible crates on the back, rust/olive/steel, no wheels thinner than 14 px.
```

## 5. Нарезка и раскладка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/23-ui-icon-atlas.png \
  --out import/panel_icons --cols 6 --rows 6 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center \
  --names nav_character,nav_map,nav_quests,nav_perks,nav_faction,nav_lobby,nav_feed,service_shop,service_bank,service_contracts,service_workshop,service_arena,service_missions,service_hospital,service_rest,service_dungeon,battle_move,stance_stand,stance_crouch,stance_run,stance_cover,battle_reload,battle_aim,battle_throw,battle_flare,battle_ability,battle_item,battle_switch,battle_endturn,battle_flee,battle_tactical,stat_hp,stat_psi,stat_ap,stat_money,service_caravan
```

```bash
mkdir -p client/assets/icons/ui
cp import/panel_icons/*.png client/assets/icons/ui/
```

Использовать `cut-grid`, а не `cut-rows`: панели квадратные и выровнены по
сетке. Если модель сдвинет ряд, перегенерировать лист, а не растягивать
отдельные иконки.

## 6. Куда пойдут иконки

- `character.js`: кнопки «Текущая локация», «Карта мира», «Квесты», «Перки»,
  «Фракции».
- `location.js`: магазин, банк, доска контрактов, мастерская, арена,
  военкомат, госпиталь, отдых, подземелье, караван.
- `battle-map.js`: группы команд, стойки, перезарядка, прицел, граната,
  ракетница, способность, предмет, смена оружия, конец хода, побег, тактика.
- Верхняя панель: хроника/радио, лобби.
- Карточки: ХП, ПСИ, ОД, армейские жетоны.

У всех PNG должен оставаться текстовый/emoji fallback через `spriteIcon()`:
отсутствующий файл не должен ломать экран.

## Qwen compact prompt

Использовать только этот блок для Qwen3.7-Plus, не весь документ.

```text
ONE 2048x2048 PNG, strict 6x6 UI icon sheet, 341px square cells, 36 filled panels. Flat magenta #FF00FF background, chunky readable icons, thick dark contour, cel shading, saturated accents, one icon per panel, centered with equal margins, no text, no letters, no numbers, no shadows, no grid lines, readable at 32x32.

Row 1: character head/shoulders with dog tag; folded map with compass arrow; quest scroll with exclamation; medal with laurel; tattered faction banner; three-person lobby with radio arcs.
Row 2: transistor radio + paper; supply crate + coin + blank tag; heavy safe; clipboard + pinned paper + casing; anvil + ONE wrench; rat head behind crossed pipes.
Row 3: military folder + star; medical case + bottle; bedroll + campfire; mine entrance + ladder + pickaxe; boot + motion arrow; standing figure.
Row 4: crouched figure; running figure; figure behind low wall; magazine + circular arrow; eye in crosshair; grenade + dotted arc.
Row 5: flare pistol + spark; open hand + psi arcs; ampoule + bandage; TWO crossed rifles + swap arrows; hourglass; boot exiting doorway.
Row 6: chess knight on plan board; heart with cross/stitches; eye with spiral and psi arcs; thick lightning bolt; army dog tag with star; armored cargo truck with crates.

Palette: soot, rust, warning orange, olive, bone, canvas, gold, steel, circuit green, blood red, psi violet, cyan. Navigation = gold/bone, services = rust/orange/olive, battle = steel/orange, HP red, psi violet/cyan, AP gold, money olive/bone. No grey wash. No duplicates, no extra objects, no thin details, no text.
```
