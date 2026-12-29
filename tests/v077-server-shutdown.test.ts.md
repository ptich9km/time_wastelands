Pins graceful server shutdown with open websockets.

- Server.close() completes even with an open player websocket instead of hanging (the Ctrl+C hang regression).

Fixtures: real Fastify instance built from `fastifyOptions` with player WS plugin, a live `ws` client, :memory: DB, fs-loaded data/config. Two-case suite.
