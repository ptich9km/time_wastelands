// v1.40: soulbound items. The legacy `bound` tag still blocks transfer, and
// equipping gear writes `bound_to` = owner name. Bound items cannot be traded,
// sold or dismantled — those move the item (or its salvage value) to somebody
// else. Owning it is untouched: the owner still repairs and drops it (v1.78).

import type { Item } from '../../schemas/items';

export interface BoundRowLike {
  boundTo?: string | null;
}

export function isItemBound(
  row: BoundRowLike | null | undefined,
  item?: Pick<Item, 'tags'> | null | undefined,
): boolean {
  return Boolean(row?.boundTo) || item?.tags?.includes('bound') === true;
}
