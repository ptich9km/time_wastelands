# lab-blueprints.ts

Zod schemas for data/lab-blueprints.json (v0.98): Integral
Institute blueprint catalog. Energy, plasma and Gauss weapons are
faction-neutral: their one-use blueprints are sold only in the
Institute shop tab, priced in circle reputation (max 40) plus
circle tokens.

Exports:
- `LabBlueprintOfferSchema` — itemId (scroll), recipeId, weaponId,
  tier (1-8), tokenPrice, guildId, reputation, `series`
  (`energy/plasma/gauss`).
- `LabBlueprintsFileSchema` — unique scroll itemIds AND unique
  weaponIds (each lab weapon has exactly one blueprint).
- Types `LabBlueprintOffer`, `LabBlueprintsFile`.

Loader cross-checks: scroll tag `lab`, recipe output matches,
weapon is energy-category or gauss-tagged, series matches gauss
vs energy, and the recipe is not sold in workshop training.
