# client-faction.test.js — companion

jsdom suite pinning the faction status panel's membership lifecycle.

- Joining replaces the "neutral" message with the faction; leaving restores
  the neutral text and join buttons.
- Reloading while joined renders the joined faction instead of neutral text.
- Circles: any character can join a circle for 15 army tags and the panel
  marks it joined (circles are separate from the territorial faction).

Gotchas: mocked API, i18n from disk, DOM assertions; the neutral-text restore
contract guards the panel against getting stuck after leave.
