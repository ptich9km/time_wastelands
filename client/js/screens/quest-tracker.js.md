# quest-tracker.js

Persistent right-rail quest tracker widget used by the location and map screens. Since v0.8 it lives in the rail, not on individual screens.

- `renderQuestTracker(options)` — async; fetches `getQuests()`, sorts and paints into `ensureRightRail().quest`. Options: `onOpen(questId)` — clicking a row opens the quest log focused on that card.
- `removeQuestTracker()` — removes the widget and bumps the generation counter.

Sorting: completed (ready to turn in) first, then objectives with `targetHere`, then kind rank (story → profession → other), then localized name.

Row markup: emoji marker by kind/status (🎭 story, 🛠 profession, ✅ ready, 📜 other), name + progress from `questProgress`, and for unfinished quests the first objective's target name/location with a `target_here` marker.

Gotchas:
- Generation counter guards against a stale response painting after `removeQuestTracker()` or a newer render — any new async paint path must re-check `mine !== generation`.
- The connected element is reused across screens so the panel does not blink while the request is in flight.
- Reuses helpers from `quests.js` (`questKind`, `questProgress`, `splitQuestGroups`) — do not duplicate quest taxonomy here.
