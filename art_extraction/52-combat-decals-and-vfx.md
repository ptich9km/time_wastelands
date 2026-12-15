# 52 — Боевые следы (статика) и анимация попаданий/взрывов

> **Статус (v0.76):** оба листа получены. `combat_vfx_atlas.png` разрезан в
> `client/assets/fx/combat/` ещё в v0.73; `combat_decals_atlas.png` разрезан
> в `client/assets/fx/decals/` (12 PNG 64×64). Постоянные следы попаданий
> рисует `appendImpactMark` в `hex-render.js`; карта `IMPACT_DECALS` в
> `weapon-effects.js` связывает вид эффекта с декалью:
> `bullet/sniper` → `bullet_hole`, `shotgun` → `shrapnel_scatter`,
> `gauss` → `crack_web`, `laser` → `burn_scorch`, `plasma` → `acid_splat`,
> `flare` → `scorch_mark`, `rocket` → `explosion_crater`, `grenade` →
> `slag_pile`, `melee` → `blood_splatter`. `oil_spill`, `footprint_mud` и
> `spore_dust` остаются в рантайме как задел под статусы/способности. Неизвестный вид эффекта сохраняет старый
> процедурный след.

## Зачем

Попадания, взрывы, кровь и кислотные брызги сейчас рисуются процедурным
SVG/CSS (`hex-render.js`, `weapon-effects.js`) либо простыми кругами-кратерами.
Нужны рисованные статичные декали на гекс и 4-кадровые анимации для
попаданий, взрывов и кислоты; они дополняют трассеры снарядов из
`client/assets/fx/projectiles/`.

## Контракт

| Параметр | Статичные декали на землю | Анимированные боевые эффекты |
|---|---|---|
| Файл-исходник | `import/combat_decals_atlas.png` | `import/combat_vfx_atlas.png` |
| Формат | **1:1, 2048×2048 PNG** | **1:1, 2048×2048 PNG** |
| Сетка | 4×4, ячейка 512×512 | 4×4, ячейка 512×512 |
| Занятые панели | 1–12, 13–16 запас | 1–16 (4 эффекта × 4 кадра) |
| Рантайм | 64×64 RGBA в `client/assets/fx/decals/` | 96×96 RGBA в `client/assets/fx/combat/` |
| Фон | плоская маджента `#FF00FF` | плоская маджента `#FF00FF` |
| Нарезка | `cut-grid --canvas-w 64 --canvas-h 64 --figure-h 56 --align center --despill-fringe` | `cut-grid --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill-fringe` |

Стиль: тёмный постапокалиптический 2D, толстые формы, тёмный контур,
крупные детали, читаемо на 64–96 px. Для декалей — вид строго сверху
(пятно/след на земле), без объёма-предмета; для VFX — вид сбоку/3-4.

## 1. Статичные декали — `import/combat_decals_atlas.png`

| # | Имя | Что на панели |
|---:|---|---|
| 1 | `bullet_hole` | 2–3 колотые дырки от пуль со сколами и пылью, тёмно-серые |
| 2 | `scorch_mark` | выжженное чёрно-коричневое пятно с рваными краями |
| 3 | `explosion_crater` | воронка с растрескавшейся землёй и обугленными краями |
| 4 | `blood_splatter` | тёмно-красное пятно/брызги крови |
| 5 | `acid_splat` | ярко-зелёная едкая лужа с пузырями и разъеденным краем |
| 6 | `burn_scorch` | огненный подпал с оранжево-серым пеплом |
| 7 | `shrapnel_scatter` | россыпь мелких осколков/сколков вокруг центра |
| 8 | `oil_spill` | тёмное масляное пятно с радужным бликом |
| 9 | `footprint_mud` | пара грязных следов/копыт, 2 отпечатка |
| 10 | `slag_pile` | кучка шлака/спёкшегося металла и пепла |
| 11 | `crack_web` | паутина трещин на камне/бетоне |
| 12 | `spore_dust` | желтовато-зелёный порошковый налёт спорами |
| 13–16 | — | пустая маджента (запас; 16-я под водяной знак) |

## 2. Анимированные боевые эффекты — `import/combat_vfx_atlas.png`

4 колонки — 4 кадра одноразовой вспышки (0→3: появление, пик, распад,
остаток); ряды — эффект. Все 16 панелей заняты.

| Ряд | Панели | Анимация |
|---|---|---|
| 1 | 1–4 | `impact_0..3` — попадание пули: жёлто-белая искра, разлёт осколков, короткий дымок |
| 2 | 5–8 | `slash_0..3` — дуга удара холодным оружием: бело-янтарный серп, сужающийся к концу |
| 3 | 9–12 | `explosion_0..3` — взрыв: яркое ядро, оранжево-красное пламя, серое кольцо дыма |
| 4 | 13–16 | `acid_0..3` — кислотный всплеск: зелёные капли вверх, распад на мелкие брызги |

## 3. Компактные промты для Qwen/Kimi (по одному листу)

### Лист 1 — статичные декали

Промт переписан без слов про оружие, взрывы, кровь и кислоту — только
безопасные бытовые/природные пятна и следы на земле. Имена файлов при нарезке
остаются прежними (`bullet_hole`, `blood_splatter`, `acid_splat` и т.д.), их
видно только в коде.

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. Panels 1-12 contain chunky top-down ground decal sprites, one decal per cell, centered, filling about 70% of the cell, flat ground marks with no objects or shadows; panels 13-16 MUST be pure flat magenta #FF00FF and empty. Dark post-apocalyptic 2D game style, thick irregular shapes, clean colors, readable at 64x64. No text, letters, numbers, frames, grid lines, background shadows, or thin details.

Row 1:
1. Pitted holes: 2-3 small dark pits with chipped edges and pale dust.
2. Charred patch: black-brown burned patch with ragged edge.
3. Cracked crater: shallow cracked-earth crater with dark rim.
4. Dark crimson splatter: dark red splatter stain.

Row 2:
5. Bright bubbly puddle: lime-green puddle with bubbles and ragged edge.
6. Ash scorch: orange-gray ash patch with ember specks.
7. Metal fragments: small dark metal bits spread around center.
8. Oil puddle: dark oil puddle with faint iridescent sheen.

Row 3:
9. Mud prints: two chunky muddy boot prints.
10. Slag heap: heap of dark slag, fused metal chunks and gray ash.
11. Crack web: radial cracks in stone/concrete.
12. Spore dust: yellow-green powder patch with dots.

Row 4: pure flat magenta #FF00FF, empty.
```

### Лист 2 — анимированные боевые VFX (нейтральная формулировка)

Промт переписан без слов про оружие, взрывы, кровь, кислоту и урон — только
безопасные стилизованные световые/искровые эффекты. Имена файлов при нарезке
остаются прежними (`impact`, `slash`, `explosion`, `acid`), их видно только в
коде.

```text
ONE 2048x2048 PNG, exact 4x4 grid, 512x512 cells. Flat solid magenta #FF00FF background everywhere. All 16 cells are used. 4 rows x 4 columns of stylized looping game visual effect frames for a hex board, each effect centered in its cell about 75% of the cell, chunky readable shapes, clean cel shading, bright saturated colors, readable at 96x96. No round backdrop, no text, no frames, no grid lines, no thin details. No characters, no creatures, no weapons, no objects. Each row is one 4-frame sequence: frame 1 start, frame 2 peak, frame 3 fade, frame 4 last sparks.

Row 1 (frames 1-4): GOLDEN SPARK BURST: bright yellow-white star sparks popping outward, tiny gray smoke wisps.
Row 2 (frames 5-8): AMBER ENERGY ARC: white-gold crescent ribbon sweeping and tapering to a point across 4 frames.
Row 3 (frames 9-12): WARM EMBER BLOOM: bright white-gold core opening into orange petals of light and a soft gray smoke ring fading.
Row 4 (frames 13-16): GREEN BUBBLE SPLASH: bright lime-green bubbles and droplets rising and breaking into small sparkles.

No text, no letters, no numbers, no watermark.
```

## 4. Нарезка после получения

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/combat_decals_atlas.png --out client/assets/fx/decals \
  --cols 4 --rows 4 \
  --names bullet_hole,scorch_mark,explosion_crater,blood_splatter,acid_splat,burn_scorch,shrapnel_scatter,oil_spill,footprint_mud,slag_pile,crack_web,spore_dust \
  --canvas-w 64 --canvas-h 64 --figure-h 56 --align center --despill-fringe

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/combat_vfx_atlas.png --out client/assets/fx/combat \
  --cols 4 --rows 4 \
  --names impact_0,impact_1,impact_2,impact_3,slash_0,slash_1,slash_2,slash_3,explosion_0,explosion_1,explosion_2,explosion_3,acid_0,acid_1,acid_2,acid_3 \
  --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill-fringe
```

Подключение: декали — в `.battle-fx-layer` как статичные `<image>` в
центре гекса (по типу урона/попадания), VFX — разовый 4-кадровый прогон
поверх гекса при попадании/взрыве/кислоте; не трогать слой карты, чтобы
`draw()` не стирал эффект (см. v0.37).
