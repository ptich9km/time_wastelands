# library-blueprints.ts

Zod schemas for data/library-blueprints.json (v1.51): the city
library sells one-use recipe scrolls for non-faction, non-lab
weapons and armor with character gate 1-6, priced in army tags.

Exports:
- `LibraryBlueprintOfferSchema` — itemId (scroll), recipeId,
  outputId, tier (1-8), price.
- `LibraryBlueprintsFileSchema` — unique scroll itemIds and unique
  outputIds (each item has at most one library blueprint).
- Types `LibraryBlueprintOffer`, `LibraryBlueprintsFile`.

Loader cross-checks (content-source invariants): scroll tag
`library`, recipe output matches, output gate <= 6, no faction or
lab ownership; scroll ownership is exclusive across library /
faction / lab catalogs; every eligible item (gate 1-6,
non-faction, non-lab) must be covered by an offer.
