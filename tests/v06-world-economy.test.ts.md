Pins the world economy breadth: bank, contracts, caravans, events, repair and deletion.

- An item instance moves into the bank and back without losing condition; bank access outside a city is refused.
- A kill contract runs, pays rewards and starts its cooldown; caravans grant cargo, require the destination, consume it on claim and refuse abandonment without returning it; only one active contract at a time.
- Map markers expose factions, events and city services; location events rotate deterministically per window; repair needs materials as well as money.
- Deleting a character removes mission, faction and actor child rows.

Fixtures: port-0 Fastify (bank+contract+inventory+world routes), :memory: DB, world-event lookup + contract kill hook, fs-loaded data/i18n.
