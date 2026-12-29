# client-battle-icons.test.js — companion

Node-only client suite pinning v0.53 battle HUD art (art_extraction/43).

- Asset contract: every weapon/action icon and every aim cursor ships as a
  32x32 RGBA PNG under `client/assets/icons/ui` and `client/assets/cursors`.
- Stylesheet wiring: cursors and the weapons overlay load icons by URL from
  CSS, so the suite checks the hook points too.

Gotchas: a missing or mis-sized file silently renders an empty box in game —
that is exactly what this suite prevents; `fs`-loaded, no jsdom needed.
