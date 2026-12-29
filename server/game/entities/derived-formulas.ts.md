# derived-formulas.ts

Pure derived-stat formulas shared by players and NPCs. Deliberately DB-free so schema validation and NPC helpers can import it.

## Exports
- `calcHpMax(end) = 50 + 5 * end`
- `calcApMax(end) = 15 + 2 * end`

## Gotchas
- These are the canonical base numbers: NPC HP is `calcHpMax(end) + hpBonus` (see `npc-stats.ts`), and respec/regen math builds on them. Never duplicate the formulas elsewhere.
