Pins world sectors: assignment, level ranges and safe-zone rules.

- Every location belongs to exactly one sector; the free city alone occupies the central safe sector; each faction base has its own sector with the teleport hub neutral.
- An unassigned location or unknown sector is rejected; each sector derives a level range from its locations.
- Actor and agent attacks in the central safe zone are refused and it is never captured.

Fixtures: port-0 Fastify (world+actor+agent routes), :memory: DB, strategy + agent tick seeding, fs-loaded data (crossValidate).
