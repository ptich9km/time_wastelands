# server/api/skills.ts

## Purpose
Read-only skills API (v0.2-B3/B4): 5 weapon skills plus armor and medicine.

## Exports
- `skillRoutes(app: FastifyInstance)` — registers `GET /api/skills`.

## Behavior
- `GET /api/skills`: 404 `no_character` otherwise returns one entry per skill.
  With the battle config loaded, `getSkillsView` carries the resolved bonus
  (accuracy points, armor, HP) rather than the raw 0..100 counter; without it
  (partial test fixtures) `getAllSkills` returns the raw rows.

## Gotchas
- Fixture fallback: tests decorate only `world`, so the battle-config presence
  switches the serializer — do not remove that branch.
