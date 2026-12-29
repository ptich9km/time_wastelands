# missions.js

Enlistment-office screen: operations list and room progress. The office owns missions and run state; its store and blueprints live in the unified shop ("Enlistment office" department), not here.

- `renderMissions(container, options)` — async; loads `getMissions()` + `getCharacter()` in parallel. Options: `onBack(locationId?)`, `onBattle(battleId)`, `onCharacterUpdated(character)`.
- `disposeMissionsScreen()` — stops the cooldown countdown; the router calls it on leave.

UI: wallet strip (money, operation tokens, military rank + progress to next rank), then either the active run (room strip like the dungeon screen, plus a "skills do not grow in missions" warning) or the office list. The list shows only missions whose `officeLocationId` matches the current office; filters all/available/locked; sort by minLevel → fee → localized name. Cards: meta chips (level range, scaled level, min rank, fee, rooms, battlefield), reward line + item grid, objective (survive/assassinate/eliminate), kit items, cooldown line, lock reason on the disabled accept button.

Cooldown: one shared 1 s timer ticks all `.mission-cooldown[data-cooldown-until]` nodes, formatting h/m/s and flipping to `cooldown_ready`; self-stops when all expire or the scope detaches.

Actions: accept → `missionAccept(id)` then reload; next room → `missionNext(getLang())` → `onBattle`; exit with confirm modal → `missionExit()` then reload. Errors map through `MISSION_ERRORS` to `ui.mission.error.<code>`.

Gotchas:
- Perk points are shown only for the first completion (`completions === 0`); repeat runs note `reward.first_done`.
- Scroll position of the missions section is preserved across re-renders.
- Accept does not navigate — the run appears after reload; battles always hand off via `onBattle`.
