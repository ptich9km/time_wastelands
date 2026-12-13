# Art 44 — карточки интерлюдий

Один квадратный лист 2048×2048, 4×4 равных ячейки по 512 px. Это не спрайты, а
**иллюстрации-карточки**: фон не вырезается, хромакей не нужен. Каждая ячейка —
самостоятельная сцена без текста.

Правила проекта действуют и здесь: лист строго 1:1, без надписей, подписей,
водяных знаков и линий сетки. Последняя ячейка (16) остаётся пустой под
водяной знак генератора.

## Зачем

Карточка интерлюдии показывается в бою-овереде (`client/js/screens/interlude.js`)
как шапка 16:9 с обрезкой `object-fit: cover`. Поэтому важное держим в
центральной горизонтальной полосе кадра: верх и низ квадрата уйдут в обрезку.

## Раскладка

| | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| ряд 1 | `robbers` | `patrol` | `caravan_help` | `wounded_stalker` |
| ряд 2 | `mutiny` | `radio_voice` | `smuggler` | `mine_collapse` |
| ряд 3 | резерв | резерв | резерв | резерв |
| ряд 4 | резерв | резерв | резерв | пусто |

```
import/interlude_cards.png
  → import/interlude_cards/01_robbers.png … 08_mine_collapse.png
  → client/assets/interludes/<id>.png   (только 8 используемых)
```

## Промт

Отправлять целиком, одним сообщением. Qwen3.7-Plus принимает этот блок без
сокращений.

```
Create ONE square illustration sheet: 2048x2048 PNG, exact 4x4 grid of equal cells (512x512 each), game event card atlas.

STRICT STYLE RULES
- No text, no letters, no numbers, no labels, no captions, no logos, no watermarks, no UI frames, no grid lines, no borders between cells.
- Full-bleed painted scenes: every cell is a complete illustration that fills its cell edge to edge, not a sprite on a background.
- Keep the important action inside the central horizontal band of each cell; the top and bottom may be cropped later.
- Style: gritty post-apocalyptic wasteland, muted olive, rust, ash grey and dusty ochre palette, with a single warm amber light source and deep shadows. Painterly concept-art lighting, visible brush texture, cinematic but readable.
- Chunky, readable shapes; no thin wires, no micro-details, no tiny text on screens, no small props.
- Consistent camera height and lighting across all cells so the sheet reads as one set.
- People wear scavenged layered gear: patched coats, respirators, welded scrap armor, old Soviet surplus.

GRID CONTENT (row by row, left to right):
Row 1:
1. Ambush on the road: three ragged bandits step out from behind a rusted cistern, the leader aims a battered rifle at the viewer, dust and hard sunlight.
2. Checkpoint patrol: two armored soldiers of a faction patrol at a concrete barrier, one raises a hand to stop the viewer, a battered truck behind them.
3. Broken-down caravan: a convoy of loaded trucks stopped on a cracked road, a driver waving from the cab, smoke from the hood.
4. Wounded stalker: a man trapped under a fallen concrete slab in a ruin, a cracked open cache box beside him, faint light through broken ceiling.
Row 2:
5. Mutiny at the outpost: soldiers around a burning barrel fire made of wooden crates, a chain-link gate and a watchtower behind, night, orange flames.
6. Open radio frequency: an old field radio on a table in a dim bunker, a hand reaching for the dial, a silhouette in the doorway, greenish lamp light.
7. Smuggler van: an unmarked dirty van in a narrow alley at night, a hand offering a glowing violet crystal through the window, suspicious face inside.
8. Mine collapse: a mine tunnel with a collapsing roof, dust clouds, a fallen beam, and a rich ore seam glowing faintly ahead.
Row 3: leave all four cells empty (reserved for future event cards).
Row 4: leave all four cells empty (the last cell is reserved for the generator watermark).

Deliver a single 2048x2048 PNG with the 4x4 grid, nothing else.
```

## Нарезка

Лист — иллюстрации, а не спрайты: у ячеек нет прозрачного фона. `sprite_tools.py
cut-grid` здесь **неподходящий** — он вырезает альфу по цвету угла и рвёт
картинку. Ячейки режутся простым кропом скриптом:

```bash
python scripts/cut-interlude-cards.py
```

```
import/interlude_cards/<name>.png        рабочие ячейки 512×512
client/assets/interludes/<artId>.png     восемь рабочих карточек
```

Скрипт проверяет, что лист квадратный 2048×2048, и копирует в runtime только
ячейки 1–8. Присланный лист, кроме восьми заказанных сцен, нарисовал ещё семь
пейзажных (ячейки 9–15) — они остаются в `import/interlude_cards/` как резерв;
ячейка 16 с водяным знаком Qwen в runtime не попадает.

## Проверка

- Размер каждой рабочей карточки — 512×512 (UI режет её в 16:9, поэтому
  проверяйте именно центральную полосу). `tests/v061-interludes.test.ts`
  проверяет наличие файла под каждый `artId`, канвас 512×512 и отсутствие
  лишних PNG в `client/assets/interludes/`.
- Нет текста, рамок и водяного знака в ячейках 1–15.
- Палитра и свет совпадают между кадрами: лист читается как один сет.
- `artId` в `data/interludes.json` совпадает с именем файла. Если файла нет,
  клиент показывает градиентную заглушку (`interlude-art.is-missing`), карточка
  остаётся играбельной.

## Резерв

Ячейки 9–15 в присланном листе заполнены пейзажами (заказа были только сцены
1–8): пустая трасса, руины, свалка, горный перевал, бочки на пустоши, эстакада,
железная дорога. Актуальные имена — в `NAMES` у `scripts/cut-interlude-cards.py`
(`09_open_road` … `15_railroad`). Это сырьё под будущие карточки: новая
интерлюдия берёт `artId` из `data/interludes.json`, файл кладётся в
`client/assets/interludes/<artId>.png`; клиент править не нужно. Если для сцены
нужна своя иллюстрация, ячейки хватит на один новый лист, а не на семь.
