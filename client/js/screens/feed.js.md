# feed.js

Read-only world chronicle: live world events, active mine bosses, caravans, battles and the server's append-only GM feed, combined into one screen with 15 s auto-refresh.

- `renderFeed(container, options)` — async; options `onBack()`. Loads `getFeed()`, paints, then polls every 15 s; the timer self-disposes when the wrap detaches.
- `disposeFeedScreen()` — clears the refresh timer (router calls it on leave).

Sections in order: World (rotating events with tone class + window end), Factions (strategy: owned-location counts, resources, war/alliance relations — only when factions exist), AI activity (hourly metrics: ambushes, deaths, bounty hunters, economy/market, heat, agent mix), Bosses, Caravans, Battles (host/players/mode), Chronicle (the GM event log).

`feedText(entry)` is the kind→line mapper for ~20 chronicle event kinds (`gm_event`, `mine_boss_*`, `agent_*`, `player_kill`, `bounty_*`, `faction_*`, `activity_*`); every payload field is type-checked before use and missing pieces degrade to `ui.feed.unknown_*` keys or the line is skipped (returns null).

Gotchas:
- Chronical rows get special classes: kills → `tone-murder feed-murder`, achievements → `tone-gold`, boss kills → `tone-loot`.
- Faction names fall back to `faction.<id>.name` when the strategy block omits a nameKey.
- `busy` guard on refresh; status line shows `updated` with the server's `data.now`, not local time of the render.
- Player names arrive as raw strings (no nameKey) — only NPC/agent names are translated.
