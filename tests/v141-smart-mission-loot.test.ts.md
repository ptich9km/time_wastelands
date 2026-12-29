Pins MMO-style mission loot (no smart filter).

- Completing clear_ash_road grants all its authored items.
- Duplicate gear drops are allowed across battles, including already owned pieces; mob special drops are kept during mission completion instead of being suppressed.

Fixtures: :memory: DB, buildBattleState + syncAfterBattle under runWithCharacter, fs-loaded data/i18n; no HTTP server.
