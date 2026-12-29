# city-panel.js

City prosperity block for the right rail, rigidly attached below the nearby-characters panel. City actions stay out of the main action grid so the city screen keeps scene + commands in one viewport.

- `buildCityPanel(loc, options)` → stable root element (`#city-rail-panel`); `options.onBattle(battleId)` for patrols, `options.headerIcon` for the header sprite. The closure repaints in place, never touching the nearby panel above.

Content: header (title, home badge or Settle button when current location, helper-robot button → `openHelperModal()`), prosperity/crime meters (percent bars, crime `high` at ≥70), collapse warning at prosperity ≤ 10, contribution line, seven-period contribution SVG bar graph (fixed 252×64 viewBox, per-bar tooltip), unlocked goods chips + next unlock, and a Patrol button when current and `city.canPatrol`.

Actions: `setHomeCity(loc.id)` and `patrolCity(loc.id, getLang())`; patrol 201 with `battleId` hands off via `onBattle` without repaint. Errors map through the local `CITY_ERRORS` set to `ui.city.error.<code>`, default `not_found`. A `busy` flag serializes actions; notices survive repaints via closure state.

Gotchas:
- `loc.city` is mutated in place on settle success (`loc.city = res.data.city`) — the caller's location object is shared.
- City icons go through `city-icons.js` (`resolveCityIconKey`/`cityIconUrl`/`bindCityIconHover`), with emoji fallbacks in `spriteIcon`.
- Graph bars use `point.current` for the current period highlight.
