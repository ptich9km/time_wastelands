# bound.ts

Soulbound items (v1.40). The legacy `bound` tag still blocks transfer; equipping gear writes `bound_to` = owner name.

## Exports
- `BoundRowLike { boundTo? }`.
- `isItemBound(row, item?)` — true when `boundTo` is set OR the definition carries the `bound` tag.

## Gotchas
- Bound items cannot be traded, sold or dismantled — anything that moves the item or its salvage value to somebody else. Owning is untouched: the owner still repairs and can drop it (v1.78).
