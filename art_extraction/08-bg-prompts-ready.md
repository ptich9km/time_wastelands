# Готовые промты фонов: 22 локации + 6 данжей

Рабочая сборка из `06-battle-art-prompts.md`: блок 12A/13A целиком + хвост `LOCATION` + `HOTSPOTS`.
Порядок идёт семействами, чтобы стиль не разъезжался между генерациями:

1. города: `zarya`, `pepel`, `rusty_key`, `caravan_stop`
2. дороги: `ash_road`, `old_crossing`, `south_road`
3. лес/лагеря: `pine_guard`, `pine_forest`, `dead_forest`, `hunter_camp`
4. руины: `quiet_domes`, `institute_9`, `rusty_factory`, `old_hospital`
5. шахты/пещеры: `mine_entrance`, `deep_mine`, `coal_pit`, `rotten_hollow`
6. пустоши: `waste_edge`, `ash_fields`, `bone_yard`
7. данжи: `deep_mine_dungeon`, `institute_9_dungeon`, `quiet_domes_ruins`, `pine_forest_cave`, `institute_9_lab`, `waste_edge_pit`

Файлы: `client/assets/battle-bg/<locationId>.png`, `client/assets/battle-bg/dungeon_<dungeonId>.png`.
Исходники генераций остаются в `import/`.

Города и `ash_road` также имеют отдельный вид для экрана локации:
`client/assets/location-bg/<locationId>.png`. Это те же финальные кадры, но
интерактивный слой не используется в бою. Hot-spots лежат в
`client/js/location-hotspots.js`; подсветка и клики — в `location.js`.

## Прогресс

Сгенерированы все 28 фонов: файлы лежат в `client/assets/battle-bg/` и
подключены через `client/js/battle/backgrounds.js`. Часть исходников не
сохранилась в `import/`, поэтому в таблице ниже у них стоит прочерк. Промты
остаются здесь как архив для перегенерации.

| # | id | статус | исходник в `import/` |
|---|---|---|---|
| 1 | `zarya` | нарисован | `trade_town_background_v0.3.0.png` (финал; `zarya_background_v0.3.0.png` — пробный) |
| 2 | `pepel` | нарисован | `mining_town_background_v0.3.0.png` |
| 3 | `rusty_key` | нарисован | `factory_hub_background_v0.3.0.png` |
| 4 | `caravan_stop` | нарисован | `caravan_stop_background_v0.3.0.png` |
| 5 | `ash_road` | нарисован | `ash_road_clear_background_v0.3.0.png` (финал; `ash_road_background_v0.3.0.png` — пробный) |
| 6 | `old_crossing` | нарисован | `crossroad_background_v0.3.0.png` |
| 7 | `south_road` | нарисован | `southern_highway_background_v0.3.0.png` |
| 8 | `pine_guard` | нарисован | `forest_outpost_background_v0.3.0.png` |
| 9 | `pine_forest` | нарисован | `old_pine_forest_background_v0.3.0.png` |
| 10 | `dead_forest` | нарисован | `dead_forest_background_v0.3.0.png` |
| 11 | `hunter_camp` | в рантайме | — |
| 12 | `quiet_domes` | в рантайме | — |
| 13 | `institute_9` | в рантайме | — |
| 14 | `rotten_hollow` | в рантайме | — |
| 15 | `rusty_factory` | в рантайме | — |
| 16 | `old_hospital` | в рантайме | — |
| 17 | `mine_entrance` | в рантайме | — |
| 18 | `deep_mine` | в рантайме | — |
| 19 | `coal_pit` | в рантайме | — |
| 20 | `waste_edge` | в рантайме | — |
| 21 | `ash_fields` | в рантайме | — |
| 22 | `bone_yard` | в рантайме | — |
| 23–28 | 6 данжей | в рантайме | — |

Все 28 фонов нарисованы и подключены. Промты оставлены для перегенерации отдельных листов.

Правки против `06` внесены в промты ниже и помечены звёздочкой:

- `zarya`: убрана башня слева (конфликтовала с зоной кузницы).
- `pepel`: шахтный копёр и чёрный зев шахты уведены в фон по центру, чтобы не спорить с зоной магазина.
- `mine_entrance` / `deep_mine` / `coal_pit` *(в работе)*: разводятся по силуэту — портал / затопленный штрек / открытый карьер.

---

## 1. `zarya`

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: fortified trade town at dawn, patched concrete wall across the back, two factory chimneys silhouetted on the skyline above the wall, a workshop shed with a wide brick chimney against the left wall, empty market street in the center, low fog, cold soot and dust palette.

HOTSPOTS: a broad market stall with a thick awning at x=0.64..0.82, y=0.38..0.66; Koval's forge with a wide chimney at x=0.08..0.26, y=0.34..0.66; Vera's medical tent with a broad red cross cloth at x=0.36..0.52, y=0.32..0.62; a workbench under a lean-to at x=0.84..0.96, y=0.45..0.70; a barracks doorway for rest at x=0.18..0.30, y=0.68..0.82. Keep every landmark unobstructed. No text, no buttons, no icons.
```

## 2. `pepel`

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: mining town at the edge of a pit, heavy headframe tower and a black mine mouth standing in the background center above the rooftops, low barracks rows on both sides, fog and coal dust, rusted metal and soot palette, packed dirt street in the foreground.

HOTSPOTS: a shop counter under a corrugated awning at x=0.62..0.80, y=0.38..0.66; Molchun's mine office doorway at x=0.08..0.26, y=0.34..0.64; a workbench in an open repair shed at x=0.82..0.96, y=0.45..0.70; a barracks doorway for rest at x=0.36..0.50, y=0.64..0.80. No text, no buttons, no icons.
```

## 3. `rusty_key`

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: former factory trade hub, three smokestacks rising on the skyline above the wall, thick pipes running along the wall on the left, fog, patched concrete, empty loading yard in the foreground, rust and soot palette.

HOTSPOTS: a shop counter built into a wide loading dock at x=0.58..0.78, y=0.38..0.66; a workbench under a steel lean-to at x=0.82..0.96, y=0.45..0.70; a barracks doorway for rest at x=0.10..0.24, y=0.60..0.78. No text, no buttons, no icons.
```

## 4. `caravan_stop`

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: caravan stop on dry open ground, one broad patchwork canvas awning standing right of center, low stone fire pit on the left, stacked crates and a low plank fence at the edges, open packed-dirt center, dry brown palette.

HOTSPOTS: one broad trader awning with a counter and stacked crates at x=0.54..0.78, y=0.36..0.68. Keep the rest of the frame open. No text, no buttons, no icons.
```

## 5. `ash_road`

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: broken asphalt road cutting across the frame, two burnt car hulks pushed onto the shoulder near the upper left and upper right edges, collapsed wooden fence along the sides, deep ash drifts, overcast grey-brown sky, wide open road surface in the center, no people.

HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.
```

## 6. `old_crossing`

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: empty crossroad where two cracked highways meet, one thick dead signpost standing off-center at the left shoulder, broken concrete slabs and rubble along the edges, wide open dry asphalt in the center, flat overcast light, dry dust palette.

HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.
```

## 7. `south_road`

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: cracked southern highway running across the frame, three thick leaning utility poles without wires standing along the left edge, broken fence and rubble on the shoulders, flat grey sky above a low horizon, dust palette, open asphalt in the center.

HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.
```

Исходник, сохранённый пользователем: `import/southern_highway_background_v0.3.0.png`.

## 8. `pine_guard`

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: forest outpost clearing, four thick crooked pine trees standing at the left and right edges, low wooden fence posts along the sides, three stacked supply crates near the right edge, packed dirt clearing in the center, cold green-brown palette.

HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.
```

Исходник, сохранённый пользователем: `import/forest_outpost_background_v0.3.0.png`.

## 9. `pine_forest`

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: deep old pine forest, thick straight trunks in rows along the left and right edges, two fallen logs at the side foreground, deep moss underfoot, one broad cave mouth under a mass of thick pine roots at the back center, narrow open moss clearing in the center foreground, muted green and brown palette, no decay, no spores.

HOTSPOTS: one cave mouth under thick pine roots at x=0.40..0.60, y=0.34..0.70; keep the entrance unobstructed. No text, no buttons, no icons.
```

Исходник, сохранённый пользователем: `import/old_pine_forest_background_v0.3.0.png`.

## 10. `dead_forest`

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: dead forest of thick barkless grey trunks standing like rough columns, thick fungus mat covering the ground, low spore mist between the trunks, no leaves, no branches, no birds, open grey-green ground in the center, muted grey-green palette.

HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.
```

Исходник, сохранённый пользователем: `import/dead_forest_background_v0.3.0.png`.

## 11. `hunter_camp`

```text
ROLE/PURPOSE: in-game battle background asset for a browser game. ONE wide PNG image only. Not an illustration, not a poster, not a concept sheet, not a map with UI.

ART DIRECTION: gritty post-apocalyptic 2D game background, chunky readable shapes, clean cel shading, limited palette, slightly elevated three-quarter top-down view, horizon in the upper 30 percent, ground plane filling the lower 70 percent. Palette anchors: soot #1a1614, dust #3a322c, ground #2a2420, dark contour #0f0c0a, rust #7a3b2a, spore green #3a5a3a, warning orange #c27a33. Light from the upper-left. Broad silhouettes and large value blocks, no fine texture noise.

COMPOSITION: wide panoramic 2048x820 px, aspect ratio 2.5:1. This is a location scene first, and may also be reused as a battle background. Keep the central horizontal band low-contrast and uncluttered: a 16x8 hex battlefield and character tokens can be drawn on top. Put the detailed skyline, walls, trees and rubble near the top and side edges. No characters, no mobs, no people, no vehicles in the play area.

INTERACTIVE LANDMARKS: the location screen is clickable, like the original TimeZero town views. Reserve clean, broad, readable landmarks for the interactive objects listed for this location: a shop stall or counter, a workshop/forge table, an NPC doorway, a dungeon entrance, a barracks/rest doorway. Each landmark must be a distinct silhouette with an unobstructed rectangle around it; do not hide it behind thin clutter, smoke or another building. Do not draw buttons, hover outlines, icons, labels or arrows on these landmarks: the client will overlay the highlight and the label at runtime. The same scene must still read when these landmarks are darkened for the battle background.

FORBIDDEN OVERLAY: no hex grid, no square grid, no path lines, no arrows, no route markers, no minimap, no labels, no text, no numbers, no icons, no UI panels, no frames, no letterbox bars, no watermark, no baked clickable buttons or hover outlines. Do not bake gameplay information into the background.

STYLE LIMITS: no photorealistic render, no painterly poster, no lens flare, no thin wires, no thin branches, no narrow pipes, no hairline cracks, no micro details. Everything must survive downscaling to 1000x400 px.

LOCATION: small hunter camp in a forest clearing, two heavy patched canvas tents standing left and right of center, low stone fire pit between them, stacked crates and drying racks at the edges, thick pines framing the sides, open packed dirt center, warm brown palette.

HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.
```

---

## Хвосты промтов (12–22)

Короткая форма: общий блок берётся из промта №1 (всё до строки `LOCATION:`), ниже — только `LOCATION` и `HOTSPOTS`. `gen_bg.mjs` собирает промт сам, руками копировать не нужно.

### quiet_domes
LOCATION: abandoned military base under cracked radar domes, one open blast gate in the back wall, mossy concrete, broken antennas, wide empty parade ground, cold grey-green palette.
HOTSPOTS: one wide bunker gate between cracked domes at x=0.40..0.62, y=0.32..0.70; keep the gate unobstructed. No text, no buttons, no icons.

### institute_9
LOCATION: ruined bioinstitute facade, broken glass, collapsed central entrance, thick industrial pipes along the right wall, faint green lab glow inside, soot and rust palette.
HOTSPOTS: one wide laboratory entrance with a broken glass door at x=0.40..0.62, y=0.30..0.70; keep the doorway unobstructed. No text, no buttons, no icons.

### rotten_hollow
LOCATION: spore lowland, giant thick mushrooms, green anomaly glow behind the center, heavy sweet mist, rotten wood and olive palette.
HOTSPOTS: one large spore cave mouth with a green glow at x=0.38..0.62, y=0.30..0.70; keep the mouth unobstructed by mushrooms. No text, no buttons, no icons.

### rusty_factory
LOCATION: rusted factory workshop, wide broken roof, heavy machines and crates at the edges, fog, open concrete floor in the center, rust and coal palette.
HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.

### old_hospital
LOCATION: ruined hospital ward, moldy walls, rows of empty beds along the sides, collapsed ceiling, wide central aisle, sickly green-grey palette.
HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.

### mine_entrance
LOCATION: mine portal framed by thick rusted steel, dark tunnel mouth, stacked crates and a low cover box at the sides, wet black rock, thin strip of grey sky above the ridge.
HOTSPOTS: one large mine portal framed by thick rusted steel at x=0.40..0.62, y=0.28..0.68; keep the dark tunnel mouth unobstructed. No text, no buttons, no icons.

### deep_mine
LOCATION: flooded deep mine drift, black water filling the center, thick timber supports, green spore glow far back, wet rock and coal palette, low ceiling, no sky.
HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.

### coal_pit
LOCATION: open coal pit terraces cut into the ground, wet black walls, heavy timber braces, broken cart and crates at the edges, dark ground, cold blue-black palette, thin overcast sky above the rim.
HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.

### waste_edge
LOCATION: open windswept wasteland, thin rain, scattered broad rocks at the edges, flat horizon, grey sky, low contrast ground in the center.
HOTSPOTS: one deep anomaly pit with a broad safe rim at x=0.38..0.62, y=0.36..0.78; keep the rim unobstructed. No text, no buttons, no icons.

### ash_fields
LOCATION: grey ash fields stretching to the horizon, shallow drifts, broken fence and rubble at the edges, fog, almost monochrome dust palette.
HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.

### bone_yard
LOCATION: field of bleached bones and broad ribs, pale rocks, dry cracked ground, cold overcast light, bone-white and dust palette.
HOTSPOTS: No building hotspots. Keep the center open; this location uses only the travel/character UI outside the art.

---

## Короткие промты для генератора (остаток: 18 картинок)

Длинный блок 12A хорош для ручной работы, но image-модели на нём рисуют гексы, рамки и «токены» — он сам подсказывает им UI. Для `gen_bg.mjs` используется короткая форма: сцена + камера + явные запреты, а стиль задаётся референсом из `import/` (готовые фоны пользователя). Проверено на `ash_fields` (`bytedance-seed/seedream-5-0-flash`, ~$0.018 за кадр).

### hunter_camp
REFS: forest_outpost
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: small hunter camp clearing, two heavy patched canvas tents standing at the left and right thirds, low stone fire pit between them, stacked crates and a drying rack only at the far edges, thick pine trunks framing both sides, packed dirt clearing across the whole center. Camera at standing eye level, horizon line about 30 percent from the top. The lower two thirds stay empty and low-contrast. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no icons.

### quiet_domes
REFS: factory_hub,crossroad
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: abandoned military base under two cracked concrete radar domes, one wide open blast gate set into the back wall at the center, mossy concrete, broken antennas leaning at the sides, wide empty parade ground of cracked slabs filling the lower half, cold grey-green light. Camera at standing eye level, horizon line about 30 percent from the top. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no icons.

### institute_9
REFS: factory_hub,dead_forest
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: ruined bioinstitute facade, collapsed glass entrance in the center with a faint sickly green glow inside, broken window frames, thick industrial pipes running along the right wall, cracked concrete apron in the foreground, soot and rust palette. Camera at standing eye level, horizon line about 30 percent from the top. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no icons.

### rotten_hollow
REFS: old_pine_forest,dead_forest
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: spore lowland, giant thick mushrooms with broad caps standing left and right, a large dark cave mouth with a green glow behind the center, heavy sweet mist, rotten fallen wood and olive moss underfoot, empty mossy ground in the middle. Camera at standing eye level, horizon line about 30 percent from the top. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no icons.

### rusty_factory
REFS: factory_hub
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: interior of a rusted factory workshop, wide broken roof opening above with pale sky, heavy machines and stacked crates only along the left and right walls, fog in the air, empty concrete floor across the whole center and foreground, rust and coal palette. Camera at standing eye level, horizon line about 30 percent from the top. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no icons.

### old_hospital
REFS: factory_hub,dead_forest
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: ruined hospital ward, moldy stained walls, rows of empty metal beds along the left and right sides, collapsed ceiling beams above, wide empty central aisle running to the back, dust and sickly green-grey light. Camera at standing eye level, horizon line about 30 percent from the top. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no icons.

### mine_entrance
REFS: mining_town,crossroad
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: mine portal framed by heavy rusted steel at the center of a black rock wall, dark tunnel mouth, stacked crates and one low cover box at the sides, wet black rock, a thin strip of grey sky above the ridge, open gravel yard in the foreground. Camera at standing eye level, horizon line about 30 percent from the top. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no icons.

### deep_mine
REFS: mining_town,old_pine_forest
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: flooded deep mine drift, black still water filling the center, thick timber supports along both walls, dim green spore glow far back in the tunnel, wet rock and coal, low ceiling, no sky. Camera at standing eye level, horizon line about 30 percent from the top. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no icons.

### coal_pit
REFS: mining_town
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: open coal pit with wide terraced steps cut into wet black walls, heavy timber braces at the sides, one broken cart and crates near the edges, dark empty ground in the center, cold blue-black palette, thin overcast sky above the rim. Camera at standing eye level, horizon line about 30 percent from the top. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no icons.

### waste_edge
REFS: ash_road_clear,crossroad
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: open windswept wasteland in thin rain, one deep anomaly pit with a broad safe rim standing in the back center, scattered broad pale rocks only at the left and right edges, flat horizon, grey sky, empty low-contrast ground across the foreground. Camera at standing eye level, horizon line about 30 percent from the top. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no icons.

### bone_yard
REFS: ash_road_clear,southern_highway
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: field of bleached bones, several broad whale-like rib arcs standing only at the left and right edges, pale rocks, dry cracked ground, cold overcast light, empty pale ground across the whole center and foreground, bone-white and dust palette. Camera at standing eye level, horizon line about 30 percent from the top. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no icons.

### deep_mine_dungeon
REFS: mining_town,old_pine_forest
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: overview of a flooded deep mine level with three connected chambers laid out left to right: a flooded entry corridor, a collapsed pump room with thick timber supports, and a rat nest of bones and rags at the far right. Black water, dim green spore glow, coal and rust palette, open walkable floor in each chamber. Camera at a slight top-down tilt, no drawn connections. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no arrows, no map lines, no icons.

### institute_9_dungeon
REFS: factory_hub,dead_forest
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: overview of a ruined research building level with three connected chambers left to right: a spore-covered lobby, a long decayed laboratory with broken tanks, and a fungal altar chamber at the far right. Cracked concrete, green glow, rusted lab equipment at the edges, open floor in each chamber. Camera at a slight top-down tilt, no drawn connections. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no arrows, no map lines, no icons.

### quiet_domes_ruins
REFS: factory_hub,crossroad
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: overview of an abandoned military base level with three connected zones left to right: an outer concrete checkpoint with barricades, a roofless barracks, and a heavy steel bunker door at the far right. Mossy concrete, broken antennas, cold grey-green palette, open floor in each zone. Camera at a slight top-down tilt, no drawn connections. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no arrows, no map lines, no icons.

### pine_forest_cave
REFS: old_pine_forest,mining_town
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: overview of a frozen cave level under pine roots with three connected chambers left to right: an entrance den with bones on the floor, a wet collapsed passage, and a deep lair with thick roots and ice at the far right. Black rock, ice, dim green fungus light, open floor in each chamber. Camera at a slight top-down tilt, no drawn connections. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no arrows, no map lines, no icons.

### institute_9_lab
REFS: factory_hub,mining_town
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: overview of an underground research lab with four connected zones left to right: a mold-covered airlock, a specimen corridor with broken glass tanks, a reactor hall with heavy machines, and a hulking beast lair at the far right. Teal-green emergency light, rust and concrete, open floor in each zone. Camera at a slight top-down tilt, no drawn connections. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no arrows, no map lines, no icons.

### waste_edge_pit
REFS: ash_road_clear,old_pine_forest
PROMPT: Wide panoramic 2.5:1 painted game background, same style, palette and rendering as the reference image. Scene: overview of a deep anomaly pit with three connected zones left to right: the top rim and a long slope down, a rotten bottom with green seepage pools, and a beast lair opening in the far right wall. Cracked earth, spore glow, dark brown and sickly green palette, open ground in each zone. Camera at a slight top-down tilt, no drawn connections. No characters, no people, no creatures, no text, no letters, no UI, no frames, no inset panels, no grid, no hexagons, no arrows, no map lines, no icons.

---

## Статус генерации (01.12.2026)

Всё, что ниже, сгенерировано через `gen_bg.mjs` (`bytedance-seed/seedream-5-0-flash`, 21:9, 2K, референсы из `import/`), сжато `crop_bg.py` до 2048×816 и положено в `client/assets/battle-bg/`. Суммарно потрачено ~$0.75. Правки в игру (подключение фонов к экрану боя) ещё не делались.

Локации: 12 сгенерированы — `hunter_camp`, `quiet_domes`, `institute_9`, `rotten_hollow`, `rusty_factory`, `old_hospital`, `mine_entrance`, `deep_mine`, `coal_pit`, `waste_edge`, `ash_fields`, `bone_yard`. Плюс 10 ручных фонов пользователя = все 22 локации закрыты.

Данжи: 6 файлов есть, но годными считаю 2 — `quiet_domes_ruins`, `waste_edge_pit`. Остальные 4 (`deep_mine_dungeon`, `institute_9_dungeon`, `pine_forest_cave`, `institute_9_lab`) модель нарисовала как отдельные комнаты-плитки на чёрном фоне; для клиента нужна единая непрерывная сцена. Это лечится одной перегенерацией с фразой «one continuous scene, rooms connected by visible floor, no isolated panels, no black gaps» — делать по команде, деньги не тратились.

Технические заметки:

- `seedream-5-0-flash` на симметричной композиции рисует шов-трещину по центру; лечится строкой `Asymmetric composition, no vertical symmetry, no mirror axis` (уже вписана в `STYLE_TAIL` скрипта).
- Длинный блок 12A для генерации не годится: слова «hex battlefield» и «character tokens» модель понимает буквально и рисует гексы и рамки. Для генератора используйте короткие промты из раздела выше.
- `gemini-2.5-flash-image` даёт чистый кадр без шва, но заметно более «глянцевый» стиль и в 2 раза дороже ($0.039); `flux-3-image-klein` ($0.014) игнорирует запреты и рисует лавки/двери где угодно.

## v1.96.1: `caravan_stop` (Dragon Port techno re-theme)

Generated via the Qwen chat (square 1:1), then cropped to a 2.5:1 band
(top=150 of 583 px source) and brightened 1.22. Working prompt: fortified
techno-trade city of the Red Dragon clan — wall skyline with dragon banners
and a teal Tesla-coil pylon along the top of the middle band, both market
awnings and the glowing barracks doorway inside the band (40-65% height),
top 30% only hazy sky, bottom 35% empty packed dirt. Palette anchors as in
the original prompts plus teal glow #6ad0e0. Composition constraint matters:
with a square source and 2.5:1 crop, every landmark must be requested inside
the middle band or the crop will cut it.

## v1.96.1: teleport pad sprite

Single object on flat #FF00FF, round rusted platform with a teal energy ring,
four thick pylons and a generator box, orange stripes, no purple glow (only
cyan-teal), ~70% of frame. Cut with a plain magenta distance key (do NOT use
sprite_tools.sheet_alpha unmix on light-background screenshots — it darkens
and tints the prop).

## v1.96.1: `ash_fields` (Institute of Reactor Materials re-theme)

Square source via the Qwen chat: fortified pre-war reactor research institute
— concrete dome with cooling tower, teal glow in vents, walls with sandbags,
watchtower, cargo crane, empty courtyard center (reserved for the teleport
pad). Crop 2.5:1 with top=90 of the 583px square (top=150 clips the dome),
brightness 1.22, color 1.06. Original in `import/institute_square_raw.png`.

GUI automation update: the desktop is 1.25x scaled — `gui_ctl` click/move
coordinates are LOGICAL (physical screenshot px / 1.25). Clicking physical
coords silently misses. The chat input focus needs an explicit click at
logical (720, 750) in the current window layout; Enter only sends after that
click focused the editor. If a terminal overlaps Firefox, alt+tab first — a
`send` typed into the terminal lands in the agent TUI prompt.
