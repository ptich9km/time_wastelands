Pins the default AI agent cast.

- A fresh world seeds 125 bots: 10 producers, 40 miners, 75 killers.
- A legacy 16-agent save is topped up without touching existing agents; all 125 bots stay whole after a due tick (the tick never deletes agents).

Fixtures: :memory: DB, agent ensure/tick with fake timers, fs-loaded data/i18n; no HTTP server.
