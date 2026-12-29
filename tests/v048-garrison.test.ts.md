Pins garrison squads and city/location assaults.

- Squad: a strength number becomes a small unique squad, reconstructible from battle context.
- Assault: a real siege battle starts with the garrison wave; synthetic garrison participants resolve during the enemy turn; assaulting your own faction is rejected; a faction can claim neutral ground locally while a neutral character cannot; city sieges work inside the city safe zone.
- Capture applies through the host sync pipeline after the final room; a won assault updates the strategic controller; defeat reduces the garrison and the strategic tick replenishes it.

Fixtures: port-0 Fastify (garrison routes), :memory: DB, strategy seed/tick helpers, fs-loaded data/i18n.
