# client-v119-feed-metrics.test.js — companion

jsdom suite pinning v1.19 chronicle AI-pressure metrics and new event types.

- The feed renders the AI pressure metrics section and bounty/buy events from
  `getFeed`.

Gotchas: `vi.hoisted` mock for `getFeed`, jsdom; single-test file — extend it
when the feed gains new server event shapes.
