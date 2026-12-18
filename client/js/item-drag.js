// v1.11: drag-to-equip state and the global browser drag/drop guard.
// Without the guard, dropping a dragged <img> or file on the page makes the
// browser navigate to the image and replace the whole game window.

export const ITEM_DRAG_MIME = 'application/x-tw-item';

/** @type {{ inventoryId: number, slot: string, nameKey?: string } | null} */
let draggedItem = null;

/**
 * @param {any} item
 * @returns {string | null}
 */
export function equipSlotForItem(item) {
  if (!item) return null;
  if (item.type === 'weapon') return 'weapon';
  if (item.type === 'backpack') return 'backpack';
  if (item.type === 'armor') {
    return typeof item.slot === 'string' && item.slot ? item.slot : null;
  }
  return null;
}

/** @param {string} slot */
function compatibleSlots(slot) {
  return document.querySelectorAll(`.equip-slot[data-slot="${slot}"]`);
}

/**
 * @param {{ inventoryId: number, slot: string, nameKey?: string }} payload
 */
export function setDraggedItem(payload) {
  draggedItem = payload;
  document.body.classList.add('is-dragging-item');
  document.body.dataset.dragSlot = payload.slot;
  for (const slot of compatibleSlots(payload.slot)) {
    slot.classList.add('drag-compatible');
  }
}

export function getDraggedItem() {
  return draggedItem;
}

export function clearDraggedItem() {
  draggedItem = null;
  if (typeof document === 'undefined') return;
  document.body.classList.remove('is-dragging-item');
  delete document.body.dataset.dragSlot;
  for (const node of document.querySelectorAll(
    '.equip-slot.drag-compatible, .equip-slot.drag-over, .inv-item.is-dragging',
  )) {
    node.classList.remove('drag-compatible', 'drag-over', 'is-dragging');
  }
}

/**
 * @param {DataTransfer | null | undefined} dataTransfer
 * @returns {{ inventoryId: number, slot: string } | null}
 */
export function parseDraggedItem(dataTransfer) {
  if (draggedItem) return draggedItem;
  if (!dataTransfer) return null;
  try {
    const raw = dataTransfer.getData(ITEM_DRAG_MIME);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.inventoryId === 'number' &&
      typeof parsed.slot === 'string'
    ) {
      return parsed;
    }
  } catch {
    // Malformed external data is ignored; the drop guard still prevents navigation.
  }
  return null;
}

/**
 * Blocks the browser's default drag/drop behaviour for anything that is not
 * our own inventory card (images, links, files). Returns a disposer for tests.
 * @param {Document} [doc]
 * @returns {() => void}
 */
export function installDragDropGuard(doc = document) {
  /** @param {DragEvent} event */
  const onDragOver = (event) => {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = getDraggedItem() ? 'move' : 'none';
    }
  };
  /** @param {DragEvent} event */
  const onDrop = (event) => {
    event.preventDefault();
  };
  /** @param {DragEvent} event */
  const onDragStart = (event) => {
    const target = event.target;
    if (
      target instanceof HTMLImageElement &&
      !target.closest('.inv-item[draggable="true"]')
    ) {
      event.preventDefault();
    }
  };
  doc.addEventListener('dragover', onDragOver);
  doc.addEventListener('drop', onDrop);
  doc.addEventListener('dragstart', onDragStart);
  return () => {
    doc.removeEventListener('dragover', onDragOver);
    doc.removeEventListener('drop', onDrop);
    doc.removeEventListener('dragstart', onDragStart);
  };
}
