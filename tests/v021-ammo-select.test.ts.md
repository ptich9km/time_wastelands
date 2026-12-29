Pins explicit ammo selection between multiple loaded ammo items.

- A battle starts on the best ammo and exposes both choices to the client.
- Switching ammo changes the consumed pool without touching the other item's rounds.
- Only the selected ammo item is consumed, and settlement writes back its own pack.

Fixtures: :memory: DB, pure engine `applyAction`, fs-loaded data/i18n; no HTTP server. Pins the ammo-rounds settlement invariant (subtract from starting rows only).
