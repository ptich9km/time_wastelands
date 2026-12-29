# bot-chatter.ts

Ambient bot chatter for the local chat channel (v1.92): EVE-like presence window — rare role lines, help calls aimed at a linked player, open aggression.

## Exports
- `BotChatterBudget { lines }`, `newBotChatterBudget()` — per-tick emission counters shared by transit and ambient lines (max 5/tick, transit capped at 2).
- `emitBotTransitChat(db, agent, locationId, arriving, budget)` — arrival/departure lines when a connected human listens at the location.
- `emitAmbientBotChatter(db, agents, budget)` — idle role chatter from templates chosen by archetype/role.

## Gotchas
- Live-only: never touches world_feed or the chat table; rendered client-side from i18n templates via `fanoutChat`.
- No listener connected = no emission (checks `isCharacterConnected`).
