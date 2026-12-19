// Shared item-instance classification: these item types carry per-instance
// condition, upgrades or quality and must never merge into one stack.

import type { Item } from '../../schemas/items';

export function isUniqueItem(item: Pick<Item, 'type'> | null | undefined): boolean {
  return (
    item?.type === 'weapon' ||
    item?.type === 'armor' ||
    item?.type === 'backpack'
  );
}
