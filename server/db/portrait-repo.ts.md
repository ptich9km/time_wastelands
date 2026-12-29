# server/db/portrait-repo.ts

Purpose and role: v0.4 custom player portraits stored as binary blobs in the
database (`character_portraits`), never as files in client/assets.

## Exports

- `saveCharacterPortrait(db, characterId, image: Buffer)` — upsert; bumps
  `updated_at` on conflict.
- `getCharacterPortrait(db, characterId): Buffer | null`.

## Gotchas

- `characters.has_custom_portrait` (computed in character-repo's SELECT via
  EXISTS) is what the UI checks before requesting the binary endpoint.
