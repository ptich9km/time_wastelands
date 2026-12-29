# client-v097-compact-ui.test.js — companion

jsdom suite pinning v0.97 compact UI: top-nav faction/lobby entries, compact
faction/lobby windows, the unified three-department shop with embedded Perks
tab — plus v0.98 Integral lab and v1.51 city library shop departments.

- Top navigation adds faction/lobby entries; compact windows replace full
  screens; the Perks tab is embedded; the duplicate chronicle topbar button is
  absent.
- Unified shop: three departments share one screen; the Integral lab
  department (v0.98) and city library department (v1.51) slot into the same
  structure.
- Art/styles: compact UI assets and CSS hooks are pinned.

Gotchas: 13 tests over a large mock surface, fs checks for art; economy-sensitive
shop data must be passed with `worldEvents: undefined` in any server-side
extension of these departments or pinned prices shift.
