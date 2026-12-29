# main.js

SPA entry point: boot sequence, language init, screen router, browser history and the right rail. `index.html` loads this module; it routes all screens in `client/js/screens/*` and owns the topbar / game-nav / right-rail layout.

Key parts:
- `go(name, param, options)` — central navigation: swaps screen, pushes history state, syncs the URL, restores scroll; per-screen view state is remembered by `viewKey(name, param)` so back/forward restores the last screen.
- `renderCurrent()` — giant screen switch; each screen gets callbacks (`onBattle`, `onResult`, `onLogout`, …) that route deeper transitions back through `go()`.
- Boot: tab lock → health check → auth (`getAuthMe`) → parental pin gate → character resume → `resumeScreen()` or default screen; lobby invite URLs are honored (`inviteLobbyFromUrl`).
- Owns the right rail (`refreshRightRail`, `resetRightRail`), quest tracker, world/nearby panels, topbar refresh (no dedicated chronicle button: the feed opens from the world panel footer), arena battle start, travel-result handling and interlude/invite subscriptions from `player-events.js`.

Invariants:
- The first tab holds the game; blocked tabs show only the tab-lock overlay.
- All user-visible strings via `t()`; language switch re-renders the current screen.
- Screens are dispose-and-recreate: `dispose*` callbacks must run on leave or stale WS/pollers leak.
