# character-create.js

Character creation: name, gender, portrait (preset or uploaded), and the starting stat allocation. The budget and per-stat ranges mirror `server/game/entities/character.ts`; the server validates everything again and is the source of truth.

- `renderCharacterCreate(root, options)` — options: `onBack`, `onCreated(character, characters)`.

Stats: 12 points over 6 keys (`str/agi/int/end/per/intel`), per-stat min (`per`/`intel` start at 0), max 8, defaults 3/3/3/3/0/0. Plus/minus buttons are disabled at bounds and empty pool; a live preview shows HP (50+5·end), AP (15+2·end) and a hit-chance estimate against a reference AGI 5 opponent (server formula mirrored, clamp 5..95).

Portraits: preset list per gender (`portraitsForGender`, gender switch resets to the default portrait); a custom upload opens `openPortraitCrop` and stores the 128² PNG data URL in `customPortrait`, with clear/change controls.

Submit: client-side name check (`/^[\p{L}0-9 -]{2,20}$/u`) and exact point-spend check before calling `createAccountCharacter(name, gender, stats, portrait, customPortrait)`; 201 → `onCreated`. Errors map through `KNOWN_ERRORS` (`name_taken`, `character_limit`, `invalid_portrait_image`, …) to `ui.character.create.error.<code>`.

Gotchas:
- The accuracy preview is display-only and duplicates a server formula — changing `battle/formulas.ts` requires updating it here too.
- `customPortrait` wins over `portrait` in the request but the preset stays selected-looking until cleared.
- Point spend must equal exactly 12 (not ≤), so under-spending blocks submit.
