Pins the LAN shared (co-op) battle API.

- A second player joins an active fight in the same location and turns alternate between players.
- The host can skip a disconnected player only after the timeout; when the host leaves a co-op fight, the host role passes to a living ally.

Fixtures: port-0 Fastify with session cookie auth (createSession/registerAccount/setSessionCharacter) + installCharacterContext, :memory: DB, shared battle repo helpers, fs-loaded data/i18n.
