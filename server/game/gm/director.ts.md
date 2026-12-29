# director.ts

v0.6-LANb: the AI game master is a context-aware selector over a curated event
list (`data` gm-events). It does not invent prose — it picks an eligible
directive and the client renders its localized name/description; a future
replacement selector can keep the wire format.

- `GmContext` — partySize, locationType, dangerLevel, recentEventIds (newest
  first; `event.cooldown` = how many recent picks must not repeat), optional
  battle context (inBattle, battleMode, battleRound, battlePlayers) and mine
  context (mineDungeonId, hasMineBoss).
- `pickGmEvent(data, ctx, rng?)` — three-stage fallback so a session never dies
  on filters:
  1. full filter (party size, battle context/mode/round, location types,
     danger band, cooldown) + weighted pick;
  2. same minus location/danger/cooldown filters;
  3. first event passing only the structural checks.
- Structural rules every path respects: `spawn_mine_boss` requires a mine
  dungeon without an active boss (`hasMineBoss` blocks a second spawn);
  battle-context events need a matching in/out-of-battle state.

Pure selection, weighted by `event.weight`; no DB.
