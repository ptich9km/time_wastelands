# professions.ts

Zod schemas for data/professions.json (v0.2-B2a): profession
definitions. The first choice is free; later changes are paid city
services. Only players have professions, mobs never do.

Exports:
- `ProfessionEffectTypeSchema` — flat/multiplier effects
  (travel speed, encounter reduction, hit/crit/armor/ap, prices,
  psi, loot, carry capacity...).
- `ProfessionEffectSchema` — type + finite value.
- `ProfessionSchema` — id, i18n keys, `minLevel` (late-game paths
  like Engineer/Psionik; read by both API and UI so the card note
  and the server gate cannot drift), at least one effect.
- `ProfessionRespecSchema` / file-level `respec` defaults
  (baseCost 200 + 100 per level).
- `ProfessionsFileSchema` — unique profession ids.
- Types `Profession`, `ProfessionsFile`, `ProfessionEffect`.
