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

v1.97: forage patches render at 0.5 hex (boot-high props) instead of 0.82 —
the old size read as wall-high obstacles.

v1.99.2: forage patches grew to 0.48 hex (from the v1.97.1 0.38) — the sprite art fills its
whole frame, so even 0.5 read wall-high. Obstacle sprites still draw at 1.2
hex (walls/trees are meant to tower).

v1.97.2 TZ scale rework (docs/battle-ux-reference.md): the hex is a foot
tile, not a container. `--map-height-ratio = map.height / 20` (floor 0.25) —
~20 rows visible, hexes ~2.4x smaller. Sprites overflow upward instead of
fitting into the hex: player/NPC box `hexSize * 4.4`, mobs `scale * 3.4`,
robots `1.1 * 3.4`, bosses `boss.scale * 2.6`, all anchored `y = -0.9*size`
(feet at the hex, head two rows above).

v1.97.3 review pass: token factors halved (player/NPC 2.2, mobs/robots x1.7,
boss x1.4), anchor `y = hexSize*0.4 - size` puts feet on the hex. Obstacles:
v1.99.2: tall 2.2, low 1.3, bush (spore mushroom, blocks nothing) 0.85;
one sprite per
cluster, bottom edge at hex bottom. Sprites render pixelated.

v1.97.4 obstacles: per-cell `rotate` (deg, around the sprite ground point at
hex bottom), `scale`, `flip` from the server are applied to obstacle sprites;
tree = 4.4 hexes (~2 human heights), tall 2.2, low 1.3, bush 0.85.

v1.97.5: hex scale is computed from the window: screenHexSize =
min(vw/(30*sqrt(3)), vh/30.5) — the biggest hex at which 30 columns fit the
screen width and 20 rows fit the screen height. --map-height-ratio is now the
board's real pixel height / viewport height (battle.css: height = 100%*ratio).
v1.97.4 rotate/scale/flip composition reverted (rotation flattened isometric
sprites); tree height 4.4 hexes kept.

v1.99: HoMM3 reach shading without redraws. `setReach({ reach, actorKey } | null)`
toggles `dim`/`reachable` classes on `polyByKey` polygons in place
(`applyReachShade`); `reachShadeDrawn` tracks whether the last draw applied
reach classes from an explicit highlight (move mode owns the classes then).
Never call a full `draw()` for shading: a rebuild mid-walk consumes mob
moveSeq paths and snaps tokens to their destination hex.

v1.99.7: freshMoves (moveSeq guard) covers players too. A player route of 2+
hexes arms the walk clip on the anim controller and replays the route with a
plain transform tween (animateMobPath), replacing the per-hex lastPlayerHex
tween; scheduleWalkReset falls back to the stance base after the route
duration. The npc animateNpcPath branch excludes kind 'player' — the local
player token keeps its anim-controller frames.
