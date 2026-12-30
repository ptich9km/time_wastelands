# client-screens.test.js — companion

The largest jsdom suite (~90 tests): DOM-level pins for the framework-free
screens — what the user sees and the click -> API -> re-render loop, without a
real server. i18n uses the real RU dictionary so missing keys fail tests.

- Character screen (stats, equipment, buffs); inventory filters; perks screen.
- Shop screen incl. department flows; craft screen with real-time jobs;
  workshop training tab.
- Location arena entry; travel encounter; world activity rail and chronicle
  (incl. v0.72 outlaw chronicle and nearby markers; the nearby outlaw row
  flashes and keeps its tooltip without an inline Murderer label).
- Mine map; bank partial stacks; v0.70 food crafting UI and the buff bar.

Gotchas: huge `vi.hoisted` mock surface at the top — new API methods must be
added there; async renders must settle before assertions; keep new screen
behavior in its own focused suite when possible, this file is for shared
screen-wide flows.

v1.96.1: the teleport route row is the compact destination picker — name plus
faction territory and fee sub-line (`ui.teleport.territory_fee`), not the old
single-line `ui.teleport.route` format.
