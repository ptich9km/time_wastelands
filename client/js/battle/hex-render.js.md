# hex-render.js

Pure SVG renderer for the battle board. Knows only geometry and graphics:
it holds no battle state and sends no actions — that is `battle-map.js`'s
job, which calls `hexRender()` on every WebSocket update.

## Exports

- `HEX_Y_SCALE` (0.8) — vertical flattening of hexes, kept in sync with
  `hex.js`.
- `hexRender(container, params)` — main entry point: full board redraw
  into the container. `params` carries the battle state, board size, mode
  (move/shoot), current actor, movement path and highlights.

## Internal layout (draw order)

1. `drawTerrain` — procedural tile background from a location seed +
   `terrainPalette`; optionally `drawBackground` with a ready biome image.
2. `drawCaravanTruck` and decals (`decalFor` from `weapon-effects.js`) —
   persistent battle marks.
3. `drawAreaEffects` — telegraph / area-effect zones.
4. Participant tokens: `svgSprite` picks a sprite from the sets
   (player/mob/boss/robot), `appendTokenEffects` draws statuses on top.
5. Transient VFX (`appendFireFx`, `appendSmokeFx`, frames from
   `vfx-sprites.js`) live in a separate layer so redraws of persistent
   layers never replay them.

## Gotchas

- The board is rebuilt from scratch on every WS update: anything that must
  persist between frames (walking, flashes) is passed via `params`
  (`movePath`, `moveSeq`) or drawn in the transient layer. Never call
  `hexRender` on hover paths — it rescales the viewport-fitted board.
- Enemy routes are consumed once via `moveSeq` (guard in `battle-map.js`);
  replaying an old path re-plays the walk tween.
- Client geometry is a manual port of server `hex.ts`/`los.ts`; changes to
  `hex.js` must be mirrored on the server (`tests/client-hex-parity.test.js`
  pins the parity).
