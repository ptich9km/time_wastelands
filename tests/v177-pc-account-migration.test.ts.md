Pins parental-control account migration on old saves.

- `openDb` succeeds when an old save lacks every parental column (explicit migration required).
- A legacy per-character setting copies into the owning account.

Fixtures: :memory: DB with hand-built legacy schema; pure migration test, no server. Gotcha: pins the openDb ALTER-migration contract.
