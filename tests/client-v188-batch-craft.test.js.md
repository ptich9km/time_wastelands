# client-v188-batch-craft.test.js — companion

jsdom suite pinning v1.88 batch controls on the workbench and bulk salvage.

- Instant recipes offer a unit field with a "max" shortcut, so a 140-unit pile
  is crafted in one click.
- Timed recipes and one-use blueprints keep producing exactly one thing.
- Bulk salvage: a stacked item in the inventory card can be salvaged with the
  same batch controls.

Gotchas: mocked API, i18n from disk; the one-output rule for timed recipes
and scrolls is a standing invariant — batch UI must not bypass it.
