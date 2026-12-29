# right-rail.js

Shared fixed right rail: three stacked slots — nearby players, world activity, quest log — so the world section always stays above the quest log regardless of render order.

- `ensureRightRail()` — returns `{ rail, nearby, world, quest }`; creates the `<aside class="right-rail">` and appends it to `document.body` on first use.
- `resetRightRail()` — removes the rail and clears module slots (called on logout/screen resets).

Gotchas:
- Module-level singleton: if a full body replacement orphans the old rail, `ensureRightRail()` detects `!rail.isConnected` and rebuilds, repointing the slots — always use its return value, never cache slots elsewhere.
- Consumers (world-panel, quest-tracker, nearby-panel) render into their slot; order inside the rail is fixed by construction, not by call order.
