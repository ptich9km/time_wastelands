# forage.ts

v0.70 wild forage patches on the battlefield (mushrooms, herbs; v1.14 wood
bundles). Gathering is a normal AP action handled by the engine; loot is granted
by `service.ts` via the `forageLoot` side channel.

- `pickForageHex(state, rng, taken?)` — random free hex (default blocked set =
  participants + obstacles + crates); null when the map is full.
- `rollBattleForage(state, rng, count = 1)` — spawns 1–2 patches on free hexes
  (caller decides the count; forest/swamp get two outdoors). Per patch:
  45% wild_mushroom, 40% wood (qty 2, 35% ×3), 15% wild_herbs; ingredient qty 2
  at 25%. Appends to `state.forageables` with sequential `forage_N` ids and
  returns the new count.

Mutates `state.forageables`; called from `start.ts` at battle creation.
