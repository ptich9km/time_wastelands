# mission-currency.ts

Operation tokens (v0.55): separate enlistment-office currency. Missions are the only source; intentionally not mixed with army tags, front tokens or money.

## Exports
- `getMissionTokens(db)` — single-row wallet for the active character.
- `addMissionTokens(db, amount)` — upsert increment; ignores non-positive amounts.
- `spendMissionTokens(db, amount)` — transactional debit; false when unaffordable.

## Gotchas
- Uses `activeCharacterId(db)` (AsyncLocalStorage) like all repos.
