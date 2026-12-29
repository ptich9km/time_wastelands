Pins single-character LAN presence.

- The implicit single-character selection persists on the first protected request.
- A single-character account's login sets session character_id; /api/auth/me auto-select backfills it too.

Fixtures: port-0 Fastify with auth + installCharacterContext, session cookies, :memory: DB, login rate-limit reset helper. Small suite.
