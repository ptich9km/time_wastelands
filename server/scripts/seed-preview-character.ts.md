# seed-preview-character.ts

Human preview fixture: a `preview`/`preview123` account with one
level-22 character carrying every item, so late-game art/numbers
can be inspected without grinding or hand-editing the save. The
six `tester` characters stay level 10 (pinned by
tests/v05-test-seed.test.ts), hence the separate account. Started
by start-test.sh or run directly via tsx.

Exports:
- `PREVIEW_ACCOUNT_LOGIN` / `PREVIEW_ACCOUNT_PASSWORD` — preview /
  preview123; character name and spec are module constants.
- `seedPreviewCharacter(db, data)` — idempotent; level 22 (opens
  every item gate incl. tier-8 launchers), generous stats,
  1,000,000 tags, then delegates to `seedCharacterRows` from
  seed-test-character.ts.

Post-fix: `seedCharacterRows` equips the best catalogue weapon,
which may not be the launcher this preview exists for. If the
held weapon lacks the `launcher` tag, the tier-8 `rpg32` is
re-equipped; an already-held launcher is left alone.
