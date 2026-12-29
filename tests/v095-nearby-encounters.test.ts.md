Pins nearby-actor roles, encounter modifiers, mass fights and nearby trade.

- Roles: actors and agents map to raider/corsair/trader/miner; role and trade flags are exposed in the location API.
- Modifiers: outlaws and weight debuff double raider chances; road patrol and agent ambush rolls multiply and cap.
- Mass fights: a bandit/monster pack escalates into a larger mass fight; owner mass-fight chances roll and patrols scale; travel can start a territory-owner mass battle.
- Trade: traders sell ammo/medicine and miners buy/sell resources through agent endpoints; nearby actor traders and miners trade through their own endpoints.

Fixtures: port-0 Fastify, :memory: DB, agent ensure/tick + ambush rolls with fake timers, outlaw marking, fs-loaded data/i18n.
