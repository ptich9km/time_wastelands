# battle-map.js

The battle screen: receives WS state updates, builds the participants /
log / command panels and renders the board through `hex-render.js`. Single
source of truth for battle UI state.

## Exports

- `renderBattleMap(container, battleId, options)` — screen entry point
  (routed from `main.js`): subscribes to the battle WS, builds the DOM,
  runs the update loop. The "Abandon battle" button was removed in v1.96:
  leaving an active battle happens via the escape zone, and a resolved
  battle exits through the result overlay's return button
  (`battle-result.js`); the server `/abandon` and `/leave` endpoints stay.
- `detectEffects(previous, next, options)` — diffs two states; returns
  animations/sounds. **Rule: no HP/log delta means no effect**; explosions
  come from `meta.blast`, never from matching translated log text.
- `atmosphereFor(biome, weather)` — scene atmosphere parameters.

## Key internal functions

- `renderParticipants` — roster for both sides (HP bars, statuses, current
  actor); dead enemies leave the roster once the round advances.
- `damageForParticipant` / `parseDamage` — parse log entries into per-
  participant damage.
- `apCostOf` / `shootApOf` — AP costs come only from `state.apCosts`
  (a copy of `battle.json`); there is no local AP table here and none
  may be reintroduced.
- `renderLog` / `makeLogLine` — log and command tabs.

## Interactions

- Hex clicks: direct movement, shooting via the floating zone picker
  (4 zones with body-part art), abilities fire on a second click on the
  same hex, tactical mode queues actions and submits one batch.
- Sprites/art: `player/mob/boss/robot-sprites.js`, backgrounds from
  `backgrounds.js`, VFX from `vfx-sprites.js`. Exit: `showBattleResult`.

## Gotchas

- The map SVG is rebuilt on every update: transient VFX live in a separate
  layer; persistent marks are re-appended from data arrays.
- Status lines (`.battle-hint`, `.battle-error`) reserve one fixed line even
  when empty; banners/plan bars are absolute overlays. Any in-flow height
  change rescales the viewport-fitted board.
- Do not redraw after the WS state of a player move — it snaps the walk
  tween; player movement is animated client-side.
- End-turn confirmation (double press of E, including Russian layout) is
  dropped when the player reloads instead.
- Escape zone: leftmost column (q=0) with a green glow — see the
  `ESCAPE_ROUNDS` rule on the server side.
