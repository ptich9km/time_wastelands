# 30 — Нити/верёвка и недостающие иконки профессий

## Зачем этот лист

Два долга закрываются одним атласом:

1. `thread` и `rope` — временные процедурные 32×32 PNG в
   `client/assets/icons/loot/` (см. `26-backpack-atlas.md`, раздел «Нити и
   верёвка»). Их надо заменить настоящим артом.
2. Иконки профессий есть только у четырёх из семи: `engineer`, `medic`,
   `mercenary`, `psionik` (`23-ui-icon-atlas.md`). `stalker`, `trader`,
   `scavenger` до сих пор на emoji-фоллбэках в
   `client/js/profession-icons.js`.

Пять панелей, одна сетка, один стиль — так набор профессий закрывается
целиком и не расползается по трём разным листам.

## Контракт ассета

| Параметр | Значение |
|---|---|
| Исходник | `import/atlas_textile_professions.png` |
| Сетка | **4×2**, 5 занятых панелей, 3 хвостовые пустые |
| Размер листа | 2048×1024 (ячейка 512×512) |
| Рантайм | 32×32 RGBA (v0.39: `thread`, `rope` перерезаны в 96×96) |
| Фон | плоская маджента `#FF00FF`, без градиента и теней |
| Стиль | тот же, что 23/25/26: плотная цел-шейдинг иконка, толстый тёмный контур, один свет сверху-слева |

Сетка 4×2, а не 4×4: пять панелей в квадратном листе — это одиннадцать
пустых ячеек, модель начинает дорисовывать «что-нибудь» в пустоту. Формат
2048×1024 уже отработан на `27-location-exit-arrows.md`.

Порядок панелей:

| # | id | Что на панели |
|---|---|---|
| 1 | `thread` | катушка с толстой нитью |
| 2 | `rope` | моток верёвки |
| 3 | `stalker` | бинокль + короткий нож |
| 4 | `trader` | мешок с монетой |
| 5 | `scavenger` | лом + скатанный тюк |
| 6–8 | — | пустая маджента |

Панели 6–8 не называются в `--names`: `cut-grid` пропускает хвостовые
безымянные ячейки, а названная пустая ячейка даёт `WARNING` и код возврата 1
(`art_extraction/README.md`).

## Почему именно такие объекты

Профессии уже взяли по два предмета на панель (медик — аптечка + шприц,
инженер — ключ + шестерня, наёмник — броня + щит). Новые продолжают это
правило, иначе иконка выбивается из ряда.

- `stalker`: бинокль + нож. Сапог нельзя — он уже занят `battle_move`
  («ботинок + стрелка»), а голова в капюшоне конфликтует с `nav_character`.
  Бинокль на 32×32 читается силуэтом и не повторяет ни одну панель.
- `trader`: мешок + монета. Весы нельзя — это `faction_traders_guild`
  («весы над монетой»).
- `scavenger`: лом + тюк. Рюкзак нельзя — рюкзаки получили свой атлас
  (`26-backpack-atlas.md`: `duffel_bag`, `canvas_backpack` и т.д.), иконка
  профессии не должна выглядеть как предмет из инвентаря.
- `thread` и `rope` — самое опасное место листа: это по определению тонкие
  вещи. Поэтому в промте нить и верёвка заданы как **толстые жгуты** (не
  меньше 20 px в исходнике), а не как линии. Тонкая нить на 32×32
  превращается в грязь — это прямая ловушка `03-pitfalls.md`.

## Общий блок промта

```text
ROLE/PURPOSE: production game icon atlas for a grim post-apocalyptic browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet, not a mockup.

SUBJECT: five square UI icons in a strict 4x2 grid, reading order row by row. Row 1: one spool of thread, one coiled rope, stalker profession icon. Row 2: trader profession icon, scavenger profession icon, then three empty panels. The sheet is 2048x1024 with 512x512 cells; the last three cells stay empty magenta.

ART DIRECTION: chunky readable game icons, thick dark contour, clean cel shading, controlled saturated palette, centered composition, slight top-left light. Palette anchors: soot #1a1614, dark contour #0f0c0a, rust #a4472f, warning orange #e08a2e, faded olive #4f7a3f, bone #e2d2b0, dirty canvas #9c7a4e, muted gold #d4a62a, steel #8a96a3, hemp #b08b52, blood red #a83232, psi violet #8a5cff.

COLOR LOCK: thread = cream-bone yarn on warm wood; rope = hemp/canvas with darker braid bands; stalker = olive/canvas with steel blade and one amber lens; trader = muted gold, dirty canvas and one copper coin; scavenger = rust crowbar with a dirty canvas bundle. Every icon needs one clear saturated accent. Never a grey wash, never a metal-only treatment.

GAME-SCALE READ: every icon is cut down to 32x32 px, so it must read at that size. Minimum detail width at source: 20 px for every strand, cord and handle — thicker than in a normal icon sheet. No hairline thread, no wire, no thin cord, no micro knots, no thin blades, no tiny bolts, no loose fibres.

BACKGROUND: flat solid magenta #FF00FF in every empty area. No floor, no cast shadow, no gradient, no grid lines, no scenery, no mockup frame, no panel borders.

LOCKS: exactly one icon per panel, centered inside a 360x360 px box around the panel center, equal margins, identical outline weight and light direction across all panels; nothing touches a neighbouring panel; no duplicates. Use exactly the objects named per panel: one spool means one spool, one rope means one rope, one coin means one coin. Do not add a second copy to fill space. Objects inside one panel stay separate with a visible gap; no object may pierce, stab or merge into another. Panels 6, 7 and 8 stay completely empty magenta.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, UI frames, extra objects, gore.
```

## Панели

```text
1 THREAD: exactly ONE fat wooden spool standing upright, wound with THICK cream-bone thread. Three broad, clearly separated strands cross the spool body and one short thick strand hangs loose to the side. The spool is the whole icon: no needle, no thimble, no second spool, no sewing machine. Every strand is at least 20 px thick at source and reads as a rope-like band, not a line.
2 ROPE: exactly ONE thick hemp rope coiled into two stacked loops, a clear three-strand braid shown as broad notches, one short frayed end pointing right. No knots, no noose, no hook, no second coil, no ring of separate cords. The coil is compact and sits centered, not spread across the cell.
3 STALKER: exactly TWO objects on one baseline with a small gap: a pair of wide field binoculars and a short broad combat knife pointing right. Binoculars = two fat cylinders, two amber lenses, one chunky centre bridge. Knife = wide blade with a thick spine and a short heavy handle. No hands, no head, no hood, no straps, no case. Objects are separate, nothing overlaps.
4 TRADER: exactly TWO objects on one baseline: a fat canvas money sack with a tied neck and ONE large copper coin standing beside it. The coin is plain and blank, level with the lower half of the sack. No scales, no balance, no banknotes, no price tag, no letters, no numbers on the coin.
5 SCAVENGER: exactly TWO objects: one thick bent crowbar lying diagonally in front of one fat tied cloth bundle. Crowbar = broad flat bar with one hooked end, full length visible outside the bundle silhouette. Bundle = chunky canvas roll with one thick strap and one visible knot. No backpack, no bag, no bag straps, no tools attached to the bundle.
6 RESERVE: pure flat magenta #FF00FF, empty panel, no object.
7 RESERVE: pure flat magenta #FF00FF, empty panel, no object.
8 RESERVE: pure flat magenta #FF00FF, empty panel, no object.
```

## Раскладка

```text
LAYOUT: ONE 2048x1024 PNG. Strict 4 columns x 2 rows, cell size 512x512 px. Panel centers: x = 256, 768, 1280, 1792; y = 256, 768. Keep every icon inside a 360x360 px box around its center, leaving at least 70 px of clean magenta on all sides. Icon 1 is top-left, icon 5 is the second cell of row 2, cells 6-8 are empty magenta. No extra row, no extra column, no decorative border.
```

## Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_textile_professions.png \
  --out import/textile_prof_icons \
  --cols 4 --rows 2 \
  --names thread,rope,stalker,trader,scavenger \
  --canvas-w 32 --canvas-h 32 \
  --figure-h 28 --align center
```

```bash
python3 art_extraction/tools/sprite_tools.py check import/textile_prof_icons --expect 5
```

> **Сделано (09.12.2026).** Лист пришёл с готовыми панелями, но фигуры в
> ячейках шире, чем высоки, поэтому `--figure-h 28`/`30` упирается в
> `max_w = canvas - 2*EDGE_MIN = 26` и оставляет 1–2 px до края кадра, а
> `check` падает на `height jitter` (binoculars + нож у `stalker`
> принципиально широкие). Рабочая нарезка:
>
> ```bash
> python3 art_extraction/tools/sprite_tools.py cut-grid \
>   import/atlas_textile_professions.png import/textile_prof_icons --cols 4 --rows 2 \
>   --names thread,rope,stalker,trader,scavenger \
>   --canvas-w 32 --canvas-h 32 --figure-h 27 --align center
> python3 art_extraction/tools/sprite_tools.py check import/textile_prof_icons \
>   --expect 5 --canvas-w 32 --canvas-h 32 --figure-h 27 --height-jitter 20 --edge-min 2
> ```
>
> Итог: 19×27, 26×24, 26×17, 24×27, 25×27; `CHECK PASS: 5 frames`. Панель 8
> занята подписью Qwen, но она не режется (берём только пять первых ячеек).
>
> `stalker` — единственная панель, которой нужен рим: чёрные бинокли на
> фоне `#1a1614` пропадают уже в карточке профессии, а в панели «рядом»
> (16 px) силуэт исчезает совсем. После копирования файлов:
>
> ```bash
> python3 art_extraction/tools/icon_rim.py --alpha 140 client/assets/icons/professions/stalker.png
> ```
>
> `icon_rim.py` растит силуэт на 1 px светлой обводкой внутри того же кадра
> (26 → 28 px, запас 2 px сохраняется), как `gold_variant.py` для золотых
> мобов. Повторная нарезка листа этот шаг сбрасывает — прогонять рим надо
> после каждого `cp`.

Разложить по рантайм-каталогам:

```bash
cp import/textile_prof_icons/thread.png import/textile_prof_icons/rope.png client/assets/icons/loot/
cp import/textile_prof_icons/stalker.png import/textile_prof_icons/trader.png import/textile_prof_icons/scavenger.png client/assets/icons/professions/
python3 art_extraction/tools/icon_rim.py --alpha 140 client/assets/icons/professions/stalker.png
```

Требования `items.json` для `thread`/`rope` уже совпадают с этими путями,
а `tests/client-profession-icons.test.js` пиннит все семь PNG (32×32) и обе
текстильные иконки — пропавший файл теперь ловится тестом.

`cut-grid`, а не `cut-rows`: панели квадратные и стоят по сетке. Если модель
съедет по сетке, лист перегенерировать, а не растягивать панели.

## Подключение

`thread` и `rope` уже прописаны в `data/items.json`
(`iconImage: /assets/icons/loot/thread.png` и `.../rope.png`), поэтому после
копирования файлов менять данные не нужно — меняется только картинка.

Для профессий нужна одна правка в `client/js/profession-icons.js`
(сделана):

```js
export const PROFESSION_ICON_IMAGES = {
  engineer: '/assets/icons/professions/engineer.png',
  medic: '/assets/icons/professions/medic.png',
  mercenary: '/assets/icons/professions/mercenary.png',
  psionik: '/assets/icons/professions/psionik.png',
  stalker: '/assets/icons/professions/stalker.png',
  trader: '/assets/icons/professions/trader.png',
  scavenger: '/assets/icons/professions/scavenger.png',
};
```

Emoji-фоллбэки в `PROFESSION_ICONS` остаются: отсутствующий PNG не должен
ломать экран (правило из `23-ui-icon-atlas.md`).

`tests/client-screens.test.js` пиннит пути `medic`/`engineer`/`mercenary` —
после раскладки добавить туда же три новые проверки, чтобы пропавший файл
ловился тестом, а не глазами.

## Проверка

1. `check --expect 5` возвращает 0 и печатает пять файлов.
2. Контактный лист: `sprite_tools.py sheet import/textile_prof_icons/*.png --out import/textile_prof_icons/_contact.png`.
3. Глазами в реальном размере: 32×32 в карточке профессии
   (`profession.js`), в листе персонажа (`character.js`), в панели «рядом»
   (`nearby-panel.js`), в инвентаре и в мастерской для `thread`/`rope`.
4. `thread` и `rope` не должны читаться как «просто светлое пятно» на
   тёмном фоне слота: проверить на `#1a1614` и в магазине.
