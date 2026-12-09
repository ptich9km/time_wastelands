# 37. Атлас биомов для экрана карты

Статус: **арт получен и подключён 10.12.2026**. Лист пришёл 2048×2048 RGBA
(альфа полностью непрозрачная), панели 1024×1024, порядок совпал. Нарезка и
подключение описаны в §«Сделано» ниже; контракт оставлен как был.

Заказ на бесшовные текстуры земли для экрана карты. Сейчас поле карты рисуется
процедурно: радиальный градиент плюс пять размытых цветовых пятен
(`server`/`client` не участвуют, всё в `client/js/screens/map.js`). Атлас
заменяет пятна настоящими тайлами травы, грунта и песка.

## Контракт

| Параметр | Значение |
|---|---|
| Файл | один PNG, `import/atlas_map_biomes.png` |
| Размер | 2048×2048, без альфа-канала (RGB), без прозрачности |
| Сетка | 2×2, панели ровно 1024×1024 |
| Панели | 1) трава 2) грунт 3) пустыня 4) пепел/шлак (резерв) |
| Тайлинг | каждая панель бесшовна по всем четырём краям при повторе 2×2 |
| Вид | строго сверху (top-down), без горизонта, без перспективы |
| Стиль | матовый, приглушённый, крупные пятна, без фотографии и без мелкого шума |
| Запрещено | объекты, камни-пропсы, кусты, следы техники, тени, текст, сетка, рамки, вода, UI, водяной знак |

Палитра приглушена, чтобы поверх читались маркеры локаций и дороги:

- трава: сухой степной войлок `#4a5238` → `#6b7046`, пятна вытоптанной земли;
- грунт: утрамбованная земля `#4a3c2c` → `#6b5540`, гравий и колеи;
- пустыня: бледный песок `#8a7550` → `#b09a6e`, ветровые рябь и трещины такыра;
- пепел: серый шлак `#3a3632` → `#5a524a`, потёки и пепел.

Контраст внутри панели низкий: перепад светлоты не больше ~25%, иначе карта
превращается в камуфляж и маркеры теряются.

## Промт (отправлять целиком, это компактный блок)

```text
ROLE/PURPOSE: seamless tileable ground texture for the world map screen of a browser game. ONE 2048x2048 RGB PNG, exact 2x2 grid of four 1024x1024 panels, no alpha channel. Not an illustration, not a poster, not a concept sheet.

PANEL ORDER (left to right, top to bottom):
1. dry steppe grass: short matted grass, trampled dirt patches, muted olive and straw.
2. packed wasteland soil: brown dirt, small gravel, faint wheel ruts, muted umber.
3. desert sand: pale sand with wind ripples and cracked clay plates, muted ochre.
4. ash and slag ground: grey ash with darker soot streaks and a few flat slag chips.

STYLE: top-down orthographic ground texture, flat matte cel-shaded look, broad low-contrast value blocks, no perspective, no horizon, no lighting direction, no cast shadows, no specular highlights, no photographic detail, no noise grain.

SEAMLESS: every panel must tile seamlessly in all four directions. Edges must match when the panel is repeated 2x2. Do not put a border, vignette, frame, seam line or colour gradient toward the edges. Do not vary brightness between panels; all four must have the same average value.

FORBIDDEN: no objects, no props, no stones standing above the ground, no bushes, no grass blades sticking up, no tracks, no footprints, no tyre marks, no puddles, no water, no text, no numbers, no icons, no grid, no UI, no frames, no watermark, no baked shadows, no border, no drop shadow, no letters. Do not draw map markers, roads or labels.

STYLE LIMITS: everything must survive downscaling to 512x512 and tiling across a 760px square. Keep shapes chunky; no thin lines, no hairline cracks, no micro detail, no single-pixel noise.
```

## Резка и проверка

Альфа-канала нет, поэтому `sprite_tools.py cut-grid` (он режет по альфе) здесь
не подходит. Панели режутся по геометрии и сразу уменьшаются с premultiply не
нужным (RGB), LANCZOS:

```bash
python3 - <<'PY'
from PIL import Image
src = Image.open('import/atlas_map_biomes.png').convert('RGB')
names = ['grass', 'dirt', 'desert', 'ash']
for i, name in enumerate(names):
    left = (i % 2) * 1024
    top = (i // 2) * 1024
    tile = src.crop((left, top, left + 1024, top + 1024))
    tile.resize((512, 512), Image.LANCZOS).save(
        f'client/assets/textures/map/biome_{name}.png')
PY
```

Проверка бесшовности (максимальный перепад на стыке, чем меньше — тем лучше;
годно при < 12 из 255):

```bash
python3 - <<'PY'
from PIL import Image, ImageChops, ImageStat
for name in ['grass', 'dirt', 'desert', 'ash']:
    im = Image.open(f'client/assets/textures/map/biome_{name}.png').convert('RGB')
    w, h = im.size
    left = im.crop((0, 0, 1, h))
    right = im.crop((w - 1, 0, w, h))
    top = im.crop((0, 0, w, 1))
    bottom = im.crop((0, h - 1, w, h))
    dx = ImageStat.Stat(ImageChops.difference(left, right)).mean[0]
    dy = ImageStat.Stat(ImageChops.difference(top, bottom)).mean[0]
    print(name, round(dx, 1), round(dy, 1))
PY
```

Дополнительно глазами: собрать 2×2 превью каждого тайла и посмотреть, не
проступает ли крест из стыков.

## Подключение в коде (после генерации)

Файлы кладутся в `client/assets/textures/map/`:

```text
biome_grass.png
biome_dirt.png
biome_desert.png
biome_ash.png
```

Дальше два равнозначных варианта, выбор — при реализации:

1. SVG-паттерны поверх `map-world-bg` (по одному `<pattern>` на биом, заливка
   регионов вместо текущих `rgba(...)` пятен). Масштаб паттерна 512 юнитов
   мира — тайл не «плывёт» при зуме.
2. CSS-слои под SVG: `.map-world` получает `background-image` с выбранным
   биомом и `background-size: 25%`; регионов-пятен больше нет.

До появления файлов ничего менять не нужно: карта продолжает рисовать
процедурный градиент. Список файлов держать явным (как
`client/js/battle/backgrounds.js`), чтобы не ловить 404.

## Что заказывать дальше

Если одного тайла на биом покажется мало — вторая серия: по три варианта на
биом (сухой/влажный/вытоптанный) отдельным атласом 3×4. Порядок панелей тогда
фиксировать заранее, как здесь, иначе перепутаются имена.

## Сделано (10.12.2026)

Файл: `import/atlas_map_biomes.png`. Режет и чистит `scripts/cut-map-biomes.py`
(идемпотентный, `--preview` собирает 2×2 из готовых тайлов).

Что пришлось исправить руками, потому что модель не выполнила контракт:

1. **Водяной знак Qwen** в правом нижнем углу панели «пепел». `clean_watermark.py`
   здесь не годится — он заливает область диффузией, а на повторяющейся текстуре
   получилось бы пятно. Вместо этого скрипт копирует туда патч из той же панели
   со сдвигом `(-40, -250)` и растушёвкой 22 px.
2. **Бесшовность не выполнялась**: перепад на стыке до правки был 8–23 из 255
   (годно < 12). Скрипт кросс-фейдит панель с копией, прокрученной на пол-тайла:
   на границе результат равен внутренним пикселям оригинала, поэтому обёртка
   непрерывна по построению. Цена — мягкое «двоение» у краёв; на малоконтрастной
   земле его не видно.
3. **Яркость панелей разная** (песок в среднем 206, остальные 114–123), хотя
   контракт требовал одинаковую. На карте это читается как разные регионы, но
   песок слишком светлый, поэтому `.map-cells` затемняется CSS-фильтром
   `saturate(.62) brightness(.78)`; маркеры и дороги остаются контрастными.

Подключение: `client/js/map-biomes.js` (явный список URL) + `<pattern>` на биом в
`map.js`, размер паттерна — две клетки матрицы в мировых единицах, поэтому
текстура идёт единым полем, а не перезапускается на каждой границе клетки.
Файлы: `client/assets/textures/map/biome_{grass,dirt,desert,ash}.png` (512×512
RGB). Проверки: `tests/v039-map-and-backdrops.test.js` (размер, формат, стык),
`tests/client-map.test.js` (четыре паттерна и их `href`).
