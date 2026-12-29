# client-v087-compact-windows.test.js — companion

jsdom suite pinning v0.87 the compact contracts board and v0.89 layout
regressions.

- Board: tabs, search, a visible lock reason on locked contracts, and a
  two-step abandon confirmation.
- v0.89 fixes: layout regressions pinned so the compact window geometry does
  not drift back.

Gotchas: mocked API, i18n from disk; the two-step abandon flow is a deliberate
anti-misclick UX.
