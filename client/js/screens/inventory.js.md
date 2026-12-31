# inventory.js

Inventory: item grid, instance detail card and item actions. Since v0.37/v1.78 it lives inside the character sheet's equipment tab (the paper doll is owned by `character.js`); the standalone route remains for direct links and tests.

- `renderInventoryPanel(host, options)` — embedded mount; `renderInventory(root, options)` — legacy standalone wrapper. Both return the controller from `mountInventory`: `{ refresh(): Promise<void>, selectEntry(inventoryId): boolean }` — `selectEntry` is how a doll-slot click opens the matching card.
- Options: `onChanged(state)`, `onCharacter()`. State: `{ items, equipped, armorSets?, character?, capacity?, workshop?, setBonuses? }`.

Detail card: quality-colored title, bound-to line, armor-set preview (tiers via `setPreviewEntries`, counting equipped pieces), requirements (with missing reasons), stat nodes with delta coloring vs `baseItem`, ammo rounds, condition lines, workshop repair cost chips (`have/need`, red when short; repair disabled when money < 10 or materials missing — server prices repair per instance with graded materials + wear multiplier), use/unequip/drop/discard/dismantle actions. Drop is confirm-on-second-click for bound/valuable items; `applyItemAction` patches state from the response and re-renders, keeping the same selection.

Grid: filter bar from `item-filters.js`, capacity line (cells/slots/weight, AP penalty), quality-colored cards, dblclick equips (v0.41), and HTML5 drag-and-drop onto matching equipment slots (`item-drag.js`, wrong slot → error). Tooltips come from the shared game tooltip with per-instance HTML (`itemTooltipHtml`).

Gotchas:
- Double document-level listeners for drag must be cleaned up via `activeDragCleanup` before re-mounting, or drops leak across screens.
- Errors map to `ui.inventory.error.<code>` with a special case for `missing_resources`.
- Equipped rows are excluded from the grid, so the unequip button only appears for a selected equipped instance (reachable via the doll).

v1.99.3: recipe scrolls get a blueprint block in `itemTooltipHtml` via
`blueprintLines(item)` — fetched once from /api/craft/blueprints into
`blueprintIndex` (recipe id → output, class, gate, inputs). A hover before the
fetch lands shows the short form; the next hover is full.

v1.99.3 fix: the blueprint index is awaited in `refresh()` BEFORE `renderAll()`.
Tooltip HTML is baked into `data-item-tooltip` at render time, so a lazy fetch
that lands later never reaches the already-built tooltips.

v1.99.5: `blueprintLines` ends with an explicit one-use warning line
(`ui.inventory.detail.blueprint_consumed`), styled like the soulbound note.
