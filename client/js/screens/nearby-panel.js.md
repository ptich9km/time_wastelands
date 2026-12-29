# nearby-panel.js

Right-rail "players nearby" panel: lists actors at the location (players,
NPCs, patrols) with roles, reputation and a context menu (trade, battle,
chat, robot dialog). Docked into the right rail; hidden outside locations.

## Exports

- `NEARBY_REFRESH_MS` (3 s) — light polling period.
- `renderNearbyPanel(loc, options)` — entry point; starts the refresh loop.
- `disposeNearbyPanel()` — required timer cleanup when leaving the screen.

## Key internal functions

- `nearbySignature(loc)` — data fingerprint: if the roster/states have not
  changed, the DOM is not rebuilt (no flicker, no menu resets).
- `startNearbyRefresh` / `stopNearbyRefresh` — timer control.
- `buildRow` — one actor row: rank (`actorRank`), role and hints
  (`roleLabelKey`/`roleHintKey`), trade permission (`canTradeNearby`,
  reputation-aware), battle lookup (`battleForActor`).
- `openNearbyMenu` / `closeNearbyMenu` — click context menu.
- `ensureTooltip` / `bindTooltip` / `hideTooltip` — one shared tooltip.
- `bindChatLinks` — chat docked in the rail.

## Interactions

- `ensureRightRail` — rail container; the city card is built by
  `buildCityPanel` and sits right after the chat in the rail (pinned by
  `tests/client-city-rail.test.js`).
- Called from `location.js`; screen errors surface inside the card.

## Gotchas

- Always call `disposeNearbyPanel()` when leaving the screen — otherwise
  the timer keeps polling and builds DOM in a detached tree.
- Reputation trade restrictions must mirror the server logic — the client
  check is UX only; the server validates on its own.
- Outlaw actors keep the flashing `.actor-outlaw` row and the tooltip line
  (`ui.location.players.outlaw`); the inline `Murderer` text label was removed
  because the chat row already blinks for player killers.
