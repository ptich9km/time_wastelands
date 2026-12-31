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

v1.96.2: the quickbar is seven slots — weapon, medkit, food (first consumable
with `effect.foodBuff`, eats via `useItem`), three abilities (keys 4-6), end
turn (key 7). Digit hotkeys now accept 1-7.

v1.97 battle dock rework: the in-flow `.battle-actions` panel is gone. A
`.battle-dock` overlay is pinned to the bottom edge of `battle-main` (which is
`position: relative`): hint, error, items picker (all absolute above the bar)
and the plan bar. The quickbar has 20 slots in five `.battle-qb-group` trays
(2 px inside, 8 px between groups): dynamic slots 1-6 (weapon/medkit/food/3
abilities), 12 static `.battle-qb-slot` cubes carrying `data-action`
(4 stances, shoot/ground/flare/throw, reload/aim/item/weapon) so the shared
`.battle-btn` click handler and the enable/cost updater work unchanged, and
the last tray with the dynamic end-turn slot 7 + tactical. Digit hotkeys stay
1-7 (`activateQuickSlot` is semantic, not DOM-index based). `quickSlots`
selects only `[data-quick-slot]`. The side column is an absolute overlay on
the field: participants team panel always visible, log is a collapsible
`.battle-log-panel` dropdown toggled by `[data-log-toggle]` (a `has-new` dot
marks unread entries; the button must NOT carry the `battle-card-tool` class
or the availability updater disables it — `availability['']` is undefined).

v1.97.1: tactical moved back to the character card only (no dock slot);
psi bar (`.psi-bar`) added under the hp bar for participants exposing
psi/psiMax; slot cubes grew 49→56 px (+15%).

v1.97.6: WS-driven full-map rebuilds are deduplicated. `stateFingerprint()`
hashes the gameplay-visible state (status, round, current actor, log length +
last entry createdAt, obstacle count, per-participant hex/ap/hp/hpMax/
position/moveSeq/escapeProgress). `applyState()` skips the redraw when the
incoming broadcast equals the state already on screen (`lastDrawnFingerprint`
is stamped at the end of `redraw()`); `redrawIfChanged()` guards the
post-move `finally` redraw and the invalid-action redraw in `performAction`.
Direct `redraw()` calls stay for real UI changes (mode/highlights). One
player move step now costs one rebuild instead of two (~80 ms long task +
full-board repaint each on the v1.97 full-bleed board). Note: rAF-based
coalescing was tried and dropped — jsdom's rAF stub never fires, breaking
tests.

v1.98 note: mastery perk AP discounts arrive already baked into
state.apCosts (buildBattleState), so the client needs no discount logic.

v1.99: HoMM3-style reach shading. `syncReach(state)` runs on every state
apply: while the battle is active and it is the local player's turn, it keeps
`ui.reach = { key, set }` loaded via `getBattleHighlight(battleId, 'move')`.
The cache key is actor id + AP + stance + hex, so any stance change or step
re-fetches once; stale in-flight answers are dropped. `ui.reach` is separate
from `ui.reachable` (the explicit move-mode highlight) so clearMode() after a
move does not blank the shading. Updates go through `mapView.setReach(...)` which toggles classes per hex
polygon in place — a full redraw here rebuilt the SVG mid-walk and snapped
walkers (mob move paths are consumed via moveSeq, so a rebuild teleports
them). The renderer passes `ui.reachable ?? ui.reach`
as `highlight.reachable`; hex-render dims everything outside the set (see
`.hex.dim`). The server prices movement for the current stance
(apCosts.moveStand 4 / moveCrouch 6 / moveRun 2), so the lit zone follows the
pose.

v1.99.3: crate/forage loot popup. `detectEffects` derives a `loot` effect from
fresh log entries whose meta carries `itemId` + numeric `qty` (crate_opened,
forage_gathered — the barrier throw has itemId but no qty, so it never floats).
The handler shows a gold `loot-label` float (`+qty× item`) over the looter's
hex with the sale jingle, matching how damage numbers read.

v1.99.7: moveToHex sends one `movePath` action (whole BFS path) instead of a
doAction per hex; input stays busy for path.length * PLAYER_MOVE_MS so the
token cannot be reordered mid-tween. Tactical plan cost/label treat movePath
as steps x move cost.
