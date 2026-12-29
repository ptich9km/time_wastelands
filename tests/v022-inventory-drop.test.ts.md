Pins the inventory drop endpoint.

- Dropping part of a resource stack reduces qty; dropping the remainder deletes the row.
- Omitting qty drops the whole row; an unequipped soulbound item can be dropped.
- Equipped gear, invalid quantities and missing rows are refused.

Fixtures: port-0 Fastify (inventory routes), :memory: DB, fs-loaded data. Small regression suite over quantity semantics.
