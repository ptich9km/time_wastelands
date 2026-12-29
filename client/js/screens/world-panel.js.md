# world-panel.js

Right-rail "world" panel: scenario-master activities (max 3) plus active mine-boss rows; solo battles can be joined directly from the rail.

- `renderWorldPanel(options)` — async; builds/reuses the panel in `ensureRightRail().world`, paints once, then refreshes every 15 s via `setInterval`. Options: `onBattle(battleId)`, `onOpenFeed()`.
- `disposeWorldPanel()` — bumps generation, clears the timer, removes the panel element.

Rows: `solo_battle` gets a Join button → `joinActivity(id, getLang())`; 200 with `data.battle.id` calls `onBattle`, otherwise the button re-arms and an error line is appended (`ui.world.error.unavailable` for 409/400, else `ui.world.error.join`). Other kinds get a "more" link to the feed. Boss rows (`data.bosses`) are display-only with a feed link. `timeLeft` renders minutes remaining from `expiresAt`.

Gotchas:
- Generation counter + `panel.isConnected` guard stale paints and timers; the timer self-disposes if the panel is detached.
- The connected panel element is reused across screens to avoid rail flicker.
- Activity i18n keys (`titleKey`, `descriptionKey`, `locationNameKey`) come from the server and accept a `{ location }` interpolation param.
- Only the first `MAX_ITEMS` (3) activities are shown; the feed holds the rest.
