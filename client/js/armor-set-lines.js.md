# armor-set-lines.js

Shared wording for armor-set tier previews so inventory tooltips, the character paper doll and the workbench render identical lines.

Exports (all pure, `t()`-based):
- `setTierEntries(set, armorSets, equippedPieces)` — tier rows for one set; resolves tiers from `set.tiers` or the catalog by `weightClass`, marks each row active/unactive against the equipped piece count.
- `setTierLines(...)` — same as plain strings.
- `setPreviewEntries(...)` / `setPreviewLines(...)` — summary line + tier rows for a preview over `totalPieces` clothing slots.
- `setById(armorSets, setId)` — catalog lookup.

Catalog shape mirrors the server armor-sets data; no fetching here — callers pass the catalog in.
