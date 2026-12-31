# server/api/craft.ts

## Purpose
Crafting REST API (v0.2-C6a): known-recipe list with availability, the craft
action, timed-job claim, and workshop training (v0.26, moved from NPC dialogs).

## Exports
- `craftRoutes(app: FastifyInstance)` — registers:
  - `GET /api/craft` — visible recipes (known or held scrolls) with `canCraft`,
    `maxBatch` (v1.88: "make everything" support), the active job (a consumed
    blueprint keeps its output definition in the payload), relevant item defs,
    the training catalog, armor-set tiers and cooking progress.
  - `POST /api/craft { recipeId, qty? }` — batch crafting, clamped by
    `MAX_CRAFT_BATCH`; instant or starts a timed job (consuming the scroll).
  - `POST /api/craft/claim` — collects a finished job (`remainingMs` on failure).
  - `POST /api/craft/train { recipeId }` — learn at a workshop for money.

## Interactions
- Skill growth uses `skillGrowthMult` (Swift Learner); cooking uses the
  battle-config cooking skill; training enforces `not_in_city`, level,
  profession and price in `trainingCatalog`.

v1.99.3: GET /api/craft/blueprints — one small i18n-key payload for
recipe-scroll tooltips outside the workbench. Every recipe maps to
{ recipeId, level, profession?, inputs[{qty, nameKey}], output{itemId, qty,
nameKey, type, weaponCategory?} }. The client (inventory.js `blueprintIndex`)
caches it lazily and renders what the scroll makes, its class, the level/prof
gate and the ingredient list.
