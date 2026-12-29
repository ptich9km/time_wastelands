# client-quest-tracker.test.js — companion

jsdom suite pinning v0.8 the right-rail quest tracker: a persistent,
scrollable list.

- Quest graph resolution: chain roots, steps and the next available step are
  resolved for display.
- Ordering: every active quest is kept (never cut off after three rows), with
  story and profession quests pinned above repeatable jobs; faction quests
  count as story.
- Click-through: the clicked quest id is passed to the quest log.
- Empty state renders instead of removing the panel.

Gotchas: mocked API and i18n from disk; the persistence contract means the
panel must survive screens with no quests.
