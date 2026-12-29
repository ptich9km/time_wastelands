Pins agent market pruning.

- Only stale agent orders/lots expire, and an expired order's escrow is refunded.

Fixtures: :memory: DB, agent + lot/order repos, fake timers via beforeEach, fs-loaded data/i18n. Single-case perf-regression suite.
