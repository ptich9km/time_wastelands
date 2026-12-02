# LAN co-op plan (v0.6)

## Goal

Run a LAN session for **1–5 players** on one host machine. The host starts the
Fastify server; every player opens the game in a browser on the same network,
signs in (or uses the legacy no-account mode), selects a character and joins the
host's lobby.

Two adjacent directions are planned but deliberately separated from the first
slice:

- **AI world behaviour** — generated encounters, patrols, supply drops and
  faction activity driven by world state.
- **AI game master** — selects an event from a curated list according to party
  size, location, danger and recent history. It is a rule-based director now;
  an LLM can replace the selector later without changing the wire protocol.

## What exists after v0.6-LANb

- Lobby size is **1–5** (was 2–4).
- The host can start a session once every player is ready.
- A started session gets a stable `sessionId`, a snapshot of the party and an
  `in_game` lobby status.
- The AI game master picks a first event on start and a new one every
  `GM_EVENT_INTERVAL_MS` (2 minutes by default). Events come from
  `data/gm-events.json`, are filtered by party size / location type / danger
  and avoid repeating inside their cooldown window.
- The lobby room renders the current GM event and the recent history.
- No shared battle yet. Battles still belong to one character.

## Why shared battles are a separate stage

The battle engine is intentionally single-player today:

- `BattleState` has one participant with `kind: 'player'` and the literal id
  `player`.
- `applyAction` checks `currentActorId === 'player'`.
- `runEnemyTurn` resolves mob attacks against one `player` variable.
- `checkBattleEnd` declares defeat when that one player is down.
- `syncAfterBattle` writes rewards into the active character only.

Shared battles therefore require a real refactor, not a UI toggle:

1. Give every player participant a stable id (`player:<characterId>`).
2. Pass the acting participant id through `applyAction`, `battleHighlight` and
   the REST/WS payloads.
3. Replace single-player lookups with per-actor lookups and target selection.
4. Make defeat only when every player participant is down.
5. Run player turns sequentially and set `currentActorId` to the next living
   player.
6. Sync every participant's inventory, HP, XP and loot back to their own
   character row.
7. Keep the single-player path as the one-player case so existing saves and
   tests stay valid.

## Phase plan

### Phase 1 — session foundation (this slice)

- 1–5 lobby, host start, session snapshot.
- Rule-based GM event feed.
- Tests for the lobby and the event selector.

### Phase 2 — shared world presence

- Persist the party in the LAN session.
- Broadcast location changes and show party members on the map/location screen.
- Keep individual battles initially; party members can see each other and share
  GM events, but cannot join one battle yet.
- Add a party chat/event feed so the session is useful before battles.

### Phase 3 — shared battles

**First slice landed:** location battle presence, join as ally/enemy, real
player participants, sequential player turns, team-based victory, PvP shooting,
and HP/ammo settlement for joined characters.

Landed in the second slice:

- Per-character rewards: joined allies get their own XP, level-up and loot;
  `rewards_json` stores the full per-character map and WS `end` is personalized.
- Reconnect/timeout: `disconnectedAt` is maintained from battle sockets; the
  host can skip an offline actor after 30 seconds.
- A location now returns and renders `activeBattles[]`, so several fights can
  coexist and each has its own join buttons.
- The GM director receives `inBattle`/`battleMode`/`battleRound`, selects
  battle-specific events, and writes the chosen event into the battle banner.

Still open:

- Joined enemies do not receive PvE rewards (by design); PvP rating/economy is
  future work.
- Auto-skip after the timeout is host-triggered, not a server timer.
- Lobby events still only reach clients viewing the lobby; the battle banner
  carries the current event, but there is no battle-side event history.

### Phase 4 — AI world behaviour

- Event director reads world state (danger, faction control, recent kills).
- Spawn/patorl changes are data-driven and testable with a seeded RNG.
- AI GM can chain events from the list (storm → wounded convoy → ambush) while
  still choosing only from approved content.

## Protocol notes

- The lobby socket is `/ws/lobby`; the battle socket stays `/ws/battle/:id`.
- Session state is in memory on the host. A server restart ends LAN sessions;
  characters and their saves remain in SQLite.
- `data/gm-events.json` is validated at startup; every event needs RU/EN
  `nameKey` and `descriptionKey`.
- Do not expose player IP addresses in `GET /api/lobby` or in session views.

## Test plan

- `tests/v03-lan-a1a.test.ts` — lobby create/join/leave/ready/list and the new
  1–5 / start rules.
- `tests/v06-gm-director.test.ts` — context filters, cooldowns and fallback.
- Later: engine tests with two player participants, a shared battle REST/WS
  test and a two-client reconnect test.
