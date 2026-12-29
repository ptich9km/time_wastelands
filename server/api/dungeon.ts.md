# server/api/dungeon.ts

## Purpose
Dungeon REST API (v0.2-C2a): list, enter, current run, next room, mine
movement, retreat and exit.

## Exports
- `dungeonRoutes(app: FastifyInstance)` — registers:
  - `GET /api/dungeons` — room graphs without mobs/loot; mine bosses are
    ticked lazily and exposed (`activeBoss`) to warn without revealing the map.
  - `GET /api/dungeon/current` — newest run of any status (a just-completed run
    reports its boss loot); literal JSON `null` distinguishes "no run" from 404.
  - `POST /api/dungeon/enter`, `/next` (classic rooms; mines must use `/move`),
    `/move` (one graph edge; uncleared combat cells or a spawned boss start the
    fight immediately, pack scaled by spawn config), `/retreat` (mines, keeps
    cleared cells), `/exit` (mines must be at the entrance; boss kill pays the
    replayed loot, HP untouched), `GET /api/dungeon/battle`.

## Gotchas
- `sync` already advanced the run after a victory — `next` only starts the
  battle for the room the run points at; completion flags come from the run
  (`bossKilled`), not from recomputing.
