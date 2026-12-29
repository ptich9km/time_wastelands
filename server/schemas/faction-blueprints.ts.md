# faction-blueprints.ts

Zod schemas for data/faction-blueprints.json (v0.32): one-use
recipe scrolls sold at faction bases for front tokens. Faction
shops never sell ready weapons above tier 2 — gear reaches players
only through these scrolls.

Exports:
- `FactionBlueprintOfferSchema` — factionId, `itemId` (the scroll,
  type "recipe"), recipeId, optional weaponId/armorId (kept so the
  loader can cross-check the recipe output), tier (1-8),
  tokenPrice, reputation gate. Exactly one of weaponId/armorId.
- `FactionBlueprintsFileSchema` — unique scroll itemIds, min 1.
- Types `FactionBlueprintOffer`, `FactionBlueprintsFile`.

The loader crossValidates every offer: scroll exists and is
type=recipe with matching recipeId and a `faction:<id>` tag; the
recipe output exists, matches weapon/armor type, its item.level
matches tier, and carries the faction tag. Every faction-tagged
weapon/armor item must be covered by an offer.
