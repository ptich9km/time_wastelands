# location.js

Location screen: renders the current world point — biome background,
hotspots, NPCs with quests, dungeons, actions (professions, rest) and the
right-hand "players nearby" panel. Central hub between the map, city and
battle.

## Exports

- `renderLocation(root, locationId, options)` — screen entry point (routed
  from `main.js`): loads location data and assembles the page.

## Key internal functions

- `hashString` + `mulberry32` — deterministic RNG seeded by the location id:
  decor/hotspot scatter is stable across visits.
- `npcQuestBadges`, `npcQuestTone`, `questLockedText` (from `quests.js`) —
  quest badges and NPC quest availability; `compareNpcQuests` sorts the
  offer list.
- `cooldownRemainingSec` / `parseDbTime` — local rest cooldown math from
  server timestamps.
- `describeError` — maps server error codes to localized text (`t()`).
- `npcRoleText` — NPC role caption (trader, quest giver, …).

## Interactions

- "Players nearby" panel — `renderNearbyPanel` (see `nearby-panel.js`);
  helper panel — `helper.js`, activity scene — `scene-activity.js`.
- Travel — `travelWithProgress` from `map.js`; dungeons —
  `dungeon-catalog`/`dungeon.js`; professions — the `profession.js` modal.
- Newcomer onboarding — `shouldShowStartOnboarding`.

## Gotchas

- The screen must not duplicate the city card: the city renders in the
  right rail (`buildCityPanel`), never in the location action grid
  (pinned by `tests/client-city-rail.test.js`).
- Quest badges depend on `/api` fields — adding fields requires new i18n
  keys in both languages.

v1.96.1: a pad location shows a clickable teleport pad sprite
(`/assets/poi/teleport_pad.png`, `buildTeleportPad`) on the scene; clicking it
opens the same destination modal as the actions button.

Gotcha (v1.96.1 fix): `teleportRoutes` must be assigned from `teleportRes`
BEFORE `buildLocationScene`/`buildTeleportPad` run — the pad prop is skipped
when the route list is still empty. The assignment used to sit after the
scene build, so the pad never appeared on a fresh page load.

v1.96.1 (Institute re-theme): the teleport dialog is a compact destination
picker styled like the battle body-zone picker — `.teleport-route` rows with
the destination name and a `faction.<id>.name` territory + fee sub-line
(`ui.teleport.territory_fee`). The old `.btn btn-secondary` route buttons and
the `ui.teleport.route` key are gone. `TeleportRouteView` gained optional
`factionId`.
