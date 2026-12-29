# territory.ts

Territory capture rewards (v0.62): a capture grants a one-time trophy and a daily income while the faction holds the place; losing it stops income without deleting the record — recapture resumes the flow.

## Exports
- Constants: `TERRITORY_DAY_MS = 15 min` (one game day), `TERRITORY_GRACE_MS = 5 min` (longer gaps = absence: unobserved time earns nothing), `TERRITORY_MAX_CATCHUP = 1` (documents the ceiling, not a catch-up allowance — the old 4-day cap minted tags on each login).
- `captureMoney(location)` (trophy: 50 + danger*4), `captureIncomePerDay(location)` (10 + danger*2).
- `pendingIncome`, `recordCapture(db, ...)` (trophy + record), `territoryView(db, character, ...)` — captures, per-day total, pending.
- `accrueTerritoryIncome(params)` — lazy per-read accrual into `territory_pending:<id>` in `meta`; `claimTerritoryIncome` — v1.83 explicit collection into money; `takeTerritoryNotice` — one-shot capture notice.

## Gotchas
- Online-poll assumption: GET /api/character once a minute while visible; offline time pays nothing.
- Pending and timestamps live in `meta`, not a table.
