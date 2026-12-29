# scene-activity.js

Scene vignettes for solo activities and caravans: an HTML art layer overlaid on the location painting, fed by 1024px panels from `atlas_poi_props1.png`. Muzzle flashes are baked into the art; a CSS recoil/brightness pulse makes the still image read as live combat.

- `buildSceneActivityStage(kind, options?)` — builds `.scene-activity-stage.kind-<kind>` with the art image; `options.seed` is reduced mod 2 and stored in `dataset.seed` for CSS pose variants. Unknown kinds fall back to `crossfire`.
- `activitySceneKind(activity)` — maps an activity row (or plain string) to `'faction'|'stalker'|'crossfire'` by substring match on `titleKey`/`id`; default is `crossfire` (generic solo ambush reuses the stalker panel).

Gotchas:
- `caravan` has a dedicated panel but `activitySceneKind` never returns it — caravan staging is chosen by the caller, not this mapper.
- Kind detection is fragile substring matching against the i18n template key (`faction_call`, `stalker`); renaming a `titleKey` changes the vignette.
