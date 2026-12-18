// @vitest-environment jsdom
// v1.11: dragging an item icon must never navigate the browser to the image;
// inventory cards support drag-to-equip and the global guard blocks native
// image/file drops.

import { afterEach, describe, expect, it } from 'vitest';
import {
  clearDraggedItem,
  getDraggedItem,
  installDragDropGuard,
  setDraggedItem,
} from '../client/js/item-drag.js';

afterEach(() => {
  clearDraggedItem();
  document.body.innerHTML = '';
});

function dragEvent(type, dataTransfer = null) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  if (dataTransfer) {
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
  }
  return event;
}

describe('v1.11 global drag/drop guard', () => {
  it('prevents browser navigation on drop and rejects foreign dragover', () => {
    const dispose = installDragDropGuard(document);
    const dt = { dropEffect: '' };
    const over = dragEvent('dragover', dt);
    document.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    expect(dt.dropEffect).toBe('none');

    const drop = dragEvent('drop', dt);
    document.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    dispose();
  });

  it('allows our inventory drag to set a move cursor and blocks image dragstart', () => {
    const dispose = installDragDropGuard(document);
    setDraggedItem({ inventoryId: 5, slot: 'jacket' });
    expect(getDraggedItem()?.inventoryId).toBe(5);
    const dt = { dropEffect: '' };
    const over = dragEvent('dragover', dt);
    document.dispatchEvent(over);
    expect(dt.dropEffect).toBe('move');

    const img = document.createElement('img');
    document.body.append(img);
    const start = dragEvent('dragstart');
    img.dispatchEvent(start);
    expect(start.defaultPrevented).toBe(true);
    dispose();
  });
});
