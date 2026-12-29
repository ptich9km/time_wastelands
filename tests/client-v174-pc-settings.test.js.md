# client-v174-pc-settings.test.js — companion

jsdom suite pinning v1.74 parental-control settings placement.

- Settings moved to the account screen behind a PIN; the character sheet has
  no settings affordance.
- The character-select gear opens a PIN modal whose verification is
  server-side.
- The settings screen reuses the verified PIN for its protected saves.

Gotchas: mocked API, i18n from disk; the absence of settings entry points on
non-account screens is deliberately pinned.
