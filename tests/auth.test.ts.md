# auth.test.ts — companion

Server REST/WS suite pinning v0.4 accounts, sessions, per-character scoping
and the request-scoped character context (`installCharacterContext`).

- Registration/login/logout: session cookie issuance, duplicate login and
  short-password rejection, login throttling after five failures with reset on
  success.
- Character lifecycle: max six characters per account, custom stat/gender
  creation, deletion cascading to all child rows, cross-account access denied.
- Per-character isolation: inventories and quests stay separate; `addItem`
  writes only to the selected character.
- Legacy zero-account mode still serves the game without a cookie; game routes
  demand a session once any account exists; unauthenticated lobby sockets are
  refused while a session cookie connects; quest start returns the grouped
  lists the quest log renders.

Fixtures: Fastify built inline, `:memory:` DB from `openDb()`, real game data
from `data/`, WS tested with the `ws` client against a live listen.
