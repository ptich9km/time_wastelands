# item-filters.js

Shared item-category filter bar used by the inventory and shop screens. Filtering is view-only; the server stays the source of truth for equipping/buying/selling.

- `ITEM_FILTERS` — `['all','armor','weapon','launcher','ammo','backpack','items']`.
- `itemCategory(item)` — maps `{ type, tags }` to a UI category: `launcher` tag wins over weapon; `ammo`/`throwable` both map to `ammo` (grenades/molotovs are consumable ammo in the UI); everything else falls to `items`.
- `matchesItemFilter(item, filter)` — `all` or category equality.
- `renderItemFilterBar(active, onChange, available?)` — builds the button row; `onChange(filter)` fires on a different-category click; `available` (a Set) disables categories with no entries (tooltip `ui.filter.empty`).

Gotchas:
- Category keys double as i18n keys `ui.filter.<category>` — adding a filter requires both i18n files.
- `launcher` is tag-based, not type-based; do not key it off `type === 'weapon'`.
