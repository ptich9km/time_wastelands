# client-v173-parental-gate.test.js — companion

jsdom suite pinning v1.73 the client-side parental gate.

- `api.gatedFetch` opens a blocking overlay when a request answers 403
  `parental_control_required`.
- The overlay presents the server task; solving it retries the original
  request with the single-use `X-Parental-Pass` header.
- Edge cases around task solving, wrong answers and retry accounting.

Gotchas: 15 tests against a mocked fetch layer; the header is single-use —
replays without solving must not pass; no server involved.
