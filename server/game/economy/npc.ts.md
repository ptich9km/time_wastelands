# npc.ts

NPC dialogue and begging (Stage 8).

## Exports
- `interface NpcDialog { line, rumor? }`.
- `getNpcDialog(npc, lang, rng = Math.random)` — picks a random dialogue key and optional rumor key, resolves via i18n `t()`.
- `type BeggarResult` — ok with `{ money, hp }` received, or errors `no_character | not_eligible | already_begged`.
- `beggar(db, now)` — the character begs: eligible only when money < 20 AND hp < 30% max; grants +10 money, +20 hp (capped at max); 24 h cooldown stored in `meta` as `last_beggar_at:<id>`.

## Gotchas
- Cooldown timestamps live in the `meta` table, not on the character row.
- Uses `getCharacter`/`updateCharacter` — requires the AsyncLocalStorage character context like all repos.
