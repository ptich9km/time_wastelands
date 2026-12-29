Pins reward settlement for joined (co-op) battle participants.

- XP and loot go to the host and every joined ally (per-viewer rewards).
- When a joined ally lands the final hit, the host's outcome still runs in the host's character context - an ally's kill must not write the host's loot.
- A passive joined ally earns no XP.

Fixtures: :memory: DB, runWithCharacter wrapper around syncAfterBattle, buildPlayerParticipant, fs-loaded data/i18n; no HTTP server. Pins the host-context settlement invariant.
