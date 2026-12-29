# client-v094-compact-ui.test.js — companion

jsdom suite pinning v0.94 compact art-first quest log and contract board, plus
the helper robot guide.

- Compact quest log: art-first cards with condensed rows replacing the old
  list.
- Compact contract board: same treatment for contracts.
- Helper robot mechanics/hotkey guide: reachable both from NPC dialog and the
  city rail.

Gotchas: mocked API, i18n from disk, three describe blocks sharing a mock
surface; the dual entry points for the guide are pinned — removing either
route fails.
