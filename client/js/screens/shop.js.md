# shop.js

Shop screen, EVE-style market: sticky wallet, searchable/sortable catalog, department chips, quantity steppers, and a buy-orders tab. It is also the unified window for blueprint sources — Library, Faction base, Enlistment office and Integral lab departments.

- `renderShop(root, shopId, options)` — options: `onBack`, `onCharacterUpdated(character)`, `initialState/onStateChange { tab, filter, department }`. Loads `getShop(shopId)` + `getCharacter()`; other departments (library/faction/missions/lab state) load lazily on first visit and cache.

Tabs:
- **Buy** with five departments: regular shelves (resource market; per-lot breakdown expandable via `getShopLots` — player lots, AI producers, shop stock); library (level 1–6 non-faction scrolls via `getLibraryState` + `buyLibraryBlueprint`); faction (rep-gated, front tokens; sections ordered light/medium/heavy/sniper; `buyFactionBlueprint`); office (operation-token store: `missionStoreBuy`, rotating blueprint pool via `missionBlueprintBuy`); lab (energy/plasma/gauss series, circle rep; `buyLabBlueprint`). Tier select shows only for faction/lab.
- **Sell**: sellable inventory rows with per-type pricing from `sellPrice` — exact per-item `rates`, then armor/weapon multipliers (16% base), then `baseMultiplier` (50%); sell quantity stepper; the sale is capped server-side at the buy price.
- **Orders** (buy contracts): create `createShopOrder(shopId, itemId, qty, unitPrice)` (escrow-checked), list with expiry formatting, `cancelShopOrder` with confirm.

Wallet shows money and price modifiers; a city-gain notice appears when a purchase contributes prosperity points. Errors map to `ui.shop.error.<code>` (`not_in_city`, `reputation_not_met`, …).

Gotchas:
- Tests that pin base prices must pass `worldEvents: undefined` — the rotating event `shopPriceMult` shifts them.
- Buy buttons on stacked rows quote a blended price across lots (see the multi-unit comment near line 211) — never compute a local `buyMult`; pricing is the shared server path.
- Department content renders lazily but never refetches while a load is in flight (`libraryLoading` etc. guards); scroll position of the content pane is preserved across re-renders.

v1.99.5 tooltip review: blueprint tooltips (faction/lab/office) start with the
one-use warning, then the crafted item's description (server now serializes
`descriptionKey` in `serializeBlueprint.output`); office store rows carry the
item description in the row title (store offers serialize `descriptionKey`);
city-shop row titles include the description and the current price.
