# battle_phrases.ts

Zod schema for data/battle_phrases.json: declares the battle log
phrase categories and their placeholder needs. It does not contain
the phrases themselves — those live in the i18n files.

Exports:
- `PhraseCategorySchema` — `minVariants` (1..20) and the list of
  lowercase `placeholders` the phrase strings must interpolate.
- `BattlePhrasesFileSchema` — a record keyed by
  `battle.<...>` category names, at least one category.

Types: `BattlePhrasesFile`.
