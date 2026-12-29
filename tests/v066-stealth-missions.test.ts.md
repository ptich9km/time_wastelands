Pins stealth deployment and aggro rules for missions.

- Every operation deploys 1-2 hops from its office and never in a city.
- Assassination and eliminate enemies start unaware with a visible aggro radius; survive missions stay a straight defence; early rat-clearing missions count as stealth eliminations.
- Distant enemies idle until the player enters the radius; a standing player is spotted at the same distance a crouched one is ignored; a loud shot wakes the target and nearby guards.
- Prerequisite check: the pinned mission really is an assassination with a real target.

Fixtures: :memory: DB, real startBattle + runEnemyTurn + alertStealthMobs, fs-loaded data/i18n; no HTTP server.
