# 38. Заставки для локаций без фона: 33 шахты + 4 зоны

Статус: **арт получен и подключён 10.12.2026**. Все 13 картинок пришли квадратом
2048×2048 (не 2048×820), водяной знак Qwen — в правом нижнем углу квадрата.
Режет `scripts/cut-location-backdrops.py`: берёт верхнюю полосу 2048×820 (горизонт
оказывается в верхней трети, как требует контракт), водяной знак остаётся далеко
ниже кадра. Семейства подключены через `LOCATION_BACKDROP_FAMILY` в
`client/js/battle/backgrounds.js`, миниатюры карты пересобраны
`scripts/gen-map-thumbs.py` (заменил `.sh` — ffmpeg в наборе инструментов нет).

Заказ закрывает пробел, который видно на экране перемещения: у 37 из 60
локаций нет картинки. Это все шахты (33) и четыре высокоуровневые зоны. Города,
дороги, лес, руины и первые четыре шахты уже нарисованы (`08-bg-prompts-ready.md`).

Заказ сознательно сделан **семействами**, а не 37 отдельными картинками:

- 33 шахты группируются в 9 визуальных семейств по региону и рельефу;
- одна картинка семейства весит ~2.4 МБ; 33 копии дали бы ~80 МБ лишнего веса;
- позже любую локацию можно «форкнуть» в уникальную, поменяв один блок
  `LOCATION` в промте.

Итого 13 новых изображений: 9 шахтных семейств + 4 зоны.

## Контракт кадра (общий с `08-bg-prompts-ready.md`)

| Параметр | Значение |
|---|---|
| Файл | PNG 2048×820, соотношение 2.5:1 |
| Куда кладётся | `client/assets/battle-bg/<family>.png` |
| Использование | фон боя **и** фон экрана локации (одна и та же картинка) |
| Горизонт | верхние ~30% кадра, земля — нижние ~70% |
| Центр | низкоконтрастная пустая полоса под гексовое поле и жетоны |
| Свет | сверху-слева, широкие силуэты, крупные блоки значений |
| Запрещено | люди, мобы, техника в игровой зоне; текст, цифры, UI, рамки, сетка, стрелки, мини-карта, водяной знак, фотореализм, тонкие провода/ветки/трещины |

Базовый промт ниже один на все 13 картинок. Для каждой генерации отправлять
**BASE + одна строка LOCATION** (модель не любит длинные полотна и начинает
путать панели; см. `03-pitfalls.md`).

```text
ROLE/PURPOSE: in-game background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens will be drawn on top. Put the detailed skyline, walls, rocks and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked buttons or hover outlines.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: <подставить строку из таблицы ниже>
```

## Семейства и привязка локаций

| # | Файл | Шахты, которые его используют |
|---|---|---|
| 1 | `mine_rocky_steppe.png` | `haunted_mine_west`, `minor_haunted`, `rocky_mine`, `old_mine`, `east_mine`, `ancient_mine` |
| 2 | `mine_forest_collapsed.png` | `billy_bounce_mine`, `deadly_yohoho_mine`, `smugglers_mine` |
| 3 | `mine_flooded_forest.png` | `old_lake_mine`, `abandoned_mine_1`, `abandoned_mine_2`, `abandoned_mine_3` |
| 4 | `mine_desert_adit.png` | `unknown_mine`, `deadly_desert_mine` |
| 5 | `mine_sandstone_oasis.png` | `old_desert_mine`, `prospector_mine`, `minor_haunted_oasis`, `hotsand_mine`, `radon_mine` |
| 6 | `mine_industrial_toxic.png` | `deadly_warehouse_mine`, `rusted_tunnels_mine`, `toxic_caves_mine`, `hazardous_mine` |
| 7 | `mine_northern_pine.png` | `deadly_perun_mine`, `rod_mine`, `svarog_mine` |
| 8 | `mine_burned_keep.png` | `deadly_witch_mine`, `burned_mine`, `castle_mine` |
| 9 | `mine_desert_tomb.png` | `al_hatir_mine`, `al_amik_mine`, `al_maut_mine` |
| 10 | `dead_facility.png` | зона `dead_facility` (9–14) |
| 11 | `obsidian_quarry.png` | зона `obsidian_quarry` (12–17) |
| 12 | `sunken_city.png` | зона `sunken_city` (15–20) |
| 13 | `hell_gate.png` | зона `hell_gate` (19–25) |

Не трогать уже готовые `mine_entrance`, `deep_mine`, `coal_pit` — у них есть
свои картинки и свои промты в `08`.

## Строки LOCATION

1. `mine_rocky_steppe` — низкий скальный утёс, широкий заросший портал штольни с крепью из толстых брёвен, отвалы пустой породы, чахлая сухая трава, ржавая вагонетка у края кадра.
2. `mine_forest_collapsed` — обрушенный портал в сосновом буреломе, поваленные стволы и доски крепи, куча породы перед входом, туман между деревьями, следы костра.
3. `mine_flooded_forest` — затопленный штрек: тёмная вода в проёме, замшелые брёвна крепи, ржавые рельсы уходят в воду, камыш и мох по краям.
4. `mine_desert_adit` — глиняный обрыв, узкий лаз в песчаниковой стене, сухие кусты перекати-поля, ржавый вентиляционный короб, пыльная дымка.
5. `mine_sandstone_oasis` — песчаниковые гряды, широкий арочный вход с осыпью, пальмовый оазис на дальнем плане, обломки каменных блоков у входа.
6. `mine_industrial_toxic` — бетонный ангар-портал, ржавые трубы и бочки, зелёный аномальный отсвет из проёма, лужи химии, предупреждающие полосы на стене.
7. `mine_northern_pine` — северный ельник, портал в сопке с обледенелой крепью, снег и хвоя, ржавый подъёмник, холодный серо-синий воздух.
8. `mine_burned_keep` — выгоревшая каменная башня над входом, обугленные балки, осыпь и зола, тлеющие угли у портала, багровый отсвет.
9. `mine_desert_tomb` — фасад вырубленной в скале усыпальницы с широким тёмным входом, песчаные барханы, обломки колонн, выцветшие орнаменты.
10. `dead_facility` — мёртвый промышленный комплекс: два бетонных корпуса с провалами окон, рухнувшая труба, ржавые эстакады, мёртвая техника у горизонта.
11. `obsidian_quarry` — обсидиановый карьер: чёрные стеклянные уступы, террасы выработки, ржавый экскаватор на бровке, блёстки вулканического стекла.
12. `sunken_city` — полузатопленный город: вода между домами, накренившиеся бетонные коробки, ржавые мостки, туман над водой.
13. `hell_gate` — разлом в базальтовой плите, красный отсвет из глубины, обгоревшие металлические конструкции, пепел и шлак, тяжёлый дым.

## Подключение в коде (после генерации)

Файлы кладутся в `client/assets/battle-bg/`. Дальше:

1. добавить все 13 имён в `BATTLE_BACKGROUNDS` (`client/js/battle/backgrounds.js`);
2. завести карту семейств, чтобы не копировать тяжёлые PNG по 33 именам:

```js
// client/js/battle/backgrounds.js
const LOCATION_BACKDROP_FAMILY = {
  haunted_mine_west: 'mine_rocky_steppe',
  minor_haunted: 'mine_rocky_steppe',
  // ... остальные 31 строка из таблицы выше
};

export function battleBackgroundUrl(locationId, dungeonId) {
  const key = dungeonId || locationId;
  const family = BATTLE_BACKGROUNDS.has(key)
    ? key
    : LOCATION_BACKDROP_FAMILY[key];
  return family && BATTLE_BACKGROUNDS.has(family)
    ? `/assets/battle-bg/${family}.png`
    : null;
}
```

`locationBackgroundUrl` продолжает звать `battleBackgroundUrl`, поэтому шахты
автоматически получают и заставку локации, и фон боя. Пока файлов нет, карта
функций возвращает `null`, и клиент рисует процедурный фон — ничего не ломается.

## Что заказывать дальше

Уникальные варианты для отдельных шахт — вторая серия. Форк делается копией
BASE-промта с заменой одной фразы в `LOCATION` (например, «ржавый подъёмник» →
«затопленный копёр»), без изменения композиции. Первыми стоит разводить
семейства с 5–6 локациями (`mine_rocky_steppe`, `mine_sandstone_oasis`).

## Сделано (10.12.2026)

- 13 исходников `import/backdrop_<family>.png` → `client/assets/battle-bg/<family>.png`
  (2048×820, RGB). Композиция у всех одна: портал/сцена в верхней трети, широкая
  спокойная полоса земли под гексы.
- `scripts/cut-location-backdrops.py` — кроп верхней полосы (`CROP_TOP = 0`),
  `--preview` собирает контактный лист. Ничего не масштабируется.
- `LOCATION_BACKDROP_FAMILY` (33 шахты → 9 семейств) + `backdropKey()` в
  `backgrounds.js`; `battleBackgroundUrl` и `mapThumbUrl` резолвят семейство, так
  что шахты автоматически получают и фон боя, и заставку локации, и миниатюру.
- Миниатюры: 42 файла, 131 КБ (`scripts/gen-map-thumbs.py`, 160×90 JPEG q82).
  Скрипт `.sh` удалён: он требовал ffmpeg, которого в окружении нет.
- Тесты: `tests/v039-map-and-backdrops.test.js` — размер кадра, все 33 шахты
  резолвятся, семейства не ссылаются на несуществующие локации, у каждого фона
  есть миниатюра; `tests/client-hex-terrain.test.js` по-прежнему проверяет
  подстановку фона в бой.
- Открыто: 33 шахты используют 9 картинок — если захочется индивидуальности,
  следующая серия форкает семейства с 5–6 локациями.
