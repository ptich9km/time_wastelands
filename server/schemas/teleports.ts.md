# teleports.ts

Zod schemas for data/teleports.json (v0.38): the paid teleport
network. Pads are ordinary POIs placed 3-5 graph steps from the
neutral start; a jump lands 3-5 steps from the faction base,
never inside a city (arrival must not start a massacre).

Exports:
- `TeleportRouteSchema` — id, from, to, factionId, `fee` charged
  in characters.money (army tags in the UI).
- `TeleportsFileSchema` — unique route ids, no self-routes, no
  duplicate from->to pairs.
- Types `TeleportRoute`, `TeleportsFile`.

Distance-ring rules (both endpoints at graph distance 1-3 from
the faction base, no city endpoints, known faction) are enforced
in loader.crossValidate via BFS `locationDistances`.
