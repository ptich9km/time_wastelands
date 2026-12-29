# server/admin/console.ts

Purpose and role: v0.44 interactive stdin server console (worldserver-style).
Starts only when stdin is a TTY and `ADMIN_CONSOLE !== '0'`; desktop launcher
and nohup runs stay non-interactive.

## Exports

- `interface AdminServer { close(): Promise<void> }`, `AdminContext`
  (`{ db, server, dbPath, backupDir? }`).
- `runAccountCommand(db, args, log?)` — the `account list|create|passwd|kick|
  ban|unban` subcommands, shared with tests; touches no HTTP surface.
- `startAdminConsole(context): void` — readline interface with `tw>` prompt.

## Commands

`status`, `account *`, `save` (WAL flush), `backup full|chars`,
`wipe economy|full confirm`, `restore full|chars <file> confirm`, `stop`,
`restart`. Help text is printed in Russian (user-facing output).

## Behavior and gotchas

- Lines are queued and executed strictly one at a time (`busy` flag); a slow
  command cannot interleave with the next one.
- Wipes and restores always take a safety `backupFull` first, and end in
  `shutdown(0, restart=true)` → `process.exit(75)`; the launcher restarts the
  process on exit code 75. `restore full` closes the server, deletes
  `-wal`/`-shm` sidecar files, copies the snapshot over `dbPath` and exits 75.
- Ctrl-D (`rl.on('close')`) triggers a clean shutdown, not a half-managed
  server.
- Delegates destructive work to `admin/maintenance.ts` and account operations
  to `auth/accounts.ts`.
