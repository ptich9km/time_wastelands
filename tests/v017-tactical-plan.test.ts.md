Pins the batched tactical plan endpoint on the battle API.

- A submitted plan executes step by step and resolves the enemy turn on endTurn.
- endTurn in the middle of a plan is rejected; execution stops at the first invalid step and returns the partial state.
- A shoot step at an empty hex is allowed through the batch plan.

Fixtures: port-0 Fastify (character+battle routes), :memory: DB, hex math from the server module. Small suite pinning plan atomicity.
