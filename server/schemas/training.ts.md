# training.ts

Zod schemas for data/training.json (v0.26): the workshop training
catalog. One shared city workshop list is shown on the training
tab; prices live here, not on the recipe, so the catalog can be
repriced without touching recipe data.

Exports:
- `TrainingOfferSchema` — recipeId + price (0 = free, e.g.
  level-1 weapon recipes).
- `TrainingFileSchema` — unique recipeIds, min 1 offer.
- Types `TrainingOffer`, `TrainingFile`.

Loader invariant (v1.51): training teaches only non-gear recipes —
weapon/armor/backpack recipes must be one-use blueprints, and a
recipe already sold as a one_shot scroll cannot be offered here.
