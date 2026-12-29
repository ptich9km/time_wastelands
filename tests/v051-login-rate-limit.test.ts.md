Pins the login rate limiter in isolation (no DB, no server).

- Five failures block exactly one IP+login pair; other pairs are unaffected.
- The window expires after its TTL; a successful login clears the counter.

Fixtures: fake timers via `beforeEach` to control the clock. Tiny unit suite.
