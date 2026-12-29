# client-lan-invite.test.js — companion

jsdom suite pinning v1.20 LAN invite UI: deep-link auto-join, room code/link
box and manual join.

- Helpers: a pasted invite URL yields the lobby id; a raw code is accepted
  as-is.
- UI: `?lobby=` auto-joins and shows the copyable invite box; the lobby list
  joins via link or short code; loopback-only servers warn but still offer the
  room code.
- Nearby integration: right-clicking a nearby target auto-creates a room and
  invites exactly that target.

Gotchas: mocked API with fs-loaded screen sources; the loopback warning test
depends on the reported host address shape from the health endpoint mock.
