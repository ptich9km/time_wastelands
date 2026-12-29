Pins faction membership lifecycle and its quest effects.

- Data: 44 faction weapons (36 firearms + 8 launchers), each with an icon.
- Characters start neutral, join exactly one faction and refuse a second; joining hides other factions' open quests and completes the oath quest (also retroactively if joined before taking it).
- Faction quests gate on membership; leaving returns to neutral; starting or claiming another faction's quest is refused.

Fixtures: port-0 Fastify (faction+quest routes), :memory: DB, fs-loaded data/i18n.

v1.96: taking one faction's enlistment chain hides/blocks the other chains
(`other_chain`), `getFactionStates.candidate` marks the pending faction, and
leaving the faction re-opens every chain.
