Pins the strategic world simulation (faction resources, control, diplomacy).

- Faction resources, location control and diplomacy are seeded; factions expand into neutral ground outside the player bubble and never capture inside it.
- Locations added after the first seed get strategy rows; neutral militia backfills once for pre-feature saves.
- A new war can start after a truce; catch-up ticks are bounded (no unbounded simulation after long pauses).

Fixtures: :memory: DB, strategy seeding/tick helpers, fs-loaded data/i18n; no HTTP server.
