# outlaw.ts

Murderer/outlaw marking (v0.72): killing a human NPC or player makes the killer an outlaw for 1 hour; outlaws may be attacked without reputation/heat penalty and flash dark in the chronicle.

## Exports
- `OUTLAW_DURATION_MS = 60 * 60 * 1000`.
- `isOutlawUntil(until, now)`, `isCharacterOutlaw`, `isAgentOutlaw` — pure timestamp checks.
- `markCharacterOutlaw` / `clearCharacterOutlaw(db, characterId)` — writes `characters.outlaw_until`.
- `markAgentOutlaw` / `clearAgentOutlaw(db, agent)` — simulated players; keeps the in-memory `WorldAgent` row in sync for `saveAgent`.
- `defeatedPeople(state, ...)` — finds defeated human participants in a battle state (players and human NPCs, not beasts).
- `recordPlayerMurders(db, state, ...)` — battle-sync hook: marks outlaws and writes feed events for murders.

## Gotchas
- Called from battle settlement; status effects must be preserved across transfers where relevant (feed is the audit trail).
