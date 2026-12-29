Pins character cleanup of location POIs.

- Deleting a character removes the POIs it materialized at its location.

Fixtures: :memory: DB, deleteCharacter + POI repos, fs-loaded data. Single-case regression suite.
