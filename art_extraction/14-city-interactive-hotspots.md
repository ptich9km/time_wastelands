# Города: интерактивные сцены и hot-spots

Четыре городские картинки: Заря, Пепел, Ржавый Ключ и Караванная стоянка.
Каждая — фон 1920×1080, поверх которого клиент рисует hot-spot области.
При наведении область подсвечивается, при клике открывается экран услуги.
Анимация — CSS (пульсация, дым, искры, мерцание), а не запечённая в PNG.

## 1. Общий контракт

- Формат: один PNG 1920×1080 на город, без альфа-канала, без рамок.
- Стиль: 2.5D painted game background, post-apocalyptic wasteland, слегка
  приподнятая камера, единая перспектива, крупные читаемые силуэты.
- Никакого текста, вывесок с буквами, логотипов, водяных знаков, UI, стрелок,
  мини-карт и сеток. Названия услуг рисует клиент.
- Люди допустимы только как дальние силуэты; главные NPC — отдельные
  кликабельные элементы интерфейса, не запечённые в фон.
- Зоны услуг должны быть свободны от мелкого мусора, веток, дыма и бликов:
  поверх ляжет полупрозрачная заливка + контур + `drop-shadow`.
- Не рисовать «магическое свечение» над зонами: подсветку делает клиент.
- Важные объекты не обрезать краем кадра; оставлять 60–80 px воздуха.
- Одна и та же палитра и время суток внутри города. Погода — лёгкая, чтобы
  не мешать чтению: дымка, пыль, редкий снег/пепел.

### Области (нормализованные координаты)

Клиент хранит hot-spots в долях кадра: `x, y, w, h` от 0 до 1.
Минимальный размер области — 0.10×0.16 кадра (192×173 px).
Области не перекрываются. Между ними минимум 0.02 кадра.

### Поведение

- `hover`: заливка `rgba(255, 190, 90, 0.16)`, контур 2 px, мягкая тень;
  курсор `pointer`; подпись услуги появляется рядом, не поверх иконки.
- `focus-visible`: тот же контур, но ярче, для клавиатуры.
- `active`: короткое сжатие/вспышка 120 мс.
- `disabled`: серый контур, без пульсации, причина в tooltip.
- Анимация: 1.6–2.4 s ease-in-out pulse; уважать
  `prefers-reduced-motion: reduce` и отключать пульсацию.

## 2. Заря — `city_zarya.png`

Советский промышленный город: бетон, ржавый металл, красные полотнища,
заводские трубы, ангар мастерской, ворота Арены.

```text
A wide 1920x1080 painted game background of a post-apocalyptic Soviet industrial city, 2.5D isometric-ish view, eye level slightly raised, one consistent perspective. Concrete panel buildings, rusted pipes, a brick factory hall, a red cloth banner without letters, a fenced arena gate with floodlights, a crowded market counter under a patched awning, a mechanic's workshop with an open roller door and an anvil silhouette, a small campfire with a cooking pot. Cold grey-blue morning light, dust haze, rust and faded red accents, muted olive and brown, no neon.

Composition for clickable hotspots: large unobstructed market counter at left foreground (x 0.05-0.25, y 0.52-0.84); open workshop roller door at right midground (x 0.70-0.94, y 0.44-0.82); a small campfire with two empty stools near center (x 0.28-0.42, y 0.58-0.82); a medical tent flap with a faded cross at center-right (x 0.44-0.58, y 0.54-0.80); a quartermaster crate and folded flag at center-left (x 0.56-0.68, y 0.46-0.74); the arena gate and lit tunnel at upper center (x 0.36-0.62, y 0.14-0.40); a bunk lean-to with a rolled mattress at left background (x 0.14-0.26, y 0.28-0.48); a road exit with a broken barrier at far right (x 0.86-0.98, y 0.64-0.88). Keep every listed zone clear, front-facing and readable as a separate object. No people in the foreground, only distant tiny silhouettes. No text, no letters, no logos, no UI, no arrows, no baked glow, no watermark.
```

Активные элементы:

| Зона | Что открывает |
|---|---|
| Рынок | магазин Зари |
| Мастерская | верстак/мастерская |
| Костёр | Коваль |
| Медпалатка | Вера |
| Ящик квартирмейстера | советский квартирмейстер |
| Койка | отдых/лечение |
| Ворота Арены | Арена |
| Дорога | карта |

## 3. Пепел — `city_pepel.png`

Шахтёрский город США: деревянные бараки, стальная шахтная башня, пыль,
желто-коричневая палитра, американские дробленые акценты без букв.

```text
A wide 1920x1080 painted game background of a post-apocalyptic American mining town, 2.5D isometric-ish view, eye level slightly raised, one consistent perspective. Wooden barracks, corrugated metal sheds, a tall steel mine headframe with a fat cable wheel, coal dust, yellow-brown dirt, a general store porch with crates, a repair workshop with a welding table, a mine entrance with thick timber supports, a small water tower. Warm ochre daylight through dust, faded blue and rust accents, no neon, no modern cars.

Composition for clickable hotspots: general store porch at left (x 0.05-0.25, y 0.50-0.82); repair workshop with welding table at right (x 0.72-0.94, y 0.46-0.82); mine entrance with timber supports at center-left background (x 0.22-0.42, y 0.18-0.48); a lonely bench and radio table at center (x 0.44-0.58, y 0.56-0.80); a quartermaster tent with crates at center-right (x 0.58-0.72, y 0.48-0.78); a bunkhouse porch with two bunks at left background (x 0.06-0.20, y 0.26-0.46); road exit with a leaning signpost at far right (x 0.86-0.98, y 0.64-0.88). Keep zones clear and separate. Only distant tiny silhouettes, no foreground people. No text, no letters, no logos, no UI, no arrows, no baked glow, no watermark.
```

Активные элементы:

| Зона | Что открывает |
|---|---|
| Лавка | магазин Пепла |
| Ремонтная мастерская | верстак |
| Шахта | переход/шахтный контент |
| Скамья у радио | Молчун |
| Тент квартирмейстера | американский квартирмейстер |
| Барак | отдых/лечение |
| Дорога | карта |

## 4. Ржавый Ключ — `city_rusty_key.png`

Европейский промышленный узел: кирпич, вода, мостки, узкие улочки,
мастерская с верстаком, прилавок под навесом.

```text
A wide 1920x1080 painted game background of a post-apocalyptic European industrial town, 2.5D isometric-ish view, eye level slightly raised, one consistent perspective. Narrow brick houses with patched roofs, a canal with a rusty footbridge, wet cobblestones, a tall chimney, a small shop counter under a striped awning, an open workshop with a workbench and tool wall, a notice board without readable text, a road barrier. Overcast teal-grey light, wet reflections, rust, moss, faded cream and brick red, no neon.

Composition for clickable hotspots: shop counter under the awning at left (x 0.05-0.25, y 0.50-0.82); workshop with workbench and tool wall at right (x 0.70-0.94, y 0.44-0.82); quartermaster table with a folded flag at center (x 0.42-0.58, y 0.52-0.80); a notice board and two crates at center-left (x 0.26-0.40, y 0.54-0.80); the footbridge at upper center (x 0.36-0.64, y 0.18-0.42); an inn door with a lit window and a bench at left background (x 0.06-0.20, y 0.28-0.48); road exit at far right (x 0.86-0.98, y 0.64-0.88). Keep every zone unobstructed. Only distant tiny silhouettes. No text, no letters, no logos, no UI, no arrows, no baked glow, no watermark.
```

Активные элементы:

| Зона | Что открывает |
|---|---|
| Прилавок | магазин Ржавого Ключа |
| Мастерская | верстак |
| Стол квартирмейстера | европейский квартирмейстер |
| Доска объявлений | квесты/слухи |
| Постоялый двор | отдых/лечение |
| Мостки | переход |
| Дорога | карта |

## 5. Караванная стоянка — `city_caravan_stop.png`

Китайский торговый пост: тканевые навесы, тюки, караванные повозки,
жаровня, ремонтная телега, флаги без букв.

```text
A wide 1920x1080 painted game background of a post-apocalyptic Silk Road caravan stop, 2.5D isometric-ish view, eye level slightly raised, one consistent perspective. Canvas awnings and patched tents, stacked cargo bundles, a broken cart, a shallow fire pit with a cooking pot, a repair cart with tools, a trade counter with scales, red and ochre cloth strips without letters, dry grass and sand, distant low hills. Warm sunset light, dust, deep red, ochre, teal canvas, no neon.

Composition for clickable hotspots: trade counter with scales at left (x 0.05-0.25, y 0.50-0.82); repair cart with tools at right (x 0.70-0.94, y 0.46-0.82); fire pit with cooking pot at center (x 0.36-0.50, y 0.56-0.82); quartermaster tent with cargo bundles at center-right (x 0.54-0.70, y 0.46-0.78); a sleeping tent with rolled blankets at left background (x 0.06-0.20, y 0.28-0.48); a clear road opening between tents at center-left background (x 0.22-0.38, y 0.18-0.42); road exit at far right (x 0.86-0.98, y 0.64-0.88). Keep zones clear, front-facing and separate. Only distant tiny silhouettes. No text, no letters, no logos, no UI, no arrows, no baked glow, no watermark.
```

Активные элементы:

| Зона | Что открывает |
|---|---|
| Торговый прилавок | магазин стоянки |
| Ремонтная телега | верстак |
| Жаровня | разговор/слухи |
| Шатёр квартирмейстера | китайский квартирмейстер |
| Спальный шатёр | отдых/лечение |
| Проход между шатрами | переход |
| Дорога | карта |

## 6. Атлас анимированных деталей (опционально)

Если понадобится анимация поверх фона, использовать не кадры всей сцены,
а маленькие спрайты. Это сохраняет фон статичным и дешёвым.

Файл: `import/atlas_city_fx.png`.
Рантайм: `client/assets/city/fx/`.

```text
Grid sheet with exactly 8 post-apocalyptic city effect sprites, 4 columns and 2 rows, reading order left to right then top to bottom, each in its own cell, flat solid magenta #FF00FF background everywhere. Chunky cel-shaded 2D game FX, thick dark outline only where the effect has a solid object, no text, no labels, no frames, no shadows on the background.

1 campfire flame loop, 2 forge sparks burst, 3 thin chimney smoke puff, 4 dusty wind streak, 5 flickering lamp glow (solid lamp housing, no baked light cone), 6 market awning flap, 7 arena floodlight housing, 8 road dust cloud. Keep every sprite inside an 800x800 box around its cell center, at least 80 px clean magenta margin. Readable at 64x64 and 128x128. No thin wires, no hairline sparks, no micro particles.
```

Нарезка:

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas_city_fx.png \
  --out client/assets/city/fx --cols 4 --rows 2 --canvas-w 128 --canvas-h 128 \
  --figure-h 112 --align center \
  --names campfire,forge_sparks,chimney_smoke,dust_streak,lamp_flame,awning_flap,arena_light,road_dust
```

## 7. Что должен получить клиент

- `city_<id>.png` — фон.
- Таблица hot-spots: `id`, `x`, `y`, `w`, `h`, `labelKey`, `action`, `enabled`.
- `action`: `shop`, `craft`, `arena`, `npc:<id>`, `travel`, `notice`.
- Подсветка — SVG `<rect>`/`<path>` поверх фона, не часть PNG.
- Фон масштабируется `object-fit: cover`, hot-spots — в тех же долях, что и
  картинка, поэтому координаты не зависят от размера окна.
- Мобильный fallback: те же области превращаются в список кнопок под фоном.
