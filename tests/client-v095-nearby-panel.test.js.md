# client-v095-nearby-panel.test.js — companion

jsdom suite pinning v0.95 the compact location observation panel.

- Observation rows render compactly with role/opportunity hints per actor.
- Trader and miner trade modals open for actors and agents.
- Right-rail edge offsets and panel side padding are pinned at 8px (2 mm).

Gotchas: mocked API, i18n from disk; a single describe block covering the
whole panel — row types (human, agent) drive different modal wiring.
