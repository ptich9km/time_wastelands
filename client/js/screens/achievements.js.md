# achievements.js

Character achievements screen (leaderboard-style full-bleed window), also embeddable inside the character sheet.

- `renderAchievements(root, options)` — builds the screen and loads `/api` achievements via `getAchievements()`. Options: `onBack`, `embedded`, `initialState.group`, `onStateChange(patch)` for route-state persistence.
- Data shape: server returns `{ achievements: AchievementView[], unlockedCount, totalCount, newlyUnlocked? }`; each view carries i18n keys (`nameKey`, `descKey`), tier, metric progress, reward money.

Flow: head (title + refresh/back) → group tabs (`all|combat|wealth|character|world|quests|craft`) → count line → message line for `newlyUnlocked` → card grid. Tabs re-filter the already-loaded list locally without a refetch; refresh re-fetches with a `busy` guard.

Cards: tier CSS class (`tier-N`, `is-unlocked`/`is-locked`), sprite icon with lock/medal fallback, progress bar (`progress/threshold` clamped to 1), tooltip assembled from i18n keys; ids in `newlyUnlocked` get `just-unlocked` highlight.

Gotchas:
- In `embedded` mode the title and back button are dropped; refresh joins the toolbar.
- Tab titles intentionally reuse the `group_hint` of the group (or `combat` for `all`).
- All strings via `t()`; icons come from `icons.js spriteIcon` with emoji fallback.
