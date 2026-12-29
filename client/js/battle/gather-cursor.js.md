# gather-cursor.js

Dynamic gathering cursor for battlefield resources (v0.71: mushrooms, herbs, wood, loot crates). Art lives in `/assets/cursors/gather/`; the cursor changes with hover state — far (walk closer), blocked (not enough AP), ready (animated 4-frame glow loop set by battle-map.js).

Exports:
- `GATHER_CURSOR_HOTSPOT` (`'2 2'`), `GATHER_CURSOR_FRAME_MS` (140), `GATHER_CURSOR_KEYS`.
- `gatherCursorState(input)` — pure resolver: null unless hovered+ready+idle mode; `distance > 1` → far, `ap < cost` → blocked, else ready. Pure so tests skip the browser.
- `gatherCursorKey(itemId)` — item id → art set; unknown forageables reuse the mushroom set.
- `gatherCursorUrl(itemId, mode, frame)` / `gatherCursorCss(itemId, mode, frame)` — CSS `cursor:` value for the mode/frame.
- `gatherCursorPreloadUrls()` — all frames for prewarming.
