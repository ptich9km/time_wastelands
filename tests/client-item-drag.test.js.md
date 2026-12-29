# client-item-drag.test.js — companion

jsdom suite pinning v1.11 drag/drop guards.

- Global guard: dropping never navigates the browser to the image; foreign
  dragover is rejected.
- Inventory drag: our drags set a move cursor, and image dragstart is blocked.

Contract: dragging an item icon must never navigate to the image file, and
native image/file drops are blocked globally. Gotchas: dispatches real
DragEvents in jsdom; the shared dragged-item state must be cleared between
tests (`clearDraggedItem`).
