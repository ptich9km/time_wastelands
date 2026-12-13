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

```bash
python art_extraction/tools/sprite_tools.py cut-grid import/interlude_cards.png \
  --out import/interlude_cards --cols 4 --rows 4 \
  --canvas-w 512 --canvas-h 512 --figure-h 512 --align center \
  --names 01_robbers,02_patrol,03_caravan_help,04_wounded_stalker,05_mutiny,06_radio_voice,07_smuggler,08_mine_collapse,09_reserve,10_reserve,11_reserve,12_reserve,13_reserve,14_reserve,15_reserve,16_watermark
```

Затем скопировать восемь рабочих карточек под runtime-именами:

```bash
mkdir -p client/assets/interludes
cp import/interlude_cards/01_robbers.png        client/assets/interludes/robbers.png
cp import/interlude_cards/02_patrol.png         client/assets/interludes/patrol.png
cp import/interlude_cards/03_caravan_help.png   client/assets/interludes/caravan_help.png
cp import/interlude_cards/04_wounded_stalker.png client/assets/interludes/wounded_stalker.png
cp import/interlude_cards/05_mutiny.png         client/assets/interludes/mutiny.png
cp import/interlude_cards/06_radio_voice.png    client/assets/interludes/radio_voice.png
cp import/interlude_cards/07_smuggler.png        client/assets/interludes/smuggler.png
cp import/interlude_cards/08_mine_collapse.png  client/assets/interludes/mine_collapse.png
```

## Проверка

- Размер каждой рабочей карточки — 512×512 (UI режет её в 16:9, поэтому
  проверяйте именно центральную полосу).
- Нет текста, рамок и водяного знака в ячейках 1–15.
- Палитра и свет совпадают между кадрами: лист читается как один сет.
- `artId` в `data/interludes.json` совпадает с именем файла. Если файла нет,
  клиент показывает градиентную заглушку (`interlude-art.is-missing`), карточка
  остаётся играбельной.

## Резерв

Ячейки 9–15 — под следующие интерлюдии: обвал на дороге, ребёнок в руинах,
предложение фракции, караван под обстрелом, налёт на склад, странник с
документами, тихий городской рынок. Новые карточки добавляются в
`data/interludes.json` без правок клиента.
