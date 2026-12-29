# profession.js

Profession choice/change modal over the location screen. First choice is free; changing an existing profession costs money (`changeCost`).

- `openProfessionModal(options)` — options `{ current?, level?, onChosen(character) }`; returns `true` immediately. Loads `getProfession()` and paints cards; Escape/backdrop/cancel close it unless busy.

Cards: icon + name, description, ability badge with tooltip (name, description, AP/psi cost, cooldown), effect list, and a choose button whose label depends on state (current / level-locked / change / first choose). Level gating via `minLevel` vs the level from the API (fallback `options.level`, then 1).

Effect formatting: a fixed `EFFECTS` map assigns each effect type an i18n key and a `kind` — `mult` shows `(value−1)×100%`, `fraction` shows `value×100%`, flat values pass through with a sign. Unknown types are skipped.

Flow: choose → `chooseProfession(id)` when `currentId` is null, else `changeProfession(id)`; 200 with character closes the modal and calls `onChosen`. Errors map through `ERROR_CODES` (`already_chosen`, `not_enough_money`, `not_in_city`, `level`, …) to `ui.profession.error.<code>`.

Gotchas:
- `currentId` starts from options but is overwritten by the API response — the caller's value is only a pre-mount default.
- `PROFESSION_ABILITY_IDS` is a fallback for older API replies/fixtures omitting `ability`.
