# client/js — index

Companion docs for this directory (screens/ and battle/ have their own index files):

- `api.js.md` — REST fetch wrapper: one function per endpoint, parental-pass
  gating with mini-game retry.
- `armor-set-lines.js.md` — shared armor-set tier preview wording for tooltips,
  paper doll and workbench.
- `audio.js.md` — WebAudio synth singleton, sampled weapon/melee SFX and
  pure item-to-sample mapping helpers.
- `city-icons.js.md` — city action icon keys/aliases, hover frame animation,
  preloading.
- `dungeon-catalog.js.md` — single-flight client cache of GET /api/dungeons and
  pure lookup/filter helpers.
- `hotkeys.js.md` — out-of-battle hotkeys (I/M) and browser-navigation guard,
  pure decision functions.
- `i18n.js.md` — client dictionary, t(), language switch and data-i18n
  application.
- `icons.js.md` — sprite icon builders with emoji/text fallback chains.
- `item-drag.js.md` — drag-to-equip state, compatible-slot highlighting and the
  global drag/drop navigation guard.
- `item-stats.js.md` — shared item stat formatting: armor zones, level gates,
  delta rendering, totals.
- `lobby-ws.js.md` — LAN lobby WebSocket transport: shared socket, reconnect
  policy, status/event subscriptions.
- `location-hotspots.js.md` — clickable fractional-coordinate zones over
  generated city and dungeon-portal backgrounds.
- `main.js.md` — SPA entry: boot, screen router, history, right rail, tab lock.
- `map-art.js.md` — deterministic world-map terrain stamps, biome pools and
  location icon art.
- `map-biomes.js.md` — explicit biome tile URL table for the world map ground.
- `music.js.md` — global crossfading soundtrack, weighted shuffle bag, resume
  state.
- `player-events.js.md` — per-character /ws/player push channel: interludes,
  lobby invites, trades, chat.
- `portraits.js.md` — the eight portrait sprite ids per gender and asset paths.
- `profession-icons.js.md` — profession icon map: PNG art with emoji fallback.
- `tab-lock.js.md` — one active game tab via Web Locks with a localStorage
  heartbeat fallback.
- `tooltip.js.md` — single shared tooltip node with scheduling and late-mouseout
  protection.
