# client-missions.test.js — companion

jsdom suite pinning v0.6 the enlistment-office screen: mission list,
application and room progress.

- Listing: only the current office's missions show, with rewards and fee;
  localized kit/item rewards and a visible lock reason.
- Gating: requirements failing disable the application and show the reason; a
  cooling mission shows the remaining cooldown time.
- Run flow: room progress renders with the no-skill-growth warning during a
  run; applying goes through the API and re-renders; starting the room battle
  hands the battle id to the router.

Gotchas: `vi.mock` on the api module via `importOriginal`, i18n from disk;
skills never grow in mission battles — the UI warning is pinned here.
