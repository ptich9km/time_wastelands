# Repository notes (compact)

`time_wastelands` («Пустошь: Ржавый предел») — post-apocalyptic online RPG:
Fastify + SQLite server, static-ES-module client, hex battles, world
simulation, LAN co-op. This file is the **compact map**: paths, commands,
directories, architecture and the standing design decisions. Two companion
documents carry the rest:

- `docs/CODEBASE.md` — the detailed navigator (where to edit for a typical
  task, data flow, screens list). Read it first for any non-trivial change.
- `docs/AGENTS-archive.md` — the frozen full version contract (v0.x → v1.94,
  ~330 KB of per-version decisions). Consult it when you need to know WHY a
  mechanic is shaped the way it is. Do not append to it; new work is recorded
  in `docs/journal/YYYY-MM-DD.md` instead.

## Architecture (short)

- Entry: `server/index.ts` — load data/i18n → open DB (`openDb()`, explicit
  `ALTER` migrations for old saves; `CREATE TABLE IF NOT EXISTS` alone does
  not add columns) → register REST + WS → serve `client/` statically.
- `server/api/*.ts` REST, `server/ws/*.ts` websockets (`battle`, `lobby`,
  `player`). `installCharacterContext` wraps every `/api/*` handler in
  `runWithCharacter(...)` (AsyncLocalStorage); repos call `activeCharacterId`.
  Auth: session cookie `tw_sid`, scrypt accounts, max 6 characters per
  account; zero-account mode is legacy + localhost-only.
- Rules layer `server/game/**` is pure where possible: the battle engine
  (`server/game/battle/engine.ts`, `applyAction`) never touches the DB —
  `service.ts` reads skills/perks/config and passes numbers in. Post-battle
  HP/XP/loot/ammo settlement lives in `server/game/battle/sync.ts` only.
- Client: no bundler. `client/index.html` loads `style.css`, `battle.css`,
  `ui-textures.css`, then `client/js/main.js` (router, history, right rail,
  tab-lock). Screens in `client/js/screens/*`, shared battle math in
  `client/js/battle/hex.js` — a manual port of server `hex.ts`/`los.ts`; keep
  both sides in sync (`tests/client-hex-parity.test.js` pins it).
- World simulation is lazy: agents, mine bosses, city prosperity, feed and
  interludes tick on reads with timestamps, there is no background job.
- DB `game.db` (WAL, gitignored), schema `server/db/schema.sql`; child-table
  cleanup on character delete is explicit (foreign keys are off).

## Launch and checks

```bash
npm i
./start-game.sh            # Linux launcher, localhost (start-game.cmd on Windows)
./start-game.sh --lan      # HOST=0.0.0.0 for LAN play
./start-test.sh            # main game.db + six seeded test characters (tester/tester123)
./scripts/start-mcp-test.sh [--reset]   # isolated browser-test server (needs MCP)
npm run build              # tsc (server+tests) and tsc -p client (JSDoc, no emit)
npm run validate-data      # Zod over data/*
npm run validate-i18n      # ru/en key parity
npm run lint               # Biome (formatter intentionally off)
npm test                   # vitest run, all suites
npm run sim                # battle simulation, warnings are informational
```

- **Node version matters**: `better-sqlite3` is built for Node 22. The system
  Node may be newer and fail with a module-ABI error. Use
  `npm exec --yes --package=node@22 -- node node_modules/vitest/vitest.mjs run`
  (same trick for `tsc`/`tsx`), or the launchers, which fetch Node 22 into
  `.tools/node` (gitignored) — `export PATH="$PWD/.tools/node/bin:$PATH"`.
- Tests are self-contained: Fastify on port 0, `:memory:` DBs. On an 8-core
  machine run the full suite as `npx vitest run --maxWorkers=2` (default pool
  gives load ~20 and random 5 s timeouts).
- `MCP_TEST_API=1` registers test-only routes in `server/api/testing.ts` —
  never enable on a public server (see `docs/testing-mcp.md`).
- Test characters (`start-test.sh`): login `tester`/`tester123`, six level-10
  feature-named characters with the full catalogue; idempotent refresh.

## Directory map

| Path | Contents |
|---|---|
| `server/index.ts` | boot: data → DB → REST+WS → static client |
| `server/api/` | REST routes (`battle`, `shop`, `chat`, `quests`, …) |
| `server/ws/` | websocket servers (`battle`, `lobby`, `player`) |
| `server/game/` | rules: `battle/` (engine, ai, sync, stealth, pvp-timer), `entities/` (character, quests, faction, npc-stats…), `world/` (agents, city-prosperity, interludes, po…), `economy/`, `items/` |
| `server/db/` | `schema.sql`, `index.ts` (`openDb()` + migrations), `*-repo.ts` |
| `server/schemas/` | Zod schemas + `loader.ts` (data validation, cross-checks) |
| `server/scripts/` | seeds, validators, balance sims |
| `client/js/screens/` | one file per screen (`main.js` routes them) |
| `client/js/battle/` | `hex.js` (client port), `hex-render.js`, sprites, vfx |
| `client/assets/` | runtime sprites only (extracted from `import/`) |
| `data/` | Zod-validated JSON (`items`, `mobs`, `world`, `quests`, …), `config/battle.json`, `config/server.conf`, `i18n/ru|en.json` |
| `tests/` | vitest suites (TS server-side + jsdom client-side) |
| `scripts/` | python data migrations / art cutting (idempotent) |
| `art_extraction/` | numbered art prompt docs + `tools/` |
| `import/` | human-owned original art — **never delete/move/clean** |
| `docs/` | `CODEBASE.md`, `STATE.md`, `AGENTS-archive.md`, `journal/` |

## Signature mechanics (standing design decisions)

Treat these as the game's basis; changing them needs an explicit user
decision. Full reasoning per version: `docs/AGENTS-archive.md`.

1. **Shops are resource markets.** NPC shelves stock only basic resources +
   the four supplies (`chemicals`, `electronics`, `energy_cell`,
   `rare_crystal`), quantities scale with city prosperity. Ready gear reaches
   shops as persistent `shop_lots` sold by players and AI producers/miners;
   never delete lots on a timer.
2. **Gear recipes are one-use scrolls**, distributed by source: City Library
   (levels 1–6 non-faction), faction bases (rep + front tokens), enlistment
   offices (operation tokens + rotating pool), Integral Institute lab
   (circle rep + tokens). Workshop training teaches only non-gear recipes.
   Invariants are enforced in `server/schemas/loader.ts`.
3. **Repair degrades permanently** (`repairedMaxDurability`); never soften.
4. **6 free stat points per level** (`STAT_POINTS_PER_LEVEL`), 12 at creation,
   `STAT_MAX = 50`. Do not change the rate.
5. **NPCs use the player stat system**: `hpMax = calcHpMax(end) + hpBonus`,
   AP is a pool (`npc-stats.ts`); aim zones via `chooseNpcAimZone(rng)`
   (torso 65 / legs 15 / arms 10 / head 10).
6. **Armor can fully absorb a hit**: final damage may be 0; logged as `hit`
   with `meta.damage: 0`. No minimum-1 rule.
7. **Telegraphs**: damage/heal ×2 multipliers; area telegraphs hit every
   opposing-side participant (heal/rally: same side), never the caster's side.
   NPC explosions DO hurt everyone including their own team (v1.72), with
   ×2 telegraph and ×2 mob-explosive multipliers at the epicentre.
8. **Weapon upgrades are family-specific** (`server/game/items/upgrades.ts`),
   melee gets a damage slot instead of accuracy; torso armor gets 3 plate
   slots (asbestos/titanium/lead) stored in legacy upgrade columns.
9. **Escape zone**: the leftmost column (q=0) is the retreat zone with a soft
   green glow; `flee` as an action always fails — leaving costs two
   round-end turns inside the zone (`ESCAPE_ROUNDS`), and it fails mission /
   expedition runs.
10. **Death costs the whole unequipped backpack** (+10% chance for the
    equipped weapon, −10% money, respawn at start). Perks that promised
    partial resource loss are dead (`stay_with_me`) — open debt.
11. **Faction standing is X4-style logarithmic, cap 40**; raw points map to
    visible standing, negative deltas apply directly. Circles/guilds stay
    linear, joined for a fee, and are separate from the territorial faction.
12. **Uniques, soulbound and instance quality**: one inventory row per gear
    instance, `bound_to` blocks transfer paths only, quality is an instance
    property (`inventory.quality`), bank/lots/trade preserve condition,
    upgrades and ammo rounds.

## Data, i18n and art rules

- `data/*.json` is Zod-validated at boot; invalid data exits the process.
- Every user-facing string goes into **both** `data/i18n/ru.json` and
  `en.json` (identical key sets). `validate-i18n` checks parity.
- `validate-data` prints ~16 expected non-fatal `levelRange` warnings —
  known, do not "fix" them unless asked.
- `data/config/server.conf` is the INI tuning layer (port/host, load limits,
  `balance`/`spawn` overrides); `PORT`/`HOST` env vars win.
- Art: everything human-supplied lives in `import/` (never delete or move);
  runtime sprites are extracted into `client/assets/` only. Every image-model
  request is a square 1:1 sheet (2048×2048), a sprite atlas — never a poster;
  forbid thin elements (chains, wires, thin barrels). Chroma-key trap: never
  full `--despill` on violet/purple interiors, use `--despill-fringe`. Prompt
  docs and cut commands: `art_extraction/0*.md` … `5*.md`.
  - **Cutting rule (mandatory, never improvise)**: every cut of generated art
    into runtime sprites goes through `art_extraction/tools/sprite_tools.py`
    (`cut_grid` for N×M atlases, `cut_sheet` for a single strip, `cut_rows`
    for misaligned grids). Never write ad-hoc PIL resize scripts — a naive
    cell→canvas resize keeps the cell's empty background and yields
    half-invisible sprites (broke 30.12 with the battle props sheet: content
    14–31 px of a 48 px frame instead of 28–42). Before cutting, read
    `art_extraction/01-pipeline.md` (canvas/figure contract per art type) and
    `art_extraction/04-toolbox.md`. After cutting, verify: opaque-content
    bounding box matches the figure contract (not a sliver at the frame
    bottom), zero magenta-ish spill pixels, visual contact sheet.

## Subsystem invariants (gotchas that broke before)

Economy:

- `sellItem` caps the sale at the current buy price (`getShopBuyPrice`) so
  stacked discounts never create a buy-low/sell-high loop; buy pricing is one
  shared path (`getShopBuyContext`/`getShopBuyPrice`), never a local
  `buyMult` in the API.
- Vendor value: weapons/armor 16% base (8% at the normal sell rate), others
  50%; `tests/v06-craft-arbitrage.test.ts` must stay green (craft output may
  not exceed input base value), dismantle uses vendor value (no profit loop).
- Shop tests that pin base prices must pass `worldEvents: undefined` game
  data (rotating event `shopPriceMult` would shift them).
- One-use recipe scrolls are consumed by `craft()`; faction/lab/office
  blueprints stay out of `rollRecipeDrops`.

Battle server:

- The engine is pure: no DB access, config/numbers come in as arguments.
  AP costs come from `battle.json` `apCosts` copied into `BattleState.apCosts`
  — never reintroduce a local AP table in the client.
- `syncAfterBattle` runs the full outcome pipeline for **every** player
  participant inside the host's `runWithCharacter(hostCharacterId)` context;
  an ally's last hit must not write the host's loot. Per-viewer rewards live
  in `battle_sessions.rewards_json` (`{ hostCharacterId, byCharacterId }`).
- Ammo settlement subtracts spent rounds from the starting rows only, at the
  top of sync, before loot is added — or same-caliber pickups get overwritten.
- Skills do not grow in mission battles (`context.missionId` gates it);
  missions pay perk points instead.
- Cities are safe zones, but siege routes/join and faction strategy must keep
  working (`isSafeZoneLocation` covers cities; `safeZoneLocationIds` stays
  sector-only).

Battle client (`battle-map.js`, `hex-render.js`):

- The map SVG is rebuilt on every WS update, so transient VFX live in a
  separate layer and persistent marks are re-appended from data arrays; do
  not put a full `redraw()` on hover paths (it rescales the height-fitted
  board and jumps the viewport).
- Status lines (`.battle-hint`, `.battle-error`) reserve one fixed line even
  when empty, and banners/plan bars are absolute overlays — anything that
  changes in-flow height rescales the viewport-fitted map.
- Animations/sounds derive from WS state diffs in `detectEffects()`: no HP/log
  delta means no effect by design; explosions come from `meta.blast`, never
  from matching translated log text.
- `runEnemyTurn` records routes in `Participant.movePath` and bumps `moveSeq`
  once per moving turn; `hex-render` consumes it once (keep the guard or a
  redraw replays old paths). Do not redraw after a player move's WS state
  (that snaps the walk tween).

Data pipelines:

- Gear data passes run `scripts/setup-trade-basis.py`, then
  `scripts/gen-notebook-blueprints.py` (scroll pages), and `recut-item-icons.py`
  for icons. Do not run the retired `tz_*` generator/retier scripts — they
  would recreate deleted content (see `docs/AGENTS-archive.md`, v0.43).
- `item.level` is the **tier** (1–8: offer/caravan/boss-drop pools);
  `item.requirements.level` is the **character gate** (1–22). Confusing them
  broke armor absorption once (`weaponArmorLevel` needs the character gate).
- Scripts that edit i18n must assert the key count did not change — a
  renaming script once dropped two keys before writing.
- New lore/balance numbers that tests pin belong in `data/config/battle.json`
  (Zod-checked), not in code constants.

## Typical tasks — where to look

- New screen: `client/js/screens/<name>.js` + route in `main.js` +
  `ui.*` keys in both i18n files; nav/entry button depends on screen type
  (see `docs/CODEBASE.md`).
- New item/recipe: `data/items.json` / `data/recipes.json` + i18n + icon +
  a source (shop stock, training offer, scroll drop pool or blueprint) —
  content-source invariants are pinned by tests.
- New mob: `data/mobs.json` (+ abilities/i18n keys validated), sprite in
  `client/assets/mobs/<id>/`.
- Battle mechanic: `server/game/battle/engine.ts` (pure) + `service.ts`
  wiring + `data/config/battle.json` tuning + client effects in
  `battle-map.js`/`hex-render.js`.
- Old saves: any new column needs an explicit migration in `openDb()`
  (`server/db/index.ts`), not just a `CREATE TABLE` change.

## Source of truth and process

- Executable code and tests win over prose. `README.md` is a player overview
  and may lag; specs under `specs/` are historical.
- Project memory: `docs/journal/YYYY-MM-DD.md` (append per day, what/why/
  checks/open questions) and `docs/STATE.md` (current queue, debt).
- Verification gate before any commit: `npm run build`, `validate-data`,
  `validate-i18n`, `lint`, full `vitest run --maxWorkers=2`.
- Commit messages: English, conventional (`feat|fix|refactor|test|docs|chore(scope): description`); no AI/agent attribution, no `Co-Authored-By`.
  Never commit without the user's manual check.
- Never stage `import/`, `game.db*`, `.tools/`, `node_modules/`,
  `.playwright-mcp/` (gitignored).
