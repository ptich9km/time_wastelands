# seed-test-character.ts

Test fixtures for the MAIN game.db: a `tester`/`tester123` account
and six characters named after the feature they exercise (Arsenal,
Specweapon, Craft, Trade, Armor, Factions). Started by
start-test.sh via `SEED_TEST_CHARACTERS=1`; normal launches never
seed. Also runs standalone as a CLI (WAL allows seeding while the
server runs).

Exports:
- `TEST_ACCOUNT_LOGIN` / `TEST_ACCOUNT_PASSWORD` — tester / tester123.
- `TEST_CHARACTERS` — the six specs (name, profession, faction,
  location, equipped weapon); names are the navigation.
- `seedTestCharacters(db, data, {reset?})` — idempotent: creates
  the account/characters once, refreshes existing ones with new
  items/recipes/perks, never deletes (unless `reset`).
- `seedCharacterRows(db, data, characterId, spec)` — the shared
  row-filler, reused by seed-preview-character.ts.
- `refreshTestCharacter(...)` — re-applies inventory/recipes/
  skills for one character.

Behavior: level 10 with generous stats and 1,000,000 tags, all
skills at 100, every perk taken, every recipe known, max standing
with all factions (set, not added — reruns don't inflate). The
backpack gets the whole item catalogue using `gm_backpack`.

Gotchas: stale inventory rows of removed content (tz_* cleanup)
are deleted; `jacket` and `torso` are separate slots and must not
be collapsed; an already-occupied equip slot is treated as a
tester choice and never overridden (unique index).
