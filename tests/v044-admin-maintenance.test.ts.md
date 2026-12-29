Pins admin maintenance operations against a temp-file DB.

- A full backup opens with the same accounts and characters; the character backup keeps only character data.
- Economy wipe keeps accounts and progression but clears goods and bots, and re-grants the recovery kit to characters past wake_up.
- Full wipe keeps accounts but removes characters and sessions; characters restore from a character backup and sessions drop.

Fixtures: file-backed SQLite in a temp dir (not :memory: - backups are copied files), fs-loaded data, `registerAccount` helper.
