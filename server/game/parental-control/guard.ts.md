# guard.ts

Fastify onRequest guard: when parental control is enabled, gated gameplay routes require a valid one-shot pass token.

## Exports
- `installParentalControlGuard(app)` — registers the hook; decorates `req.parentalPassToken`.

## Behavior
- `GATED_PATTERNS` cover every combat/progression entry: travel, battle start/join, garrison/actor/agent/faction/caravan attacks, activities, dungeon (enter/start/move/next/exit/retreat), missions (accept/next/exit), expeditions (start/next), POI search, teleport. POST and GET only.
- Reads enablement from account settings (`getSettings`) or, in zero-account legacy mode, the character row's `parental_control` column; character id via AsyncLocalStorage when absent.
- Missing/invalid `x-parental-pass` header -> 403 `parental_control_required`; a valid pass is consumed (`consumePass`) and its token attached to the request.

## Gotchas
- Only the listed routes are gated — non-combat screens stay usable for the child.
