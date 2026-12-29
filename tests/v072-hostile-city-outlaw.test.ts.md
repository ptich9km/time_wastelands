Pins hostile faction cities and the outlaw (murderer) marking.

- Hostile cities: enemy faction is recognized while same-faction and allies are not; an enemy-faction character is attacked on arrival by guards and locals; a neutral character enters without a hostile battle.
- Outlaw marking: defeating a person marks the character and writes a chronicle kill event; ordinary human-tagged bandits and animals do not mark; the marking integrates with syncAfterBattle; an agent tick that kills another agent marks the killer; outlaw AI bots can be attacked without faction penalty, non-outlaw bots keep the penalty.

Fixtures: port-0 Fastify (world+agent routes), :memory: DB, agent ensure/tick with fake timers, real buildBattleState/FIELD_MAP_SIZE, fs-loaded data/i18n.
