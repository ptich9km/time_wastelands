Pins the chat system over the player websocket.

- A local message sends, reads, and both connected listeners hear it.
- Invalid input, wrong channels and non-members are rejected; spam is rate limited.
- Bot sale chatter arrives as a live local push and is never persisted.

Fixtures: real Fastify from fastifyOptions + player WS plugin, live `ws` clients with session cookies, :memory: DB, rate-limit plugin, fs-loaded data/config.
