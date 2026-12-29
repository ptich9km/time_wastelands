# client-v140-bound-gear.test.js — companion

jsdom suite pinning v1.40 bound-gear display, amended by v1.78 salvage rules.

- Inventory detail and hover card show a bound item together with its owner.
- v1.78: a personal piece stays repairable while worn and still droppable;
  only salvage (handing the item's material value to somebody else) stays
  locked.
- A worn instance stays out of the backpack grid so it cannot read as a
  second copy of itself.

Gotchas: mocked API, i18n from disk; `bound_to` blocks transfer paths only —
repair/drop must not be gated by it.
