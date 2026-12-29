# client-v170-armor-upgrades.test.js — companion

jsdom suite pinning v1.70 armor plate upgrades in the workshop and inventory.

- Workshop: the armor plate schematic UI installs torso plates
  (asbestos/titanium/lead) and lens variant slots.
- Inventory: plate lines render in the item detail for plated torso armor.

Gotchas: mocked API, i18n from disk; plates live in legacy upgrade columns
server-side — the UI must keep reading the same upgrade shape.
