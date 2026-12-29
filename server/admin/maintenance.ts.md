# server/admin/maintenance.ts

Purpose and role: v0.44 backups, wipes and character restore as plain SQLite
operations, shared by the console, scripts and tests.

## Exports

- `DEFAULT_BACKUP_DIR` — `BACKUP_DIR` env or `backups/`; `ensureBackupDir`.
- `backupFull(db, dir?)` — online snapshot via `VACUUM INTO` (WAL included).
- `backupCharacters(db, dir?)` — full VACUUM snapshot, then deletes in the
  copy everything outside `CHARACTER_ROOT_TABLES` (accounts, sessions, meta,
  characters, character_portraits) plus every table having a `character_id`
  column; finished with a `VACUUM`.
- `wipeFull(db)` — deletes every table except `accounts` (foreign keys off),
  then WAL checkpoint.
- `wipeEconomy(db)` — clears sessions + `ECONOMY_TABLES` (goods, banks,
  contracts, runs, shops, bots, world chronicle, prosperity), zeroes money,
  clamps HP, grants `ECONOMY_RECOVERY_KIT` (rusty_pipe/leather_jacket/
  duffel_bag/bandages) to characters who already turned in `wake_up` — without
  it they could not fight or earn money — and deletes the `ECONOMY_META_LIKES`
  meta keys plus a few fixed tick keys.
- `restoreCharacters(db, backupPath)` — ATTACHes the backup, verifies it has
  accounts/characters, replaces the character-scoped tables and accounts
  inside one transaction, clears sessions, DETACH + checkpoint. World/shop
  tables are left untouched.
- `save(db)` — `wal_checkpoint(PASSIVE)`.

## Gotchas

- Foreign keys are explicitly OFF around destructive ops (legacy schemas
  cannot enable them); table/identifier names are escaped with `ident()`.
- `wipeEconomy`/`wipeFull` are transactional and checkpoint(TRUNCATE) at the
  end; in-memory test DBs have no WAL file, so checkpoint failures are ignored.
