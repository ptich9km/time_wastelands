# character.js

Character sheet: stats, HP/AP (psi when awakened), money, location, skills, buffs, faction reputation, military/profession ranks, territory income, radiation — plus embedded equipment/inventory, perks and achievements tabs. Largely display-only; the actionable parts are stat spending, respec and territory collection.

- `renderCharacter(root, character, options)` — receives the full `CharacterSheet` (snake_case stats, breakdowns, skills, territory, activeBuffs). Options carry legacy nav hooks (kept for router/tests), `onCharacterUpdated`, `initialState { tab, perkBranch, achievementGroup }` and `onStateChange`.

Tabs: overview / equipment / perks / achievements. Perks and achievements mount lazily into their panels via `renderPerks({ embedded: true })` / `renderAchievements({ embedded: true })`, forwarding their own `initialState`/`onStateChange` patches so the route state survives re-renders. The equipment tab hosts the doll (equipped slots `SLOT_ORDER` with emoji fallbacks) and the inventory grid from `renderInventoryPanel`; clicking a filled doll slot opens that instance's card in the panel below (`openDollCard` via the inventory controller) instead of unequipping.

Delegated clicks (`bindStatButtons`): `+` on a stat row → `spendStatPoint` → re-fetch character → full re-render; respec buttons (`data-respec=stats|perks`) → `respecCharacter` (cost defaults to 50×level, errors `not_enough_money`/`active_battle`); territory collect → `collectTerritoryIncome` then re-read the sheet so the pending bucket and balance agree.

Gotchas:
- `renderCharacter` mutates `options.initialState.tab` to the resolved tab — re-renders keep the active tab instead of jumping back to equipment.
- Overview is built as an HTML template string: all interpolated attributes go through `escapeAttr`; tooltips use the shared game tooltip (`data-tooltip`/`data-tooltip-html` + `scheduleGameTooltip`).
- Buff countdowns tick on a local timer (`buffTimer`); skill bars show share of `level × 10` cap, so the percent drops after a level-up until retrained.
- `xpNext === null` means max level; fallback formula 600×level only fills an absent value.

v1.96.2: each filled doll slot shows a compact condition strip
(`.doll-cond-bar`, green >= 60% / yellow 30-60% / red < 30%) with a tooltip
stating the penalty band (`ui.doll.cond.*`). Colors mirror the server bands in
battle.json.
