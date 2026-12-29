# nearby-chat.js

Local chat docked in the top half of the nearby ("Surroundings") rail panel: channel tabs (local/faction), log, input; the player list stays below. History loads over REST, live lines arrive via `onChat` (`/ws/player`), sending is a REST POST.

- `ensureNearbyChat(locationId)` — builds the dock once, caches it at module level so nearby repaints keep log, scroll and input. Re-invocations reload local history when the location changed.
- `setNearbyChatLocation(locationId)` — stores the mounted location on `dataset.locationId`; pushes from other local rooms are filtered out.
- `disposeNearbyChat()` — unsubscribes from the WS and clears module caches.

Rendering: bot lines come from i18n templates (`bot.template` + params, every viewer reads their own language); `itemKey` params are translated. A message `link` turns the referenced player's name into a button that dispatches a `nearby-chat-link` CustomEvent (the nearby panel highlights the row). Rows cap at `MAX_ROWS` (60) and auto-scroll to the latest row via the `.nearby-chat-log` scroll container. Errors: 429 → rate-limit key, `empty_message`/`not_member` mapped, else generic load error.

Gotchas:
- Both channel logs exist simultaneously in the DOM; visibility is toggled, so per-channel scroll is preserved.
- The scrolling element is `.nearby-chat-log`, not `.nearby-chat-messages`; `scrollLogToLatest` scrolls the log only when the appended list is the active channel.
- Clicking a channel tab refetches history; faction chat is membership-gated server-side (`not_member`).
- Author fallback chain: `fromNameKey` (translated NPC) → `fromName` → system label.
- Chat typography is intentionally compact (11px body, 10px time, 11px input) because the dock is a 300px rail.
- The send button is a flat inline SVG (no PNG asset, no `.btn` frame): transparent background, accent-colored arrow at 26x26.
