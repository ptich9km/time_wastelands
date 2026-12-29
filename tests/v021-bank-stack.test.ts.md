Pins bank deposit/withdrawal stack merging.

- A withdrawn stack merges into an existing inventory row instead of duplicating it.
- Deposits merge into an existing bank stack; loose ammo rounds combine when packs merge.
- Merging works through the bank API as well; weapons stay separate instances (unique gear never merges).

Fixtures: port-0 Fastify (bank routes), :memory: DB, fs-loaded data/i18n.
