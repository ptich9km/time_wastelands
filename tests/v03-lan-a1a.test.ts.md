Pins the LAN lobby websocket protocol end to end.

- Lifecycle: create (creator becomes host), duplicate create rejected, join broadcasts rosters, full/missing lobby errors, ready flags broadcast, leave shrinks the roster, host migration to the earliest remaining player, lobby deleted when empty.
- Listing: open lobbies visible from outside; joining while inside answers already_in_lobby; the HTTP list never leaks player IPs; maxPlayers validated 1..5.
- Start: opens a 5-player session and picks a GM directive; host-only and requires all ready.
- Protocol hardening: malformed names/modes/unknown messages rejected; ping/pong; a silent client is closed with code 4001.

Fixtures: Fastify + lobby WS plugin over real `ws` clients, fake timers for heartbeat/ping timeouts.
