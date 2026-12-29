# item-drag.js

Drag-to-equip state plus the global browser drag/drop guard (v1.11): without the guard, dropping a dragged `<img>` or file navigates the browser away and replaces the game window.

Exports:
- `ITEM_DRAG_MIME` — custom payload MIME (`application/x-tw-item`).
- `equipSlotForItem(item)` — weapon → `weapon`, backpack → `backpack`, armor → its `slot`; null otherwise.
- `setDraggedItem(payload)` / `getDraggedItem()` / `clearDraggedItem()` — module-level drag state; set/clear toggle `is-dragging-item` on body and highlight compatible `.equip-slot[data-slot]` nodes.
- `parseDraggedItem(dataTransfer)` — reads the payload back on drop.
- `installDragDropGuard(doc)` — preventDefault on window dragover/drop so nothing navigates.

Screens keep their own dragstart/drop wiring; this module only owns shared state and highlighting.
