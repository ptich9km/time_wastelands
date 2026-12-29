Pins the chat system over the player websocket.

- A local message sends, reads, and both connected listeners hear it.
- Invalid input, wrong channels and non-members are rejected; spam is rate limited.
- Bot sale chatter arrives as a live local push and is never persisted.
- Messages older than the 2-hour age window are filtered on read and swept
  from the table on the next send (v1.95).

Fixtures: real Fastify from fastifyOptions + player WS plugin, live `ws` clients with session cookies, :memory: DB, rate-limit plugin, fs-loaded data/config.
