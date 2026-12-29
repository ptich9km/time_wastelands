# client-golden.test.js — companion

jsdom suite pinning v0.4 golden mob art chain and workbench sprite icons; the
screens are framework-free, so assertions are on rendered DOM nodes.

- `mobIcon` precedence: `_golden` first, then `_elite`, then the base sprite;
  elites keep the elite chain, plain mobs the plain sprite.
- Craft screen: real item sprites render when the API ships item definitions.

Gotchas: mocked API module, sprites verified on disk (fs); the precedence
order in `mobIcon` is the pinned contract.
