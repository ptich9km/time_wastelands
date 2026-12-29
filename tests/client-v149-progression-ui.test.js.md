# client-v149-progression-ui.test.js — companion

jsdom suite pinning v1.49 progression UI hooks.

- Repair: an irreversible-repair warning appears (repair permanently degrades
  `repairedMaxDurability`); bound junk can be retired.
- Quest abandon UI from the character sheet.
- Paid stat/perk respec buttons on the character screen.

Gotchas: mocked API, i18n from disk; the warning copy pins the standing rule
that repair degradation is never softened.
