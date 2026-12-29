Pins field dismantling and item dismantle rules.

- Dismantling works on the road and reports `workshop.canDismantle: true`.
- A whole stack is salvaged in one request and clamped to the stack size.
- Misc junk/supplies (`chemicals`, `old_coin`, `energy_cell`, `rat_pelt`) and every ammo type can be dismantled, including partially spent packs.
- Equipped gear and raw resources are still rejected.

Fixtures: port-0 Fastify (inventory routes), `:memory:` DB, fs-loaded `data/`.

Gotcha: partial ammo packs are removed per pack like full ones; yields stay bounded by vendor value through `dismantleYield`.
