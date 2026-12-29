Pins AI pressure systems: agents, heat, economy, bounties and metrics.

- Agents get best-in-slot allowed armor and battle medkit charges; a defeated agent stays dead two hours.
- Coordination: miner crews form and heat scales killer packs; the miner crew joins a battle started through the API.
- Host heat rises from hostile actions, decays hourly and feeds ambush pressure.
- Economic pressure: producers buy NPC shelf stock and raise inflation; producer lots are marked up and miners sell above base price.
- Bounty hunters: a bounty issues at high heat, the hunter prioritizes ambush, and the kill pays; heat, bounty and agent marks are exposed in the location API.
- Metrics: rolling events record, gauges expose, and the metrics endpoint serves.

Fixtures: :memory: DB, agent save/tick with fake timers, shop state, feed, fs-loaded data/i18n; no HTTP server.
