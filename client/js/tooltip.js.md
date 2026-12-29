# tooltip.js

One shared tooltip node for native titles, stat rows and inventory cards. Per-list tooltips used to leave stale cards behind on fast pointer moves; now every binder schedules and hides the same node with the same active target.

Exports:
- `scheduleGameTooltip(target, content, delay=140)` — show `content` (`{ text | html, placement }`) after the delay for `target`; a new schedule supersedes the old one.
- `hideGameTooltip(target)` — hides, but ignores a late mouseout from a previous target (fast A→B move delivers B's mouseover before A's mouseout).
- `installThemedTooltips()` — global delegation: native `title` attributes are temporarily stripped and shown as themed tooltips, restored on hide.

The node carries both `.game-tooltip` (existing tests/selectors) and `.char-stat-tooltip` (rich item-card styles).
