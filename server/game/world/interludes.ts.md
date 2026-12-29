# interludes.ts

Interlude engine (v0.61): short authored situations the world pushes into the session. Split on purpose: pure pickers (`buildInterludeContext`, `conditionsMatch`, `pickInterlude`, `cooldownPassed`, `requirementStatus`) vs DB writers (`maybeOfferInterlude`, `applyInterludeChoice`, `declineInterlude`). The client only renders the card and posts a choice id.

## Exports
- Pacing constants: 30 min between cards, 30 min first-card delay, max 2 per hour.
- `InterludeContext` — world snapshot for conditions (location control, caravans, faction rep/heat, active battle, dungeon run, safe zone).
- `conditionsMatch(conditions, context)` — may this card appear now?
- `maybeOfferInterlude(db, ...)` — lazy expiry, cooldown checks (via `interlude-repo` counters), persistence of the offer.
- `applyInterludeChoice` / `declineInterlude` — effects: items (capacity-checked), consume/remove, reputation, heat, location strategy, quest start (`startQuest`), cache grant; returns `InterludeEffectReport`/`InterludeResolution`; `InterludeChoiceError` reasons.
- Re-export `getOpenInterlude`.

## Gotchas
- Interlude-only quests start here (`fromInterlude` flag in quest.ts); effects are applied transactionally with explicit error codes, never partially.
