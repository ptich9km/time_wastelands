# server/db/index.ts

Purpose and role: `openDb(dbFile)` — opens the WAL SQLite database, applies
`schema.sql` and runs all migrations for old saves. This is the single place
where schema evolution lives; new saves need nothing here, old saves get
explicit `ALTER`/rebuild passes.

## Exports

- `openDb(dbFile): Database.Database` — sets `journal_mode = WAL` and
  `busy_timeout = 5000`, runs `schema.sql`, migrates, re-runs `schema.sql`
  (to restore indexes dropped with rebuilt tables).

## Migration passes (each idempotent)

Table rebuilds (SQLite cannot drop a CHECK in place — table is recreated from
its own DDL with the constraint stripped, data copied via `SELECT *`, renamed;
column order preserved so positional copies are safe):
- `rebuildLegacySinglePlayerTables` (v0.4): strips `CHECK (id = 1)` /
  `CHECK (character_id = 1)` from nine LEGACY_TABLES.
- `rebuildSkillsUsesCheck` (v0.5-fix): removes `uses <= 9`.
- `rebuildSkillsCookingCheck` (v0.70): adds the cooking skill type, raises
  value cap to 10000.

Column additions via `PRAGMA table_info` guards (`CREATE TABLE IF NOT EXISTS`
does not add columns to existing tables): accounts (banned, parental_control,
difficulty_level, pc_pin_*), characters (account_id, rest/regen timestamps,
outlaw_until, perk_points, stat_points, profession, psi_*, gender, faction_id,
portrait, parental/difficulty), world_agents (outlaw_until, role), player_stats
(boss_kills), inventory (durability, upgrades, rounds, quality, bound_to),
bank_items, location_actors (incl. xp for simulated leveling), dungeon_runs, shop_state/shop_lots,
character_quests.choice_id, battle_sessions (synced_at, rewards_json),
character_reputation.progress.

One-time data migrations gated by `meta` keys:
- parental control moved characters → accounts (`pc_account_migrated`);
- stat-point grants/rollbacks across v0.8/v1.49/v1.52 (`stat_points_*`);
- v0.23 backpack grant (duffel_bag for characters without one);
- portrait defaults by gender; `bound_to` backfill from equipped gear;
- reputation linear → X4-style progress curve (uses
  `displayStandingFromProgress`, imports from `game/entities/standing`);
- `kitchen_*`/`forge_*` quest renames (`quest_ids_workshop_v1` marker);
- `weapon_skills` table folded into `skills` (v0.2-B3, then dropped).

## Gotchas

- Imports `CREATION_POINTS` and `STAT_POINTS_PER_LEVEL` from the game layer —
  migrations must track the current constants, not hardcoded numbers.
- v0.6 Spec-15: before creating the partial unique index
  `idx_character_contracts_active`, closes all but the newest active contract
  per character (old DBs may hold duplicates).
- `idx_characters_account` is created here, not in schema.sql, because a
  pre-v0.4 characters table has no `account_id` until the ALTER runs.
- `PRAGMA table_info` on a table missing entirely returns an empty set; most
  guards check `.size > 0` to skip ALTERs on brand-new DBs where schema.sql
  already created the right shape (characters/inventory are exceptions — they
  always exist post-schema, so their guards omit the size check).

v1.98: migration removes the dead death-keep perks (thrifty_person_1/2,
stay_with_me — their deathKeepRatio was never read) from character_perks and
refunds one perk point per removed row.
