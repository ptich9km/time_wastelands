# bank.js

City bank storage screen: two cell grids (bank on top, carried goods below) plus one detail card, using the same `inv-item` cells as the inventory screen.

- `renderBank(root, options)` — async; options `onBack`, `onCharacter`, `onCharacterUpdated(character)`. Loads `getBank()` and `getInventory()` in parallel; the bank response also carries the character (level gate for `item-over-level` marking).

Layout: toolbar (search input + category select: all/weapon/armor/consumable/ammo/backpack/misc — a local filter, distinct from the shared `item-filters.js` set) → two sections → detail aside. Interactions:
- Click selects an entry (selection survives reloads by `bankId`/`inventoryId`; dropped if the row or the active filter no longer shows it).
- Double-click transfers exactly one unit in either direction (v0.41); equipped items are not depositable.
- Detail card offers deposit/withdraw with a quantity input for stacks; `armorStatsHtml`/`itemStatsText` with buffed/debuffed styling; ammo badge computes total rounds from packs (`(qty-1)*charges + rounds`).

Errors map to `ui.bank.error.<code>` (`not_in_city`, fallback `not_found`); grid scroll positions are restored across re-renders.

Gotchas:
- Quality name colors come from a local `QUALITY_COLORS` map (common/blue/yellow/purple).
- Deposit of equipped gear is disabled client-side with a reason line, but the server enforces it too.
- Re-renders reuse `main` children; only the first paint appends toolbar/sections.
