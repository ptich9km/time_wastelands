# client-combat-ui.test.js — companion

jsdom suite pinning v0.99 item-card combat stats and the v1.59 compact armor
protection block.

- Tooltips: pellets shown for shotguns, laser/plasma/Gauss damage-family
  hints, and separate physical/energy/radiation armor values via
  `itemStatsText`/`armorStatsHtml`.
- v1.59 compact block: icon rows with white physical, blue energy and green
  radiation values; `statBuffed`/`statDebuffed` coloring helpers.
- Asset contract: seven 32x32 RGBA type icons on disk plus the type colors in
  CSS.

Fixtures/gotchas: real i18n dictionaries are loaded (fs) so missing keys fail;
uses `setLang`/`t` from the client i18n module.
