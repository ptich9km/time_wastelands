Pins the AI agent cast, their economy and real battles against them.

- Cast: persistent agents seeded with tiers matching level; the tick does not fire twice inside one interval.
- Economy: producers supply the home shop with named units; GM service items never leak into the bot market and stale lots clear; winning miners level up in sync with their tier.
- Battles: a defeated agent stays dead two hours then revives at full HP; simulated bots reset to full HP on world tick; battle mobs carry name keys and guaranteed loot; battles start through the API, in mines, and return `agent_moved` when the target left; tired miners stay, stranded others return home.
- Hostile agents ambush only when the killer faction hates the character.

Fixtures: port-0 Fastify (agent routes), :memory: DB, fake timers for ticks.
