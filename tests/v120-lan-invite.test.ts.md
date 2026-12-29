Pins LAN invite helpers and invite-code joining.

- Loopback vs LAN bind addresses classify correctly; port-qualified IPv4 URLs build for every non-loopback adapter; the network report marks loopback listeners as LAN-disabled.
- A short invite code is exposed and joins case-insensitively; a unique 4+ character prefix is accepted while unknown or short refs are rejected.

Fixtures: port-0 Fastify (lobby routes + WS), :memory: DB-free helpers for address classification. Small suite.
