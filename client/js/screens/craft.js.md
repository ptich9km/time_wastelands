# craft.js

Workbench screen: recipe cards with ingredient progress, the craft action with its inline result, an active-job panel (timed crafts with claim), workshop training (recipe purchase), and per-instance gear upgrades/armor plates. Recipes, rules and the craft transaction stay server-side; this module only renders them.

- `renderCraft(root, options)` — options: `onBack`, `onInventory`, `onCharacterUpdated(character)`, `initialState`, `onStateChange`. Loads `getCraft()` (+ character/inventory/location as needed).

Tabs: Craft / Upgrades. The craft tab is branch-first (no "all"): seven branches (weapon, launcher, armor, ammo, backpack, food, items) each with banner art, an animated worker clip and `animIcon`. Branch assignment: `food`/`ingredient` tags → food, else the shared `itemCategory`. Recipe cards show inputs with have/need progress, output preview, craft time, and — for instant multi-unit recipes (`craftTime === 0`, not one-shot) — a batch stepper clamped to `maxBatch` (what current materials can pay for). `craftItem(recipeId, qty)` starts a job for timed recipes (`activeJob` rendered as a panel with an m:ss countdown and Claim → `claimCraft`); instant recipes resolve inline and the result is cached per recipe.

Training: workshop offers teach non-gear recipes for money (`trainRecipe`); errors like `already_known`, `not_enough_money` map through `CRAFT_ERRORS`.

Upgrades tab: pick an inventory instance; weapon-family upgrade slots (damage/accuracy/range/magazine — melee gets damage instead of accuracy per the family rules; the server sends per-option part/title because energy weapons rename columns) upgrade via `upgradeItem(inventoryId, stat, variant?)`; torso armor gets three plate slots (asbestos/titanium/lead × zones) via `setArmorPlate(inventoryId, slot, material, zone)`. `UPGRADE_ERRORS` includes `variant_locked`, `max_level`, `missing_resources` (renders the named missing materials).

Gotchas:
- Two separate error key sets: `ui.craft.error.*` for crafting/training, `ui.inventory.error.*` for upgrades — do not mix them.
- One shared animation timer updates all placed worker images; `activeJob` survives re-renders and is restored from `data.activeJob` on reload.
- All item names come from `item.<id>.name` i18n keys — nothing hardcoded; money line uses the shared money tooltip.

v1.99.1: after a successful craft or job claim the screen shows a floating
"+N XP" chip (`.craft-xp-delta` in style.css, same pop animation as the shop
money chip) plus a "New level: N" chip on level-up (`ui.craft.xp_levelup`).
Data comes from the craft/claim API responses (`xpGained`, `levelUp`,
`newLevel`).

v1.99.3: the craft button caption is a constant (no "×N" suffix). The batch
size is shown by the adjacent qty input; a shrinking suffix made the button
jump in width after every craft (the recipe list re-read shrinks maxBatch).

v1.99.3 fix: the craft row anchors Craft first, qty input + «макс» beside it.
When the final craft drops maxBatch to 1 the qty box unmounts; the button keeps
its place, so the row no longer jumps.
