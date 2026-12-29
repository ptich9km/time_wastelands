# portraits.js

The eight portrait sprites cut from the atlas in `import/`. Keep the lists in sync with `server/game/entities/character.ts`.

Exports:
- `FEMALE_PORTRAITS` / `MALE_PORTRAITS` — four ids each.
- `portraitsForGender(gender)` — list for the creation screen.
- `defaultPortrait(gender)` — female first, male last.
- `portraitImage(portraitId)` — `/assets/portraits/<id>.png`.

Pure path data; icon fallbacks and custom-portrait handling live in `icons.js`.
