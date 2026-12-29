# faction-support.ts

Temporary squad buff (v0.6 Spec-15): a territorial faction with strong standing may aid the player in an open-world fight. Deliberately a buff, not an allied combat token.

## Exports
- `FactionSupport { factionId, nameKey, icon, apBonus, ttlRounds }`, `FactionSupportContext`.
- `resolveFactionSupport(db, character, context, rng?)` — membership comes first (10% base chance even at 0 standing), otherwise factions with reputation >= 25 sorted by standing; the attacker's own faction never helps; the faction must have a living actor at the location (`getLocationActors`); chance = 0.1 + standing/max * 0.5, capped 0.6.
- `applyFactionSupport(...)` — adds +1 AP bonus for 3 rounds to the player participant and writes the battle log line.

## Gotchas
- Uses the logarithmic standing table (`REPUTATION_MAX` = 40) from `faction-repo`.
