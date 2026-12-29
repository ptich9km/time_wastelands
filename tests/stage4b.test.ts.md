Pins the starter kit and inventory repo/API semantics.

- Starter kit: pipe + leather jacket equipped, two medkits in the backpack; one-time backfill for legacy rows; no-op on an empty DB.
- Inventory repo: stack upsert, equipped rows never merge, removal at qty 0, slot-exclusive equip, requirement checks with `missing` details, unequip states.
- API: 404 without a character, equip/unequip round-trip, `not_equippable` and `requirements_not_met` error codes.

Fixtures: port-0 Fastify (character+inventory routes), :memory: DB, data fs-loaded via the schema loader.
