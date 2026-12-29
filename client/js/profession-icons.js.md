# profession-icons.js

Shared profession icon map: PNG art with an emoji fallback.

Exports:
- `PROFESSION_ICONS` — id → emoji fallback (stalker, engineer, trader, medic, mercenary, scavenger, psionik).
- `PROFESSION_ICON_IMAGES` — id → PNG URL (`/assets/icons/professions/`).
- `professionIconElement(id, className)` — DOM element via `spriteIcon` (graceful fallback chain).
- `professionIconHtml(id, className)` — static HTML string for templates that build markup as text.

Unknown professions degrade to a bullet glyph; adding a profession means updating both maps.
