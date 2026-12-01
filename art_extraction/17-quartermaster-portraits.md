# Портреты квартирмейстеров и запасных NPC — 8 лиц

Восемь head-and-shoulders портретов одним листом: четыре фракционных квартирмейстера
(сейчас без арта) плюс четыре запасных лица под будущих NPC. Стиль, сетка и нарезка —
как у портретов из `05-kimi-atlas-prompts.md`, §3 и §10.

## Что уже живёт в игре и чего не хватает

| id NPC | Локация | Фракция | Портрет |
|---|---|---|---|
| `soviet_quartermaster` | Заря | СССР | нет файла |
| `usa_quartermaster` | Пепел | США | нет файла |
| `europe_quartermaster` | Ржавый Ключ | Европа | нет файла |
| `china_quartermaster` | Караванная стоянка | Китай | нет файла |

`client/js/icons.js` → `npcPortrait()` берёт `/assets/npcs/<id>.png` автоматически,
если в `data/npcs.json` не задано поле `portrait`. Значит после нарезки достаточно
положить четыре PNG в `client/assets/npcs/` — правки данных не нужны.

## Раскладка листа

Один PNG 2048×2048, строго 4 колонки × 2 ряда.

| Панель | Файл | Кто это |
|---:|---|---|
| 1 | `soviet_quartermaster.png` | советский квартирмейстер, Заря |
| 2 | `usa_quartermaster.png` | американский квартирмейстер, Пепел |
| 3 | `europe_quartermaster.png` | европейская квартирмейстерша, Ржавый Ключ |
| 4 | `china_quartermaster.png` | китайский караванщик-квартирмейстер, Караванная стоянка |
| 5 | `reserve_caravan_guard.png` | запас: женщина-охранник каравана |
| 6 | `reserve_surgeon.png` | запас: полевой хирург |
| 7 | `reserve_spore_hermit.png` | запас: отшельник, тронутый спорами |
| 8 | `reserve_radio_operator.png` | запас: радистка |

Лица не должны повторять уже готовых: Коваль (лысина, седая борода), Вера
(тёмные волосы, оливковый платок), Молчун (шлем с лампой, респиратор), Нищий
(капюшон, кружка), плюс 8 портретов игрока (`client/assets/portraits/`).

## Промт

```text
ROLE/PURPOSE: production sprite-sheet atlas for a browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet.

SUBJECT: eight head-and-shoulders NPC portraits in this exact reading order. Row 1: 1 Soviet quartermaster - heavy-jawed supply sergeant, thick grey moustache, broad scar across the left brow, wide flat-topped fur cap with chunky ear flaps, padded olive telogreika jacket with a wide leather belt and a plain rust-red collar patch, no insignia; 2 American quartermaster - square jaw, thick dark sideburns, wide worn leather flat cap, ochre canvas work jacket over a blue shirt, a thick bandolier of fat brass cartridges across the chest, soot smudge on one cheek; 3 European quartermistress - stern older woman, cropped steel-grey hair, deep scar across the cheek, high wool coat collar turned up, thick brick-red knitted scarf, one broad leather shoulder strap, no glasses; 4 Chinese caravan master - weathered older man, thick wrapped headwrap with a broad knot, layered ochre robe with a wide collar, large bronze medallion on a thick cord, grey moustache. Row 2: 5 caravan guard woman - broad headwrap over the head and neck, thick scar over the brow, wide padded coat under layered leather lamellar plates; 6 field surgeon - thick round goggles pushed up on the forehead, cloth mask hanging around the neck, stained pale apron over a grey coat, tired eyes; 7 spore hermit - wide dark hood, big chunky mushroom growth on one shoulder, gaunt face with broad spore-green skin patches, patched heavy cloak; 8 radio operator woman - short curly dark hair, thick padded headphones hanging around the neck, grease smudge on the nose, patched olive jumpsuit with wide seam plates.

VIEW: head-and-shoulders bust only for every portrait, same three-quarter angle about 30 degrees, same framing and same head size, faces occupy the central 60 percent of each panel height. No full bodies, no hands, no weapons, no props held in front of the face.

ART DIRECTION: gritty post-apocalyptic 2D game asset, chunky readable silhouette, clean cel shading, limited palette, light from upper-left. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Name colors by part: fur cap, padded olive jacket, ochre canvas coat, wool collar, leather lamellar, bronze medallion - never just "clothes". All eight characters must look clearly different from each other and from a helmeted miner, a hooded bandit and a fur-collared trader. No glamour pose, no exaggerated anatomy.

GAME-SCALE READ: portraits are cut down to 128x128 px. Everything must survive that size. Minimum detail width at source: 13 px. No thin glasses, no thin headphone wires, no individual hair strands, no tiny scars, no narrow jewelry, no micro bolts, no hairline cracks. Scarves, collars, caps, moustaches, shoulder plates and the mushroom growth must be broad chunky shapes.

BACKGROUND: flat solid magenta #FF00FF chroma key in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame.

LOCKS: identical scale, identical light direction, identical outline weight across all eight panels; exactly one bust per panel; no duplicates; nothing touches a neighboring panel.

EXCLUDE: text, letters, numbers, labels, captions, insignia, flags, watermarks, signatures, extra objects, duplicated panels, small details, narrow details.

LAYOUT_TAIL: ONE 2048x2048 PNG. Strict 4 columns x 2 rows. Panel centers: x = 256, 768, 1280, 1792; y = 512, 1536. Keep every bust inside a 420x700 px box around its center, leaving at least 46 px of clean magenta on the left and right and at least 162 px above and below. Portrait 1 is top-left, portrait 8 is bottom-right. No extra row, no extra column, no rotation of the whole sheet.
```

## Нарезка

`cut-grid` здесь не подходит: сгенерированные панели — это голова плюс длинная
грудь (аспект ~0.56), а готовые портреты NPC (Коваль, Вера) — голова и плечи
(~1.0). При резке по высоте лица выходят вдвое мельче. `cut_busts.py` обрезает
каждую фигуру до почти квадратного окна от макушки (голова и плечи, грудь
отбрасывается) и только потом вписывает в 128×128.

`preflight --panels 8` на сетке 4×2 тоже честно падает: инструмент видит только
самую широкую полосу (4 фигуры). Сетку проверяем нарезкой и контактным листом.

```bash
py -3 art_extraction\tools\cut_busts.py import\atlas17_npc.png \
  --out import\portraits_reserve --cols 4 --rows 2 \
  --names soviet_quartermaster,usa_quartermaster,europe_quartermistress,china_quartermaster,reserve_caravan_guard,reserve_surgeon,reserve_spore_hermit,reserve_radio_operator
```

Затем четыре живых файла копируются в рантайм:

```powershell
Copy-Item import\portraits_reserve\soviet_quartermaster.png client\assets\npcs\soviet_quartermaster.png
Copy-Item import\portraits_reserve\usa_quartermaster.png client\assets\npcs\usa_quartermaster.png
Copy-Item import\portraits_reserve\europe_quartermistress.png client\assets\npcs\europe_quartermaster.png
Copy-Item import\portraits_reserve\china_quartermaster.png client\assets\npcs\china_quartermaster.png
```

Имя европейской панели в резке — `europe_quartermistress`, чтобы не путать с
гендером; файл в рантайме называется по id NPC: `europe_quartermaster.png`.

Запасные четыре лица остаются в `import/portraits_reserve/` (папка игнорируется
git) и переносятся в `client/assets/npcs/` только когда появится их NPC.
