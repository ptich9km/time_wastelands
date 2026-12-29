# icons.js

Sprite icon builders with emoji/text fallback: each returns an `<img>` with a chain of candidate URLs, falling to a `<span>` fallback when all fail. Images are `draggable=false` (v1.11: no native image drag).

Exports:
- `spriteIcon(sources, fallbackText, className)` — generic builder used by other icon modules.
- `panelIcon(name, ...)`, `itemIcon(item, ...)` — UI panel and item icons from item fields (`icon`/`iconImage`).
- `mobIcon(participant, ...)` — battle participant icon; golden/elite variants via CSS filter, `spriteId`/`refId` choose the sprite.
- `characterPortrait(character, ...)`, `npcPortrait(npc, ...)` — portraits, honoring custom uploaded portraits and gender defaults via `portraits.js`.

Gotcha: fallback text is rendered only after every URL fails, so a missing asset degrades silently rather than breaking layout.
