Pins the enlistment-office mission system: rules, runs and API.

- Rules: level band and office location enforced; rank-gated operations stay locked until the ladder catches up, but an overleveled character can repeat lower bands to earn rank; the fee is paid in money, not tags; every mission kit is covered by its fee.
- Runs: acceptMission takes the fee, issues the kit and opens room 0; a mission battle carries its context; a fleeing mob does not abort, a fleeing player does; completion pays money/reputation/items every time and the perk once; fail closes the run; a dungeon run blocks accepting.
- API: catalog with canAccept, accept/exit flow, /next refused away from the office, two-hour cooldown timestamp exposed, unknown mission rejected.

Fixtures: port-0 Fastify (mission routes), :memory: DB, military rank sync + runWithCharacter, fs-loaded data/i18n.
