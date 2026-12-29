# AGENTS.md — архив контрактов версий (заморожен 2026-12-29, v1.94)

Это бывший `AGENTS.md` проекта: детальные контракты и история решений по всем
версиям от stage-костей до v1.94. Файл сокращён до компактной карты (см.
корневой `AGENTS.md`), история перенесена сюда без изменений содержимого.

Правила работы с архивом:

- Источник истины — исполняемый код и тесты, а не этот файл: где контракт и
  код разошлись, контракт считается устаревшим, а не код ошибкой.
- Новые записи версии пишутся в `docs/journal/YYYY-MM-DD.md`; сюда разделы не
  дописываются (файл заморожен как срез истории).
- Разовые уточнения текущей механики добавляются в корневой `AGENTS.md`
  (кратко) и в журнал (подробно), а не сюда.

---

# Repository notes

## Game basis / signature rules (v1.51)

These are fundamental design constraints of the game, not a temporary balance
pass. Treat future changes as violating the basis unless the user explicitly
changes it:

1. **Shops are resource markets.** NPC shop shelves stock only basic resources
   and ingredients (plus the four basic supplies `chemicals`, `electronics`,
   `energy_cell`, `rare_crystal`). Resource quantities on the shelf scale with
   city prosperity (`applyCityProsperityStock`, factor `0.5 + prosperity/100`,
   applied on each restock). NPCs never sell ready weapons, armor, backpacks,
   medicine, ammo or throwables, and the old high-tier gear offer rotation is
   retired (`ensureShopOffers` returns `[]`).
2. **Gear and supplies reach shops as persistent lots.** Crafted/produced goods
   are sold into city shops by players and by simulated AI producers/miners as
   lots (`shop_lots`) with their own prices. Lots stay on the shelf until a
   player or an AI bot buys them; `pruneAgentMarket` must never delete lots on a
   timer (it still refunds stale agent buy orders). AI miners sell extracted
   resources as lots; AI producers sell crafted gear lots and buy shelf lots.
3. **One-use recipe distribution (all gear recipes are one-use scrolls):**
   - **City Library** (`data/library-blueprints.json`, `/api/library`, shop
     department `library`): character-level 1–6 weapons and armor that are not
     faction gear or Institute technology, priced in army tags.
   - **Faction bases** (`data/faction-blueprints.json`): every faction weapon
     and every faction armor piece (12 faction armor sets = 4 factions ×
     light/medium/heavy in `data/armor-sets.json`), for faction reputation +
     front tokens (earned from enemy patrols/contracts).
   - **Enlistment offices**: rotating one-use item/weapon blueprints for
     operation tokens + army tags (`office-blueprints.ts`, pool excludes
     library/faction/lab scrolls), plus the static supply store
     (`data/mission-store.json`) selling medkits, ammo, stimulants and
     AP/incendiary rounds.
   - **Integral Institute** (`data/lab-blueprints.json`, `/api/lab`, shop
     department `lab`): one-use laser/plasma/Gauss weapon blueprints for circle
     (guild) reputation + circle tokens. Circle contracts pay circle tokens via
     `addFrontTokens(db, guildId, ...)` in `claimContract`.
   - Workshop training (`data/training.json`) only teaches non-gear permanent
     recipes (ammo, consumables, explosives, materials); weapon/armor/backpack
     recipes must not return to training. Tutorial quests may still grant starter
     recipes as quest rewards.
4. **Classifier invariants live in `server/schemas/loader.ts`:** shop stock must
   be basic resources; every non-faction/non-lab 1–6 weapon/armor must be in the
   library; every faction weapon/armor must be in faction blueprints; scroll
   ownership (library/lab/faction/office) is exclusive; mission store items are
   consumables or ammo.
5. **Repair degradation stays permanent.** Repair lowers the item's overall
   durability ceiling permanently (`repairedMaxDurability`, `repairMaxLoss` in
   `battle.json itemCondition`). Never remove or soften this signature feature.
6. Data pipeline: `scripts/setup-trade-basis.py` is idempotent and rebuilds the
   resource shelves, faction armor, all missing gear scrolls/recipes and the
   library/faction/lab/office/store catalogs; run
   `scripts/gen-notebook-blueprints.py` afterwards for new sketches/scroll pages.
7. **Stat growth is a signature feature: 6 free stat points per level.** A
   character starts with `CREATION_POINTS = 12` stats at creation and gains
   exactly `STAT_POINTS_PER_LEVEL = 6` free stat points per level (`applyLevelUp`
   in `server/game/battle/formulas.ts`); `STAT_MAX = 50`. Total at level 22 is
   12 + 6 × 21 = 138 points. Do not change this rate, do not reintroduce 12 or
   5 points per level, and do not advise raising it unless the user explicitly
   asks — 6/level is the intended balance and build-choice constraint.
8. **NPCs use the player stat system (v1.57).** Every NPC (data mobs, generated
   actors, agents, patrols and their scaled/elite/golden variants) derives
   `hpMax = calcHpMax(stats.end) + hpBonus` and `apMax = calcApMax(stats.end)`
   (`server/game/entities/npc-stats.ts`). `hpBonus` is a flat per-NPC value so
   all pre-v1.57 HP readings stay unchanged; END is chosen by level band and
   role (`npcEndForLevel`: 1/2/3/4/5/6/7 per band, bosses/brutes +1, fragile
   pack -1, capped 1..8). `moveAp`/`attackAp` are action costs only, not the
   AP pool; NPCs may perform multiple actions per turn while AP lasts. Do not
   revert HP/AP to explicit `moveAp + attackAp` pools. NPC aim-zone choice is
   weighted by `chooseNpcAimZone(rng)` in `server/game/battle/ai.ts`: torso
   65%, legs 15%, arms 10%, head 10% (it consumes the battle RNG and replaces
   the old fixed `preferZone`).

9. **Armor can fully absorb a hit (v1.58).** `damage.minDamage` is 0; final
   damage after armor/penetration may be 0. A 0-damage hit is still logged as
   `hit` with `meta.damage: 0`, keeps HP unchanged, and the client shows a
   floating `0` with the hit animation. Do not restore a minimum of 1.

10. **Telegraph area basics (v1.65).** Every damaging telegraph multiplies
    damage ×2 (`TELEGRAPH_DAMAGE_MULT`) and healing telegraphs multiply heal
    ×2 (`TELEGRAPH_HEAL_MULT`). Circle and line telegraphs affect every
    opposing-side participant inside the marked area (and apply ability
    effects to each victim); the caster's own side is never damaged. Heal and
    rally telegraphs affect every same-side teammate inside the area (never
    enemies). Do not collapse area telegraphs back to the single pending target.

11. **NPC explosives and finite munitions (v1.66).** Human NPCs from level 4
    carry grenades (molotov from level 8); launcher owners carry a few finite
    rockets. Only `boss_candidate` mobs may set `munitions.infinite`, and
    infinite ammo never enters loot. NPC grenades/rockets are yellow explosive
    telegraphs (`explosive: true`, radius 1 / 3×3, highlighted epicenter),
    never immediate shots; they cannot start on round 1, respect cooldown 3
    and one active explosive telegraph per side. Resolution damages every
    participant in the area (v1.72: an NPC blast also hurts the caster's own
    team — only telegraphs stay side-safe), ×2 at the center as a telegraph and
    ×2 again for a mob explosive since v1.81 (`MOB_EXPLOSIVE_DAMAGE_MULT`, i.e.
    ×4 over the item/mob base at the epicentre, neighbour mult on adjacent
    hexes), and spends one munition.
    Remaining finite ammo drops via `collectLoot`. An NPC may plan two throws
    or two launcher shots in one turn (`pendingAbilities`) when it has two
    charges (or infinite boss ammo) and enough AP: throws pay both `apCost`s;
    two rockets pay shot + `apCosts.reloadHeavy` + shot (one rocket per tube).
    The second target hex must be a different, spread hex (`spreadHex`), never
    the same center.

12. **Weapon upgrades are family-specific (v1.70), projectiles arc over low
    cover, and torso armor gets plates.**
    - Weapon slots (`server/game/items/upgrades.ts`), all max level 3: melee
      only damage; firearms (pistols/automatics/snipers/shotguns/MGs/Gauss/flare)
      extra magazine + scope (range) + muzzle device (accuracy); lasers extra
      battery + scope + lens for damage OR range (one lens variant is locked
      for all 3 levels); plasma extra battery + scope + accelerator (range) OR
      accumulator (damage) (one variant locked for all 3 levels); launchers
      only scope. Energy range variants live in `condition.accuracy`, energy
      damage variants in `condition.damage`; `weaponAccuracyBonus` must receive
      the weapon so energy range never becomes hit chance. `rangeMaxLevel` is 3.
    - `hasProjectilePath` (`los.ts` + client `hex.js`) is used for thrown items,
      rocket shots/highlights and NPC explosive targeting/resolution. Low cover
      (rock, crate, tree, bush) is flown over; wall, small_building, barricade
      and `holo_barrier` stop projectiles. Normal shots still use LOS.
    - `hologram_barrier` is a player-only thrown item (price 20, craft recipe
      1 scrap_metal + 1 polymer = 20 base value, taught in training). It places
      obstacle type `holo_barrier` on an empty hex within range 2 for 3 rounds:
      blocks movement, LOS, melee and projectiles; occupied hexes reject with
      `occupied`. NPC AI and pending-explosive resolution must skip it.
    - Torso-slot armor (the vest/"жилет") has 3 plate slots (`armor-plates.ts`),
      each choosing a material and a coverage zone (head/arms/torso/legs):
      asbestos = +8 physical armor in the zone; titanium = +8 energy armor
      (laser/plasma) in the zone; lead = +10% radiation protection in the zone
      and +1 poison/infection resistance. Plate codes are stored in the three
      legacy upgrade columns of armor rows (`upgrade_accuracy/magazine/range`
      = slots 0..2, code `1 + materialIndex*4 + zoneIndex`), preserving bank,
      trade and lot serialization. `POST /api/inventory/armor-plates` requires
      a city; installing/changing costs `upgradeCost(item, slot)` plus
      `upgradeResources`, clearing is free. `Participant.radiationResistByZone`
      carries zone protection into typed radiation damage; `getRadiationProtection`
      and `effectiveItemForDisplay` include the plates.

## Journal and memory

- `docs/journal/YYYY-MM-DD.md` is the project memory: what changed, why, which
  checks ran and what stayed open. Append to the current day instead of
  rewriting old entries.
- `docs/STATE.md` is the short current state: branch/commit, closed work, next
  queue, known issues.
- The `привет` ritual updates both before reporting when there is work to
  record. Commit messages stay short and English; reasoning belongs here.

## Codebase knowledge

- `docs/CODEBASE.md` is the short navigator over the project files: stack,
  entry points, server/client/data layout, test commands and where to edit for
  typical tasks. Keep it in sync with the tree when structure changes; detailed
  historical contracts stay in this file, not in the map.
- Ritual **"карта кода"** — refresh and report the codebase map:
  1. Read `docs/CODEBASE.md` and compare it with the actual tree
     (`git ls-files`, top-level `server/`, `client/`, `data/`, `tests/`).
  2. Update stale paths, new key modules/screens/entry points or commands in
     `docs/CODEBASE.md`; refresh its "Последняя сверка" date and version line.
  3. Report in Russian, briefly: stack, entry points, server/client/data layout,
     where to look for typical tasks, and what changed in the map. Do not paste
     the whole document; link specific files instead.
  4. If the update was only a date bump, say that in one line and do not
     fabricate changes.

- Ritual **"запушь"** — commit and push the current work:
  1. Update `docs/STATE.md` and `docs/journal/YYYY-MM-DD.md` so the work,
     decisions and checks are recorded before committing.
  2. Run the verification gate if code/data/tests changed since the last green
     run: `npm run build`, `npm run validate-data`, `npm run validate-i18n`,
     `npm run lint` and the full `npx vitest run`.
  3. Review `git status` and `git diff --stat`; stage the intended changes only.
     Never stage `import/`, `game.db*`, `.tools/`, `node_modules/` or
     `.playwright-mcp/` (they are gitignored; keep it that way).
  4. Commit with an English conventional message
     (`<type>(<scope>): <description>`); body, if any, stays English. Do not
     rewrite or force-push history.
  5. Push the current branch to `origin` and report in Russian: branch, commit
     hash, one-line summary and the checks that passed.

## Source of truth
- `README.md` is a high-level player/launcher overview and can lag behind later systems; `specs/spec-10b.txt` is the last spec file in the repo, and the v0.2 perk work (B1a/B1b) has no spec file, so executable code and tests are the contract. Executable code wins over prose.
- No bundler: `client/` is served as static ES modules by `server/index.ts`. `npm run build` runs `tsc` (server/tests) and `tsc -p client/tsconfig.json` (JSDoc + `checkJs`); no JS is emitted.
- Lint is Biome 2.6 (`npm run lint`, `biome.json`; the formatter is intentionally off). CI is `.github/workflows/ci.yml` on Node 22 and runs lint, tests, both typechecks, the strict client subset and the data/i18n validators. There is no pre-commit hook. `opencode.json` holds the project-local Playwright MCP server.

## Commands
```bash
npm i
npm run validate-data
npm run validate-i18n
npx tsc --noEmit          # server + tests only
npm run typecheck:client  # client JS via JSDoc + checkJs
npm run build             # both typechecks
npm test                  # vitest run, all suites
./scripts/start-mcp-test.sh           # isolated AI/browser test server, needs MCP
./scripts/start-mcp-test.sh --reset   # same, but recreate .tools/mcp-test.db
npx vitest run tests/stage6a.test.ts
npx vitest run server/game/battle/__tests__/engine.test.ts
npx vitest run tests/client-screens.test.js tests/client-hex-parity.test.js
find client/js -name '*.js' -exec node --check {} \;
```
- Tests are self-contained: Fastify listens on port 0 and DBs are in-memory; no running server or seeded DB needed.
- Browser testing uses the project-local `opencode.json` Playwright MCP (pinned `0.0.86`, headless, port 3100 allowed). `scripts/start-mcp-test.sh` keeps runs off the main `game.db`; the test save is `.tools/mcp-test.db`, login `tester` / `tester123`. Generated snapshots/screenshots land in `.playwright-mcp/` and are gitignored. Full procedure: `docs/testing-mcp.md`.
- Test-only routes live in `server/api/testing.ts` and are registered only when `MCP_TEST_API=1`: `GET /api/testing/status`, `POST /api/testing/teleport`, `POST /api/testing/cooldowns/clear`, `POST /api/testing/battle`. They bypass Arena/travel restrictions, so never enable the flag on a public server. `tests/mcp-test-api.test.ts` pins them.
- Node version matters: `better-sqlite3` in `node_modules` is built for Node 22 (`NODE_MODULE_VERSION` 127). Running tests/dev under the system Node 26 (147) fails with a module ABI error, not a code error. Verified working invocation: `npm exec --yes --package=node@22 -- node node_modules/vitest/vitest.mjs run` (same `--package=node@22 -- node ...` trick works for `typescript/bin/tsc` and `tsx`).
- `npm run sim` runs 10k battle simulations; its balance warnings are informational, not test failures.
- Human launchers: `start-game.cmd` (Windows, wrapper for `scripts/start-game.ps1`) and `start-game.sh` / `start-game.desktop` (Linux). They find or download Node 22 into `.tools/node` (gitignored), install deps / rebuild `better-sqlite3` when the ABI does not match, start `tsx watch server/index.ts`, open the configured port (`PORT`, default 3000), and print Russian messages. Windows switches: `-NoBrowser` / `-NoWatch`; Linux switches: `--no-browser` / `--no-watch`. Do not replace them with `npm run dev` in docs — `npm run dev` still requires Node 22 in `PATH`.
- Test characters: `start-test.sh` sets `SEED_TEST_CHARACTERS=1` and delegates to the normal `start-game.sh` (main `game.db`, default port). `server/index.ts` calls `seedTestCharacters()` (`server/scripts/seed-test-character.ts`) only when that env is set; the seed creates login `tester` / `tester123` and six feature-named level-10 characters: `Тест-Арсенал`, `Тест-Спецоружие`, `Тест-Крафт`, `Тест-Торговля`, `Тест-Броня`, `Тест-Фракции`. Each has every item, recipe, perk, skill 100, 100 rep in all factions; membership/location/profession differ by test focus. Seeding is idempotent: existing characters are refreshed (missing items/recipes are added), never deleted. `start-test.sh` also runs `server/scripts/seed-test-character.ts` as a CLI before the launcher when `.tools/node` exists; the CLI writes the same DB and works while the server is running, so a port-busy launcher still leaves the test characters available. Normal `start-game.sh` without the env does not seed.
- Root `tsconfig.json` includes only `server` and `tests`; `client/tsconfig.json` typechecks `client/js/**/*.js` with `allowJs` + `checkJs` (no emit). Client `strict` is intentionally off until the JSDoc backlog is annotated; DOM-property and signature errors are still caught. `tests/client-*.test.js` are JS and outside tsc, but Vitest runs them.
- `jsdom` is a devDependency for DOM tests. `tests/client-screens.test.js` opts in with `// @vitest-environment jsdom`; plain node tests stay in the default environment. `tests/client-hex-parity.test.js` compares `client/js/battle/hex.js` with server `hex.ts` / `los.ts` / `formulas.ts` — keep it green when touching either side.

## Data and i18n
- `data/*.json` and `data/config/battle.json` are Zod-validated at server startup; invalid data exits the process.
- `data/config/server.conf` is the server tuning layer (INI-style: `[section.sub]`, `key = value`, `#` comments): `server` (port/host/logLevel), `load` (maxMobs, arena/disconnect cooldowns) and deep partial `balance`/`spawn` overrides over `battle.json`. `PORT`/`HOST` env vars win over the file. A legacy `server.json` (JSONC) is still read only when `server.conf` is absent. Details and load-test examples: `docs/server-config.md`.
- `data/i18n/ru.json` and `en.json` must have identical key sets. Add every new user-facing string to both.
- Server calls `setI18n()` at boot; the client caches its dictionary and refreshes it only on `setLang()` (startup or language switch). After editing i18n/data, restart `npm run dev` and hard-reload the browser.
- `npm run validate-data` currently prints 16 expected non-fatal `levelRange` warnings as of v1.01 (old institute_9/ash_fields/bone_yard/dead_forest/rusty_factory/old_hospital/coal_pit plus entries near the re-tiered 1-3/3-6/12-22 ranges); do not “fix” them unless asked.

## Art generation (user rule)
- **Never delete, move or clean files in `import/`.** That directory is human-owned: only the person who supplied the art may remove or rename anything there. Agents read it and write extracted runtime files to `client/assets/` only.
- **Every image-model request must be 1:1.** Ask for a square sheet (2048×2048) explicitly; never request 16:9, 4:3, banners or posters. If a sprite sheet needs one row, it still lives on a square canvas.
- Everything supplied by the human for the game (original assets, generated atlases, reference images) lives **only** in `import/`. Do not copy it into the repo root, `client/assets/`, or docs. `client/assets/` holds only extracted runtime sprites produced from `import/`; keep that boundary clean so the repo does not become a junk drawer.
- When asking an image model for art here, always request a game sprite sheet / atlas, never an illustration or poster. Explicitly forbid small and narrow elements (chains, wires, thin barrels, thin branches, micro bolts); require chunky silhouettes that survive 32×32 / 48×48 / 128×128.
- Kimi atlases: 2048×2048 PNG, flat magenta `#FF00FF` chroma key, fixed grid, no text/labels/shadows/grid lines.
- **Chroma-key trap:** `--despill` deletes every pixel where red and blue sit above green, which includes violet and purple item interiors. Jars, vials, psi kits and plasma/energy weapon cores must not go through a full `--despill`; use `--despill-fringe` (clears only `alpha < 0.5`) or no despill at all. The chroma flood fill also treats blue-dominant purple as background, so `dark_magenta` now requires `R` not to sit far below `B`. Test the result: liquid and glowing cores must stay visible, not become holes. Transparent PNG is produced by cutting the keyed background with `art_extraction/tools/sprite_tools.py`, not by trusting model alpha.
- Prompt set and data-to-panel mapping: `art_extraction/05-kimi-atlas-prompts.md`. Battle art v0.4 (player animation, wide location/dungeon backgrounds, clickable hotspot notes) is `art_extraction/06-battle-art-prompts.md`. City interactive scenes/hotspots are `art_extraction/14-city-interactive-hotspots.md`. Player armor-tier animation atlases (male/female × light/medium/heavy) are `art_extraction/15-player-armor-atlases.md`. Ammo class art (light/medium/heavy, real calibers and optional faction variants) is `art_extraction/16-ammo-atlas.md`. Faction quartermaster portraits and four reserve NPC faces are `art_extraction/17-quartermaster-portraits.md`; the four live PNGs are in `client/assets/npcs/`, the reserves stay in `import/portraits_reserve/`. The generated 4×2 sheet is head + long chest, so it was not cut with plain `cut-grid`: `art_extraction/tools/cut_busts.py` (doc 17) trims each panel to ~square before `fit_frame`, otherwise the faces come out half the size of Koval/Vera. The `atlas_ammo_classes.png` sheet replaced `ammo_light/medium/heavy` in `client/assets/icons/loot/`. All six sheets are cut into `client/assets/player_{male,female}_{light,medium,heavy}/` (36 frames each) and wired through `playerSpriteDir(gender, armorClass)`; `client/assets/player/` and `client/assets/player_female/` remain the unarmored fallback. Use `sprite_tools.py cut-rows` for these sheets, not `cut-grid`: their figures are not aligned to the nominal 341 px cells, so a fixed cell catches a neighbour's arm and squeezes the sprite. Animated boss atlases (5 bosses × 6 clips) are `art_extraction/19-boss-animation-atlas.md`; integration contract is `specs/spec-14-boss-animation.txt`. Repair targets and caravan vehicles (robots, turrets, cars, loaded trucks) are `art_extraction/20-repair-targets-caravans.md`; generated repair contracts expose `repairTargetId`. The 4×2 repair atlas has misaligned rows, so it is cut with `sprite_tools.py cut-rows`, not `cut-grid`; runtime files live in `client/assets/repair/`. Guild leader portraits are `art_extraction/21-guild-leaders.md`; the craft-robot race is `art_extraction/22-robot-race.md` (runtime placeholders are generated by `scripts/gen_robot_assets.py`). All six robot atlases are animated now: 4×4 atlases isolated in `import/atlas_robot_<id>.png`, runtime clips in `client/assets/mobs/<id>/`, manifest `client/js/battle/robot-sprites.js`, controller branch in `hex-render.js`. UI icons for attack/professions/factions are `art_extraction/23-ui-icon-atlas.md`; the panel/navigation/service/battle/stat icon atlas is `art_extraction/25-panel-icon-atlas.md` (2048×2048, 6×6, 32×32 runtime, 36 panels); `import/23-ui-icon-atlas.png` is that 6×6 sheet (the filename is historical) and is cut into `import/panel_icons/` + `client/assets/icons/ui/`. `import/atlas_ui_icons.png` is cut into `client/assets/icons/{ui,professions,roles,factions}/`, and the compact attack button uses `client/assets/icons/ui/attack.png`. Qwen3.7-Plus rejects the full file/prompt as too long: send only the compact prompt block at the end of that document, never the whole file. Mob animation atlases for levels 9–25 (18 mobs: 11 ordinary 4×4 at 48×48, 7 boss-tier 6×6 at 192×192, plus five unwired reserve species) are `art_extraction/24-mob-animation-atlases.md`; last panel of every sheet stays empty for the Qwen watermark (15/16 and 35/36 frames). Pipeline and failure cases: `art_extraction/01-pipeline.md` — `04-toolbox.md`. No art-generation skill is installed in this repo.
- Battle HUD icons and aim cursors are `art_extraction/43-battle-hud-and-aim-cursors.md`: `import/battle_icon.png` (4×4, 12 icons) cuts to `client/assets/icons/ui/{damage,range,penetration,ap,magazine,reserve_ammo,caliber,leave_battle,sound_on,sound_off,skip_turn,stance}.png`, and `import/HUD_icon.png` (3×3, 6 crosshairs) cuts to `client/assets/cursors/aim_{neutral,head,torso,arms,legs,blocked}.png` (32×32, hotspot 16 16). The second sheet arrives on a dark magenta ~#AF2B61 background; the `dark_magenta` branch of `sheet_alpha()` keys it and `--despill-fringe` keeps the red markers. Wire point: `.battle-weapon-hud` stat cells and `.battle-map-shell[data-aim]` cursors.
- Section 10 of `05-kimi-atlas-prompts.md` is the 8-character portrait atlas (4 female + 4 male, 4×2 grid, 128×128 cut). Runtime sprites live in `client/assets/portraits/`; IDs are mirrored in `client/js/portraits.js` and `server/game/entities/character.ts` (`tests/client-portraits.test.js` keeps them in sync). `characters.portrait` is chosen on the creation screen, filtered by gender, and shown on the selection/character screens; old rows migrate to a gender-appropriate default.

## Runtime and DB
- `server/index.ts` is the real entry: load data/i18n → open DB → register REST + WS routes → serve `client/` statically on fixed port 3000.
- `game.db` is WAL mode and holds real accounts with up to 6 characters each; a save with zero accounts still runs in legacy mode. Tests use `:memory:`.
- `openDb()` applies explicit migrations for `battle_sessions.synced_at` and `rewards_json`; `CREATE TABLE IF NOT EXISTS` alone will not add columns to old DBs.

## Battle wiring
- REST: `/api/battle/start`, `/api/battle/:id/action`, `/api/battle/:id/abandon`, `/api/battle/:id/highlight`. WS: `/ws/battle/:id?lang=ru|en` emits `state`, `update`, `end`.
- Post-battle HP/XP/loot/ammo sync is server-side in `server/game/battle/sync.ts`; do not duplicate it in the client.
- New game (v0.5): production characters start naked with 0 money. `createCharacter(..., { newGame: true })` skips the legacy starter kit; the `/api/characters` route always uses it, while the legacy `/api/character` route keeps the old starter kit unless `newGame: true` is sent. Initial chain (v0.26): `wake_up` (Koval, talk) gives leather_jacket + rusty_pipe + duffel_bag, `arena_trial` (kill pipe_rat) gives no money; then `workshop_basics` (craft rope) teaches the whole tutorial recipe set, and three parallel branching quests follow — `workshop_weapon` (pick one of `bone_pistol`/`pipe_carbine`/`scrap_hand_cannon`/`bone_sniper`), `workshop_backpack` (canvas pack + duffel) and `workshop_armor` (pick light/medium/heavy, receives the five-piece level-1 set). Nothing is `starter` any more; recipes come from quests or the workshop training tab. The four faction starter pistols cost 50 tags and have `factionRep: 0`. Do not re-add pipe/jacket to shop stock.
- Arena (v0.5, widened v0.26): with at least one account, `POST /api/battle/start` only accepts one `pipe_rat` and the character must stand in **any city** (`not_in_arena` otherwise); it requires an equipped weapon (`no_weapon`) and has a 30 s per-character cooldown. It is a repeatable training fight; the `arena_trial` quest is the one-time reward, not a gate. Golden/elite flags are rejected. Zero-account legacy mode is intentionally permissive for old tests; do not document it as the production path.
- Quest rules (v0.5): `startQuest` and `claimQuest` enforce `quest.factionId` against `characters.faction_id`; fetch objectives seed from the current inventory on start; reward weapons/armor are granted as unique inventory rows (`claimQuest` receives `items` from the API).
- Client router is `client/js/main.js` (create / character / map / location / inventory / battle-map) and keeps the `?battle=<id>` deep link. It also remembers the last stable screen in `sessionStorage` (`tw_resume_screen`) so reloading during a timed craft/job returns to that screen instead of the character sheet.
- Item categories/filters and armor formatting are shared by `client/js/screens/item-filters.js` and `client/js/item-stats.js`. Armor has four hit zones (head/torso/arms/legs) and five clothing slots; the character paper doll shows each slot plus the best equipped value per zone. The shop API includes `type`, weapon `damage`/`burst`/`range`/`apCost` and armor `armor`/`armorLevel` so rows can show this without extra requests.
- v0.3 single-tab lock: `client/js/tab-lock.js` is awaited in `init()` before any game API call. Web Locks is primary; a localStorage heartbeat (2s beat, 8s stale) is the fallback. `renderCurrent()` is gated by `tabLocked`, so a blocked tab never renders screens. The overlay uses `ui.tab_lock.*` keys. Do not move `loadCharacter()` / `getHealth()` before `acquireTabLock()`.
- `client/index.html` loads `style.css` then `battle.css`, then `main.js` as a module.
- Music: WAV masters stay in `import/music/` (gitignored); `scripts/gen_music_ogg.py` converts them to OGG Vorbis q4 in `client/assets/audio/music/` (15 tracks, ~29.9 MB total). `client/js/music.js` is a two-deck playlist with a 6 s crossfade, starts on the first user gesture and lives outside the screen router, so navigation never restarts it. The current nine tracks weigh 20, the original six weigh 10; `buildWeightedBag()` makes a weighted shuffle bag with copies proportional to the minimum weight (20→2, 10→1), so every legacy track still appears once per bag. Track file, index and `currentTime` are persisted in `localStorage` (`music_state_v1`, at most once per second and on page hide); the first gesture after F5 resumes the saved album position instead of restarting at track 0. Do not expect audible continuity before that gesture: browser autoplay policy still blocks it. It shares `audio.volume` / `audio_muted` through `audio.onChange`; do not recreate the player per screen. The topbar `#music-toggle` (next to RU/EN) controls music only via `music.setEnabled()` and persists `music_enabled`; it must not call `audio.toggleMuted()` because that would silence SFX too.
- Battle animations/sounds are derived from WS state diffs in `detectEffects()` (`client/js/screens/battle-map.js`). No HP/log delta means no effect by design. The result overlay is deliberately delayed ~900 ms so the hit/death animation and HP-bar transition remain visible.
- Battle layout: `battle-map.js` moves the map and `.battle-actions` into `.battle-main`; `.battle-side` keeps participants and the log. Do not move the action panel back outside `.battle-main` — a growing log then pushes it below the fold. Participant rows show `level` (player) / `mobLevel` (mobs).
- Battle attack UX: clicking a live mob while idle enters shoot mode and opens the zone picker; after a successful strike the picker stays attached to the same living target while AP >= the category shoot cost, so another zone click repeats the attack. The toolbar button is labelled «Атака»/`ui.battle.button.shoot` (the internal action is still `shoot`). The engine's melee AP cost comes from `battle.json` `apCosts.shootMelee`, not `items.json` `apCost`. `buildBattleState` copies the resolved `apCosts` into `BattleState.apCosts`; `battle-map.js` reads it through `apCostOf`/`shootApOf` for shoot/flare/aim/item/switch costs (fallbacks keep old saved states working). Do not reintroduce a local AP table.
- Battle movement UX: clicking an empty hex while idle is a move order; `moveToHex` fetches `GET /api/battle/:id/highlight?action=move` when no reachable set is loaded, rejects unreachable hexes, then walks the BFS path one server `move` action per adjacent hex. Each step waits `PLAYER_MOVE_MS` (300 ms) and `hex-render` tweens the player token from the previous hex, playing the walk clip; `resetPlayerClip()` returns to idle after the path. Do not redraw the map again after the WS state for a move (that snaps the tween back to the destination).
- Enemy-turn movement (v0.5): `runEnemyTurn` records every mob route in `Participant.movePath` (start hex first) and increments `moveSeq` once per moving turn. `hex-render` consumes the route once via `moveSeq`, draws a fading `npc-path` trail for every NPC, and walks humanoid (`isHuman`) NPCs along it with the player walk clip. Monsters are placed at their destination immediately — no token tween — because the trail already shows the route. Keep the `moveSeq` consume-once guard or a redraw will replay old paths; keep `runEnemyTurn`'s path reset or a stale route will reappear.
- Weapon switching (v0.5-fix): `switchWeapon { itemId, inventoryId }` costs `apCosts.switchWeapon` (4 AP by default), validates the inventory row, rejects a two-handed weapon with a broken arm and loads the new magazine from loose ammo of its own `ammoType`. The toolbar button opens a backpack weapon list; the current weapon row is excluded. Old magazine rounds are not duplicated into the pool.
- v0.4 battlefield size: `start.ts` uses `16×8` (`MAP_WIDTH` / `MAP_HEIGHT`), not the old 10×10. It gives the SVG a ~2.5:1 viewBox close to the TimeZero 1004×400 battle window. The battle screen widens the page shell via `body:has(.battle-screen)` in `battle.css`; `hexSize` alone does not change rendered size because the SVG scales to its container.
- `client/js/battle/hex.js` is a manual port of server `hex.ts` / `los.ts`; keep both in sync when touching movement or LOS.
- v0.3 AI: `decideMobAction` moves a ranged mob one hex away (`findRetreatStep`) when `distance < weaponRange` and `ap >= move + attack`. The step must keep LOS and stay inside weapon range; otherwise the mob shoots. Do not remove the AP gate — without it mobs kite forever and melee players never get a turn.
- v0.3 consumables: `effect.buff = { apBonus }` + `durationRounds`. `useItem` immediately adds AP and pushes an effect with id = item id (re-use refreshes). `runEnemyTurn` starts each round with `apMax + effectNumber(effects, 'apBonus')`; the effect ticks down at round end. The client item filter must include `effect.buff` (and use `cure.length`, because `[]` is truthy).
- The Arena button lives on the location screen of every city (v0.26), not the character screen. It is always shown (when `onArena` is wired) because the fight is repeatable; `startArenaBattle()` is passed as `onArena` from `main.js`. The old test battle is now the in-world training fight; `arena_trial` is only the one-time first-fight reward, and the first 50 tags are no longer a quest reward.
- Human NPC tokens (v0.5): `buildBattleState` marks any mob whose tags include `human` with `Participant.isHuman` (bandits, faction patrols, location actors). `client/js/battle/hex-render.js` draws the player idle frame for them (male/female by optional `gender`) and skips both the letter label and the `mob-icon` lookup. Animals and spore mutants keep the old letter/mob sprite. Do not derive humanity from `refId` or `gender`; the tag plumbed through `start.ts` is the contract.
- v0.5 resources and prehistoric weapons: `scrap_metal`, `polymer`, `wood`, `sulfur` are misc items with the `resource` tag. Their 32×32 icons were cut from `import/resource_icons_v0.3.0.png` (2×2, `--align center`) and all four carry `iconImage`; the four prehistoric weapons were cut from `import/prehistoric_weapons_icons_v0.3.0.png` the same way. Every defeated mob rolls each resource independently in `server/game/battle/resources.ts`; chance and quantity scale with mob level and computed danger (boss/elite/human/ranged/spore tags). When all four rolls fail, a pity roll grants one random resource (qty 1) to any defeated NPC, Arena rat included — do not remove it or pelt-only fights return. On top of that, `sync.ts` persists a per-resource dry streak in `meta` (`resource_dry:<id>:<resource>`) and `applyResourcePity` forces one unit of a resource absent from three consecutive victories (then resets it); this prevents four Arena fights with zero wood without making every fight deterministic. The four `craft_*` prehistoric recipes are not starter; the workshop training catalog offers them for free. `ensureStarterRecipes` still marks seeding per character, not globally.
- Out-of-battle healing is outside the battle stack: `POST /api/character/rest`, `/api/character/heal`, `POST /api/inventory/use` (`specs/spec-06b-fix.txt`). `characters.last_rest_at` also needs the explicit migration in `openDb()` for old DBs.

## v0.6 LAN shared battles (first slice)
- A battle is visible in its location: `GET /api/location/:id` returns `activeBattle` (`id`, host name, participant sides) when `getActiveBattleInLocation()` finds one. A character in that location can `POST /api/battle/:id/join { side: 'ally' | 'enemy' }`; the route rejects a character already in any active fight (`getActiveBattleForParticipant`), a different location or a full map.
- Joined players are real `Participant`s with `kind: 'player'`, `side: 'player' | 'enemy'`, id `player_<characterId>` and `refId = String(characterId)`. The host keeps the legacy id `player`. `buildPlayerParticipant()` in `start.ts` is the shared conversion and must run inside the target character's request context (equipment/inventory repos are context-scoped).
- Turns are sequential across all player-controlled participants (allies and enemies), then `runEnemyTurn` handles mobs. `Participant.turnDone` and `currentActorId` drive the order; `applyAction` takes `actorId`, and `battleHighlight` takes the same id. `checkBattleEnd` is team-based: defeat only when no `side: 'player'` participant lives, victory when no enemy lives.
- Mob AI targets only `side: 'player'` participants. `shoot` accepts any participant on the opposing side, so PvP uses the normal weapon path; friendly fire from explosions still applies.
- The client identifies its own participant by `refId === character.id` (`battle-map.js` receives `characterId`). The location screen shows the active battle and join-as-ally/enemy buttons.
- **Per-character rewards (v0.6-LAN2):** `syncAfterBattle` now runs the outcome pipeline for every player participant. Joined allies get their own XP roll, level-up, loot roll, resource pity, quest kill credit and faction rep; the host result stays byte-for-byte compatible with the single-player tests. `battle_sessions.rewards_json` stores `{ hostCharacterId, byCharacterId }`, and `GET /api/battle/:id` / WS `end` return the viewer's own `rewards`. Joined enemies get HP/ammo settlement but no PvE rewards.
- **Host context (v0.6-LAN-fix):** the whole host outcome pipeline runs inside `runWithCharacter(hostCharacterId)`, both from `service.ts` and inside `syncAfterBattle`; otherwise an ally's last hit writes the host's loot/XP/quest credit into the ally's inventory. The caller id is captured before the host context so the response still carries the caller's own reward block. `tests/v06-shared-battle-rewards.test.ts` covers a guest-initiated sync.
- **Reconnect/timeout (v0.6-LAN2):** `Participant.disconnectedAt` is set when the last battle socket for a character closes and cleared on reconnect. The host may call `POST /api/battle/:id/skip { participantId }` only when it is that participant's turn and they have been offline for `DISCONNECTED_SKIP_MS` (30 s). The server executes the skipped `endTurn` in the target character's context, so enemy turns and sync still run normally. The battle screen shows an offline badge and a host-only skip button.
- **Multiple battles (v0.6-LAN2):** `GET /api/location/:id` returns `activeBattles[]` (each with host, roster, `joined`, `canJoin`) while keeping `activeBattle` as the first entry for older clients. The location screen renders every fight; a character already in one fight cannot join another.
- **GM battle context (v0.6-LAN2):** `data/gm-events.json` events may declare `battleContext` (`any|in_battle|out_of_battle`), `battleMode` (`any|solo|coop|pvp`) and `minBattleRound`. The lobby director finds an active battle for any session character, passes the battle context to `pickGmEvent`, and writes the picked event into `BattleState.context.gmEvent`; the battle WS update shows it in the battle banner. The fallback selector never violates battle filters.

## v0.6 LAN co-op foundation
- `server/ws/lobby.ts` is an in-memory LAN lobby: 1–5 players, host/ready/leave and now a real `lobby:start`. A started session has `LobbySession` (id, party snapshot, `in_game`), is returned inside `LobbyView.session`, and is broadcast as `lobby:started`. Shared battles are now implemented to the first slice below; `docs/coop-lan-plan.md` tracks the remaining sync/reconnect work.
- The AI game master is `server/game/gm/director.ts` + `data/gm-events.json` (Zod schema `server/schemas/gm-events.ts`). It filters events by party size, location type, danger and `cooldown` (recent-pick window), then weighted-picks one. The lobby pushes `lobby:event` every `GM_EVENT_INTERVAL_MS` (2 min); tests pass `gmEventIntervalMs: 0`. Event names/descriptions are i18n keys; add both RU and EN.
- `data/gm-events.json` is optional in the `GameData` type so old partial test fixtures still cast, but `loadGameData()` loads and cross-validates it. Do not add event prose directly to the server; keep it in i18n and the list in JSON.
- Lobby clients still use `/ws/lobby`; the session protocol carries only display data (no IPs). Character ids come from the websocket upgrade identity, so a player must have a selected character to appear in the session roster.

## v0.6 mines (graph, depth, crates)

- `data/dungeons.json` supports `kind: "dungeon" | "mine"`. A mine has a `mine` block (`levelPerDepth`, `hpPerLevel`, `damagePerLevel`, `statPerLevel`, `maxMobs`, `crateChance`, `crateLoot`, optional `boss`) and a cell graph in `rooms`: `depth`, symmetric `neighbors`, optional `packSize` (up to 8). The entrance (index 0) is `type: "safe"` with no `mobIds`; every other cell needs a mob pool. Classic dungeons still end in a fixed boss room; mines do not.
- Mine cells are walked through `POST /api/dungeon/move { room }`; moving into an uncleared combat cell starts its battle, while safe/cleared cells are free. `POST /api/dungeon/next` is rejected for mines (`use_move`). `POST /api/dungeon/retreat` moves back to cell 0 without clearing progress; `POST /api/dungeon/exit` is only allowed from cell 0 and is blocked during an active battle.
- `dungeon_runs.cleared_json` stores cleared cell indexes. Victory in a mine cell marks it cleared but does not advance the run; a dynamic boss pays its configured loot once, then the run remains active until the player retreats and exits. `openDb()` migrates old DBs with explicit `cleared_json`, `boss_killed` and `boss_loot_json` ALTERs.
- Depth scaling lives in `server/game/battle/mine.ts`: `scaleMobForMine()` raises level/HP/damage/stats, and `minePack()` cycles the cell pool up to `packSize` (deep cells = 8). `mineBossPack()` expands the dynamic boss roster. `startBattle({ mine, skipLevelCheck: true })` passes the depth to `buildBattleState`, stores it in `context.mine`, and `mobsForEngine` applies the same scaling on every later action.
- Mine battles may spawn one battlefield crate (`BattleState.crates`). It is drawn by `hex-render.js`; clicking an adjacent crate sends `openCrate`. The engine only marks it opened and returns `crateLoot`; `processBattleAction` grants the item to the opener. An unopened crate is lost with the battle and pays nothing. AP cost is `apCosts.openCrate` (default 2).
- Both mines are 100-cell 10×10 grids: `coal_pit_mine` is numbered 900–999 (entrance 900) and `deep_mine_dungeon` is numbered 800–899 (entrance 800). Packs grow from 2 to 8 and depth scales mob level/HP/damage; a deep cell may outlevel the player.
- Mines no longer have a fixed boss room. `mine.boss` defines the roster, `minDepth`, `nameKey` and guaranteed loot; the GM event `mine_boss_awakening` (`effect: spawn_mine_boss`) spawns one into a random eligible cell when the party is in a mine location. The active boss lives in `mine_bosses` (one row per mine), survives runs/restarts, forces a fight even in a cell already cleared by the current run, and is deleted only on a real victory. `dungeon_runs.boss_killed` / `boss_loot_json` drive the completed result; exit is still only allowed from the entrance.
- Tests: `tests/v06-mines.test.ts`, `tests/v06-mine-boss.test.ts`; client map/cells are covered in `tests/client-screens.test.js`.

## v0.6 world chronicle (read-only)
- `world_feed` is an append-only log for server-authored events. GM directives and mine-boss spawn/kill milestones are written by `server/db/feed-repo.ts`; the table is pruned to the newest 500 rows.
- `GET /api/feed` (`server/api/feed.ts`) combines the feed with live state for visible locations: current `world-events` (grouped by event/window), active mine bosses (no room number exposed) and active battles. It returns `world`, `bosses`, `battles`, `events`, `now`.
- Client screen is `client/js/screens/feed.js`, route `feed`, topbar button `#feed-toggle` (“Хроника”). It refreshes every 15 s and disposes its timer through `disposeFeedScreen()` in `main.js`.
- This is deliberately read-only. Player chat needs a separate write channel, moderation/rate limits and a persistence contract; do not turn `world_feed` into a public message table.

## v0.6 scenario-master activities
- `data/activities.json` + `server/schemas/activities.ts` define declarative templates: `solo_battle` (joinable mob pack) and `server_event` (informational). Loader cross-validates mob ids and i18n keys. v0.8: `solo_faction_call` and `solo_hard_task` are real solo battles; `server_caravan` was removed until a real caravan can be spawned, and only `server_import` has a mechanical shop effect. Do not add prose that promises a battle/task without a joinable mechanic.
- `server/game/world/activities.ts` is the lazy scenario master: on `GET /api/activities` it expires old rows and materializes at most one solo activity at the character's location (60 s per-character cooldown) plus at most one server-wide event. Weighted picks use `rng` for tests.
- External scenario master: `POST /api/gm/activities { templateId, locationId }` is hidden unless `GM_API_TOKEN` is set, then requires `x-gm-token`. The MCP-only `POST /api/testing/activity` adds the same materialization for browser tests.
- `world_activities` stores the materialized activity (template, scope, location, title/desc keys, mob pack, status, expiry). `POST /api/activities/:id/join` atomically claims a solo battle and starts it through `startBattle`; a failed start releases the claim. Server events are read-only until a later mechanic consumes them. Legacy `server_faction_call` / `server_hard_task` / `server_caravan` rows are expired on the next poll because they used to promise a battle or caravan they never started.
- Right-rail UI is `client/js/screens/right-rail.js` + `world-panel.js`; the world panel is above the quest tracker via separate slots. It polls every 15 s; solo rows have “Присоединиться”, server rows link to the chronicle. v0.8: the rail is a persistent pocket-computer shell — `main.js` keeps it on every in-game screen (nearby → world → quest) and removes it only on auth / character select/create and the battle board. The quest tracker renders every active/completed quest in a scrollable panel; story/profession quests are pinned first with colour classes, so do not reintroduce the old three-row cap.
- Boss spawns remain the existing GM/mine-boss path; the activity templates currently cover caravans, faction calls, city ads, hard jobs and solo ambushes. `server_import` is implemented; broader shop scarcity remains future work.
- v0.8 solo bosses: `ensureMineBossTick` (`server/game/world/mine-boss-tick.ts`) is called from `GET /api/feed` and `GET /api/dungeons`. It spawns one global mine boss when none is active, at most once per 90 minutes, so a single-player save no longer depends on the co-op lobby GM tick. It writes `mine_boss_spawned` to the chronicle.
- v0.8 caravan UI: the intercept button lives outside the city-only branch, so road caravans (e.g. Ash Road) get it too. There is still no “protect/escort” caravan action; only `POST /api/caravans/:id/attack` exists. The battle renderer draws a decorative `caravan-truck` when `context.caravanId` is set; level-7+ caravans now include a `bandit_leader` in the escort.

## Stage 7 (spawn / encounters)
- `server/game/world/spawn.ts` (`rollEncounter`) needs `mobs` passed in — the spec signature omits it, but the level/tags/elite checks are impossible without it.
- `POST /api/travel` returns `battle: BattleState | null`; on encounter the battle is created before `location_id` updates, and an active battle yields 409 `battle_already_active`.
- Elite mobs: `Participant.isElite` carries boosted HP, but the engine looks mobs up by `refId`, so `service.ts` (`mobsForEngine`) feeds elite-adjusted definitions to `applyAction`/`runEnemyTurn` — the engine itself is untouched. Rare-loot bonus in `sync.ts` is gated on `participant.isElite`.
- `markRespawn` stores ISO timestamps; older `world_state.respawn_at` rows use SQLite `datetime('now')` — parse both as UTC (see `parseDbTime` in spawn.ts / location.js).
- `MOB_SPAWNS` in `battle/start.ts` covers 5 mobs (pack encounters); `POST /api/battle/start` still caps manual starts at 3.
- Test gotcha: a constant `Math.random` mock hangs `rollObstacles` (same hex forever) — use a cycling mock; `tests/stage3.test.ts` pins `0.999` to keep travel tests encounter-free.

## Stage 8 (economy / shops / NPCs)
- `data/shops.json` + `data/npcs.json` are Zod-validated and cross-validated in `loader.ts` (shopId/npcId refs, shop location must be `city`, stock itemIds, all NPC/shop i18n keys).
- `shop_state` table: stock/inflation/trend per shop item; `restockIfNeeded` resets it every 15 real minutes (one game day) and picks one random trend item. Rows written before stage 8 use SQLite `datetime('now')` — parse as UTC.
- `getSellPrice` uses `Math.floor`, not the spec's `round` — the acceptance example sells rat_pelt (base 15) for 7.
- Shop/NPC logic lives in `server/game/economy/{shop,npc}.ts`; REST in `server/api/{shop,npc}.ts`. Buying requires the character to stand in the shop's city; begging requires money < 20 AND hp < 30% (checked before the 24h `meta.last_beggar_at` cooldown).
- Buy pricing is one shared path: `getShopBuyContext()` resolves perks, profession, world event and faction control, and `getShopBuyPrice()` is used by both `serializeShop` (catalog) and `buyItem` (charge). Do not re-add a local `buyMult` in the API. `sellItem` caps the sale at the current buy price (`getShopBuyPrice`) so stacked discounts can never create a buy-low/sell-high loop. `tests/stage8.test.ts` pins display-vs-charge equality under a deterministic event and the no-arbitrage cap.
- `GET /api/location/:id` now returns `shopId`/`npcIds`; the shop screen is `client/js/screens/shop.js` (route `'shop'` in main.js), NPC dialog is a modal in `location.js`.
- Shop trade feedback (v0.5-fix): `.shop-row` reserves a 128 px action column and `.shop-row-sell` drops the stock/requirement columns, because the global `.btn` texture adds a 10 px border per side and the old 100 px column squeezed the label. Selling calls `audio.playSale()` (cash-register clink+bell), buying calls `audio.playBuy()`; both append a floating `+price`/`-price` chip to the balance (`updateMoney(value, delta)`) and buying prints `ui.shop.bought`. Keep `updateMoney` as the only writer of the balance text or the delta chip stops appearing. After a trade the screen re-reads `GET /api/inventory`: the shop reply carries raw rows without `item` definitions, which used to blank the sell tab after the first purchase.
- `caravan_stop` stays a `camp` but has `"crafting": true` and `"bank": true` (v0.26); `canCraft` accepts a city or a location with the crafting flag, and the bank route plus `services.bank` accept the bank flag. Do not change its type to `city` (it keeps a dangerous spawn table).
- v0.26: recipe learning lives in `data/training.json` (`offers: [{ recipeId, price }]`, 71 entries) and is shown on the workshop «Обучение» tab in **every** workshop location (cities + `crafting` camps). `GET /api/craft` returns `training` with `known/canBuy/error` and the output item; `POST /api/craft/train { recipeId }` pays the price once and returns `{ character, recipeId, knownRecipeIds }`. NPCs no longer carry `training`: `NpcSchema` dropped the field, `POST /api/npc/:id/train` is gone, and the NPC dialog has no trainer block. Loader validates every offer's recipe id.
- v0.5 ammo coverage: every ammo type has a recipe — `craft_ammo_light`, `craft_ammo_medium`, `craft_ammo_heavy`, `craft_ammo_energy` (energy cell + electronics + scrap), `craft_ammo_flare` (chemicals + sulfur + scrap) and `craft_ammo_ap`. Faction weapons remain shop-only by design: they have no manufacturing recipes and are bought from their faction city's shop.
- v0.5-fix ammo effects and energy access: `AmmoItemSchema` carries `damageBonus` + `penBonus`; `buildBattleState`/`start.ts` and `switchWeapon`/`loadoutForWeapon` call `bestAmmoBonuses` and store `Participant.ammoBonus`/`ammoPenBonus`. `rollDamage` and `rollPenetration` use them, so `ammo_ap` (+5/+20) and `ammo_energy` (+2/+10) are no longer placebos. `rusty_key_shop` sells `ammo_energy`, `energy_cell` and `rare_crystal`, making the energy branch reachable without the dead `spore_titan` spawn; `plasma_pistol` itself is now an event offer. `craft_ammo_ap` costs 4 medium + 2 sulfur + 1 scrap, so buying medium and selling the AP pack is not profitable.
- v0.5-fix ammo accounting: `Participant.ammoPools` holds live rounds per caliber and `Participant.ammoStart` snapshots the loose rows at battle start. Shots/flares decrement the pool; `loadoutForWeapon` reads the pool on a switch, so spent rounds do not return. `settleAmmoAfterBattle` subtracts the spent amount from the **starting rows only** and runs at the top of `syncAfterBattle`, before loot is added and for every outcome including defeat; do not move it back after loot or settlement will overwrite same-caliber pickups.
- v0.5-fix novice ammo: `craft_ammo_light/medium/heavy` are level 1 and take `scrap_metal` + `sulfur` (both drop resources with pity), not `chemicals`. A level-1 character must be able to load the `bone_pistol` / `pipe_carbine` / `scrap_hand_cannon` they just crafted; chemicals are sold for 40 tags, so requiring them gated ammo behind a shop loop. Since v0.26 the three basic ammo recipes are taught by `workshop_basics` and are also sold cheaply in the workshop catalog (25/25/45 tags).
- Weapon ammo is shown in the UI: `GET /api/shop` serializes `ammoType`/`charges` for weapons, the buy row prints `ui.shop.ammo`, the inventory detail prints `ui.inventory.detail.ammo` + `ui.inventory.detail.magazine`, and the battle weapon switcher appends the ammo item name. Do not remove the shop fields or those rows will go blank.
- Partial ammo packs: a pack is `qty` units of `charges` plus `rounds` left in the opened pack. `sellItem` sells a partial last pack at `floor(packPrice × rounds / charges)` (minimum 1) and removes the row; a whole pack still sells one `qty` unit. The shop sell tab shows partial packs with `ui.shop.per_round`. Crafting output merges into an existing partial row by increasing `qty` and keeping `rounds`, so `ammoRoundCount` stays correct; do not “fix” that merge by resetting `rounds`.

## Stage 8-fix (army tags currency lore)
- UI currency is «Армейские жетоны» / «Army tags» — i18n values only; `characters.money`, shop API and prices are untouched. `item.old_coin` strings stay as they are (an item, not currency).
- `army_tag` is a misc ITEM (price 1, tag `currency`), not code-level money. Note: selling it yields `floor(1×0.5) = 0` — kept as spec'd (price 1).
- Mob loot: `loot.guaranteed` is an ARRAY of entries (v0.3), so a mob can carry several guaranteed drops. Humans (rust_digger, both bandits, bandit_shooter) still carry army_tag as a rare entry with `weight 100` (= always); animals 30–50%, spores 10–20%. `collectLoot` iterates the array, and `battle.log.loot_army_tag` is wired in `sync.ts`.

## Stage 9 (progression / weapon skills)
- `data/level_table.json` is the actual TimeZero-Rebirth table (v2.0) with cumulative `perkPoints` (0..9); `superRefine` enforces `apMax = 15+2×end`, `hpMax = 50+5×end`.
- `applyLevelUp` adds only the level-table perk increment (`row.perkPoints - previous.perkPoints`) and grants **5 free stat points** per level; the level-table stat columns are now a reference build, not automatic growth. `characters.stat_points` is spent via `POST /api/character/stats`. New characters start with `perk_points = 1` and `stat_points = 0`.
- `characters.perk_points` and `characters.stat_points` are added by explicit migrations in `openDb()`. The one-time `stat_points_v08_migrated` meta flag grants existing saves `5 × (level−1)` free points. The old `weapon_skills` table is migrated into the unified `skills (character_id, skill_type, value, uses)` table (7 rows per character) and then dropped.
- Weapon training is stored in `skills` as well (`weapon_light|medium|heavy|sniper|melee`); one successful player attack is one use, misses and capped skills give nothing. See the v0.5-fix skill model bullets below for the cap/curve.
- Engine stays pure: `applyAction` returns `weaponCategoryHit` on a player hit/crit and accepts `weaponSkillBonus` (0–10, additive in `hitChance`) plus `weaponSkillDamageMult`; `service.ts` reads the skill from DB, resolves both numbers and calls `incrementSkill` after a hit. Mob shots never touch skills.
- `GET /api/character` returns `character` with `perk_points` and `skills` (7 rows, lazy zeros for old characters). Its `armorBreakdown` now includes `perkFlat` (Steel Skin), `setFlat` and `professionFlat`; the paper doll adds all three to every hit zone and shows the perk line in the 2 s tooltip.
- v0.5-fix skill model (TZ/Reborn + WoW curve): the unified `skills` table stores absolute points, and the cap is `level × pointsPerLevel` (level 1 → 10, level 10 → 100), so levelling raises the cap and the sheet percentage drops until the skill is retrained (same as TimeZero). Weapon skills are relative to the cap (`maxBonus = 10` accuracy points and `maxDamageBonus = 0.1` damage at a full cap); armor and medicine keep the old absolute curve (`bonusPerPoint`). Growth cost is `1 + floor(value / curveDivisor)` uses (divisor 4): the first points take one hit, the last ones near the cap take 26+, so maxing a weapon at level 10 is a deliberate grind. All numbers live in `battle.json skills.*`. `incrementSkill(db, type, config)` reads the character level, stops at the cap and returns `{value, uses, need, maxed}`. `getSkillsView(db, level, config)` returns `cap/percent/need/maxed/bonus/damageBonus` for the sheet; the client renders a cap bar, "5/10 · 50%", "1/2 попаданий до +1" and the effect. Engine stays pure: `service.ts` passes `weaponSkillBonus` and `weaponSkillDamageMult` (applied before crit/armor in shoot and flare). Misses, quest-free battles and capped skills never grow.
- v0.5-fix skill display: `ui.skills.cap_hint` explains that the cap = level × 10; `ui.skill.points|uses.*|bonus.*` render the row. Do not show the raw point count as a percentage — the effect is the share of the cap.

## Stage 10a (balance)
- `battle.json`: `per.rangeBonusPerPoint = 10` (effectiveRange used by both hit curve and sniper plateau), `armor.diminishingAfter = 50` / `diminishingFactor = 0.5` (80 → 65), `healLimit.startMult = 1.2`.
- v0.4 hit chance: `zoneMods` always apply, including point blank. Point blank sets the base ratio to 1 instead of returning a hard 100, so torso is clamped to 95 and head/arms/legs are 60/90/80. `PER >= AGI` no longer bypasses the zone penalty; `zoneModsIfPerAboveAgi` was removed from `battle.json` and `HitConfigSchema`.
- v0.5-fix accuracy floor: `hitChance` clamps the PER/AGI ratio to `MIN_ACCURACY_RATIO = 0.2` (formulas.ts). A creation build with `per: 0` used to multiply the entire chance to 0 and pin it at `clampMin` (5%) at every distance; now PER 0 is ~20% at 1 hex on the torso before zone/range/cover. `tests/stage5b.test.ts` and `tests/dodge-back.test.ts` pin the floor. Do not "fix" the floor by forbidding `per: 0` at creation — old saves already carry it.
- `buildBattleState` takes an optional final `BattleConfig` arg; production routes pass `app.gameData.battleConfig`, tests without it load config from `data/`. Heal cap is `floor(hpMax × startMult)`, regen `floor(hpMax × regenPerRoundMult)`.
- `server/scripts/sim.ts` is a full engine simulation (`applyAction` + `runEnemyTurn`, move/shoot/endTurn) with 1000 fights per scenario by default; `SIM_BATTLES` and `SIM_DUNGEONS` override. v0.3 made it level-aware: `makeFighter(db, level)` takes stats/HP/AP/perk points from `level_table`, `LEGAL_PERK_BUILDS` contains only legal builds, and `simulateDungeon` runs rooms back to back without healing. The player policy uses BFS (`stepTowardRange`) because the old greedy step stalled behind walls (200-round fights). Observed (200 fights, after ranged retreat): 1v1 100%, 1v3 ~39%, marauder ~98%, rust_hulk 0%; dungeon runs at `minLevel` 100%. Perks barely move winrate in easy fights but matter at the threshold (~L2 vs 4 rats 1→54%, ~L7 vs 16 marauders 3.5→74%). `tests/v03-sim.test.ts` pins build legality and the level base.

## Stage 10b (polish)
- README.md is the final version (fan-made disclaimer, 3-command launch, stage-10 balance notes).
- `sync.ts` logs `battle.log.loot_army_tag` (with `{mob}`) when `army_tag` is actually in rewards; key exists in both RU/EN dictionaries.
- `specs/spec-10b.txt` is truncated mid-sentence after "3 команды до игры:" — implemented the remaining listed tasks from its title/README context; no literal 30-minute manual session was possible, replaced by HTTP smoke + full test suite.

## v0.25 profession gates and battle labels

- `data/professions.json` supports `minLevel` (default 1); `engineer` and
  `psionik` are level 6. `chooseProfession`/`changeProfession` return `level`
  when the character is too low, `GET /api/profession` exposes `level` and
  per-card `minLevel`, and the client locks the card with an
  `ui.profession.unlock_level` note. Existing characters keep an already chosen
  profession; the gate applies to new choices and changes.
- The character sheet shows a blue `.psi-bar` in `.char-vitals` for
  `psionik`/`psi_awakened` instead of a plain text line.
- In battle, melee weapons use `ui.battle.weapon_card.melee` /
  `ui.battle.plan.melee` / `ui.inventory.detail.ap_melee`; do not label melee AP
  as a shot.
- The battle roster is expanded by default and is never `display:none` on short
  screens; the player can collapse it with its toggle. A POI search result is
  shown as a green floating `.scene-poi-found` label anchored to the searched
  prop, not only in the action-panel footer.
- On wide (32×16) fields `hex-render` sets `max-width: none` on
  `.battle-map-view` and sizes `.battle-floating-layer` to the full field. A
  media query that caps the view at 760–840px otherwise puts damage numbers for
  the right half of the field outside the layer. Reset both inline styles on
  narrow maps.

## v0.2-B1a (perk data, DB, formulas, API)
- `data/perks.json`: 6 perks, 3 branches (`combat`/`survival`/`social`), tiers 1–2. Validated by `server/schemas/perks.ts`: `previousPerks` must exist, sit on a lower tier, and the graph must be acyclic.
- DB: `characters.perk_points` (explicit `openDb()` migration for old DBs, like the other added columns) and `character_perks (character_id, perk_id)` in `schema.sql`.
- `server/game/entities/perk.ts`: `getAvailablePerks` reports ONE reason with priority `taken` → `previous` → `level` → `stats` → `no_points`. `takePerk` validates and writes in a single transaction, then re-applies `recalcDerivedStats` so flat HP/AP perks land in `characters.hp_max/ap_max/hp_current` (battle and UI read the same row).
- `server/api/perks.ts`: `GET /api/perks` → `{ available[], takenIds, perkPoints }`; `POST /api/perks/take { perkId }` → 200 `{ character, perks, takenIds, perkPoints }` or 400 `{ error: not_found | taken | requirements | no_points }`. 404 `no_character` when the DB has no character.
- `data/level_table.json` (version `2.0`) carries cumulative `perkPoints`; `applyLevelUp` adds only the delta so creation/mission grants are not erased. The stat columns are reference values only: level-ups grant 5 free stat points instead of auto-adding those stats. New characters start with one unspent perk point.
- v0.6 Reborn perk source: `import/temp/perks.xml` is the real client table (420 rank rows, 175 unique perks). `scripts/import-reborn-perks.mjs` parses it into `import/reborn_perks.json` (gitignored): name, ranks, `min` requirements (level/stats/`pve_points`/`rank_points`/`pro!N` allow-list/`pro^N` deny-list/`morph!N`), `cost` and UI sections are readable; effects are opaque ids (`shot`, `type`, `s2`, `s3`) and descriptions live inside `tz.swf`, not in the XML. In that table Swift Learner has rank I at level 3 (cost 0.25) and rank II at level 6 (cost 0.5) — our two perks use those levels.
- v0.6 Reborn perk port (25 perks, levels 1–6): new effect types in `server/schemas/perks.ts` — `weapon_damage_bonus` (category + `valueMax`), `weapon_hit_bonus`, `weapon_range_bonus`, `golden_chance_bonus`, `monster_damage_mult`, `mine_resource_mult`, `poison_resist_flat` (value..valueMax per tick), `poison_immune`, `death_keep_ratio`, `psi_heal_mult`, `psi_damage_mult`, `melee_max_damage`. Wiring: engine shoot/flare/ability (damage, hit, range, monster mult, psi); flare damage now also passes `weapon_damage_bonus`, `damage_mult`, the profession multiplier, `firearm_damage_mult` and `monster_damage_mult`, so the psi trade-off cannot be bypassed with a flare launcher, `spawn.ts` goldenBonus (`travel` passes `goldenChanceBonus`), `resources.ts` `dropMultiplier` (mine only), `influences` poison ticks, `sync.ts` death resource loss + psi/heal. Death now costs 25% of every resource stack; `death_keep_ratio` keeps a share of that loss (0.25/0.4). Steel skin uses the midpoint of the 1–3/3–5/5–8 ranges (2/4/7); Aimed shot is +5 light accuracy per rank (+15 total) because our hit chance is already 0–95% (1:1 TZ values would cap every shot); Rifle precision is +4 and Rifleman is +2–5 medium damage.
- v0.6 rank model: Reborn ranks REPLACE the previous value, they do not stack. Percentage perks use `max` aggregation (`skill_growth_mult`, `psi_heal_mult`, `psi_damage_mult`, `death_keep_ratio`); flat weapon/armor chains store the increment so a full chain yields the listed total (Billy Kid 1–2 + 1–2 + 1–2 = 3–6; Steel skin 2 + 2 + 3 = 7). Swift Learner I/II are +10%, III (level 7) is +25% total.
- v0.6 level-7 batch: `give_me_more` (+10% resource units and pack size), `come_here` (+15% pack size), `stay_with_me` (keeps 15% of death resource loss), `aimed_shot_3` (+15 light accuracy total), `swift_learner_3` (+25%), `psi_healer_2`/`psi_attack_2` (+10%). The rank ladder is +2 hit / +3 armor / +5% dmg +2 hit / +8% dmg +2 crit / +12% dmg +4 hit; `tests/v06-perk-balance.test.ts` pins these budgets and asserts the deferred Reborn perks stay absent. Wiring: `spawn.ts` `packSizeMult` (travel passes `encounterSizeMult`), `collectLoot(..., resourceQtyMult)` multiplies resource units only.
- Deferred Reborn perks (need systems we do not have): Lifting/Truck/City wagon (no inventory capacity), Mine Scout/Scout/Delivery man/Tunnel runner (instant travel, no travel time or mine fatigue), Radiation Immunity (no radiation), Quick restoration (no out-of-combat regen), Pirate hunter/Cautious soul/Lucky hunter (Active toggles/city PvP), Bone-setter/Cure Injury (no persistent injuries), Grave digger (no mine collapses), Cure/Pyrokinesis (psi abilities, not perks).
- v0.5-fix Swift Learner: `skill_growth_mult` is a perk effect that multiplies skill training speed. `swift_learner` (social, tier 1, level 3, ×1.1), `swift_learner_2` (tier 2, level 6, ×1.1, same value — ranks take the max) and `swift_learner_3` (tier 3, level 7, ×1.25 total) live in `data/perks.json`. `PerkBonuses.skillGrowthMult` defaults to 1; `incrementSkill(db, type, config, growthMult)` divides the uses needed for the next point (never below 1), and `service.ts` / `sync.ts` (both armour paths) / `api/inventory.ts` (medicine) pass it.

## v0.2-B1b (perk UI)
- `client/js/screens/perks.js` + route `'perks'` in `main.js`; entry button on the character screen (`ui.character.button.perks`).
- Renders three columns sorted by `tier`, then `nameKey`. Branch icons are emoji (`⚔️ 🛡️ 💬`) — no PNG. Cards show name, tier, description, requirements, status and a take button; the button and card tooltip carry the server `reason`.
- Requirements are displayed from the additive `requirements` field in the `GET /api/perks` reply (added in B1b to `serializePerks`). Keep it if you touch that serializer.
- After a successful take the screen rebuilds from the POST reply and `main.js` refreshes the cached `character` via `onCharacterUpdated` (so `perk_points`/`hp_max` are not stale on the character screen).
- i18n: B1a keys stay `ui.perk.branch.*` / `ui.perk.reason.*`; B1b added only `ui.perks.*` (title, statuses, buttons, requirements, errors, `tier`) and reuses `ui.character.perk_points` for the header. Do not duplicate branch/reason strings into `ui.perks.*`.
- UI tests exist since v0.3: `tests/client-screens.test.js` (jsdom) covers character/perks/shop/craft rendering, the trainer block and the click → API → re-render loop with a mocked `api.js`. `tests/stage-b1a*.test.ts` still cover the perk server only and must stay green.

## v0.6 perk tree UI (Diablo 2 style)

- `client/js/screens/perks.js` renders one branch at a time behind five `perk-tab` buttons (combat/survival/social/military/psi), four fixed tier rows, absolute-positioned `.perk-node` buttons and SVG `.perk-link` paths. Hover/focus highlights the prerequisite path and shows a fixed `.perk-hover-tooltip`; the tree gets full width (`no-detail`) until a node is clicked, then `.perk-detail` opens with requirements and the take button. Do not restore the empty detail placeholder: it recreated a scrollbar for no information.
- Rank chains are explicit data: `data/perks.json` carries `chainId` + `rank` (`swift_learner`, `billy_kid`, `coupe_de_grace`, `steel_skin`, `aimed_shot`, `eagle_eye`, `thrifty_person`, `psi_healer`, `psi_attack`). `PerksFileSchema` validates paired fields, contiguous ranks from 1, same branch and the previous-rank prerequisite. The client collapses a chain into one node with an `I/II/III` badge; the active member is the first not-taken rank.
- `POST /api/perks/take` still spends one point per rank. The UI advances the same node after each rank and never draws hidden rank nodes as separate boxes. `GET /api/perks` includes `chainId`/`rank`.
- The layout is computed from tier counts per branch (no random placement): parent-aware ordering keeps links from crossing as much as possible, and the tree frame scrolls horizontally on narrow screens. `tests/client-screens.test.js` pins the real 70-perk data, chain grouping and the take loop.
- The fourth **military** tab is fueled by `data/military-ranks.json`: ranks are derived from total `character_missions.completions`, and each rank grants its `autoGranted: true` perk through `syncMilitaryRanks` (no point is spent). `GET /api/perks` returns `military` with the current/next rank; the tab shows the rank requirement and progress. Rank perks are inserted in `character_perks`, so they feed `getPerkBonuses` like any other passive.
- The fifth **psi** tab is locked until the `psi_awakening` quest (level 6, hermit at `old_hospital`) is turned in. `quests.unlocksPsi` writes `characters.psi_awakened`, which opens `GET /api/abilities`, battle abilities and the tab. `psi_*` perks require `psi: true` and carry deliberate trade-offs: `firearm_damage_mult` (non-melee shots) and negative `ap_flat`. `recalcDerivedStats` clamps AP at 15 because the schema has a `CHECK (ap_max >= 15)`.
- Rank/psi gate reasons are `rank`/`psi` in `PerkUnavailableReason`; `GET /api/perks` exposes `military` and `psi` metadata, and `GET /api/character` also runs the rank sync for old saves.

## v0.2-B2a profession respec

- The first profession choice is still free via `POST /api/profession/choose`. Later changes use `POST /api/profession/change` in a city; the fee is `respec.baseCost + respec.costPerLevel × level` from `data/professions.json` (currently 200 + 100/level, so 300 at level 1). `GET /api/profession` returns `changeCost` and `changeError`.
- `changeProfession` rejects `not_chosen`, `same_profession`, `not_found` and `not_enough_money`; the API additionally rejects `not_in_city`, `active_battle`, `active_dungeon_run` and `active_mission_run`. The fee and profession write are one transaction.
- Every profession write re-runs `recalcDerivedStats` with the **new** bonuses, so leaving medic removes the old +10 HP instead of stacking it; `psi_current` is reset to the new path's cap. Do not restore the old “recalc only when the new flat bonus is nonzero” shortcut.
- The profession modal now marks the current card as `Текущая`/`Current` and offers `Сменить`/`Change` on the others. The location action button is shown in every city for both the first choice and later changes.
- v0.8 profession truth pass: Stalker no longer advertises the dead `travel_speed_mult` (the client ignores server travel time); it gets `dodge_bonus_flat: 5` plus the working encounter/hit bonuses. Trader has `max_hp_flat: 15`. Psionik has `psi_damage_mult: 1.1` and keeps the code-level +6 psi per level; the meaningless carry penalty was removed. Effect text is signed in `profession.js` (`+20%` / `−10%`), so do not reintroduce literal minus signs in the i18n templates.
- Inventory weight is real: `server/game/items/weight.ts` uses `20 + 4 × STR` (× profession carry multiplier), the inventory shows kg/load/AP penalty, and `buildPlayerParticipant` subtracts `loadApPenalty` from battle AP above 50% load. `GET /api/character` returns `statBreakdown`/`hpBreakdown`/`apBreakdown`/`armorBreakdown`; the paper doll greens buffed values and shows a 2 s-delayed breakdown tooltip.

## v0.3 crafting (recipes_known + craft_jobs)
- `data/recipes.json` version `1.6`: `starter` still exists in the schema but **no recipe uses it since v0.26** (a new character knows nothing), `craftTime` is seconds (`0` = instant, advanced recipes 20–240). `craft_bandage` (1 thread → 1 bandage) closes the cloth chain.
- `ensureStarterRecipes()` still writes `meta.recipes_seeded_v03` but seeds nothing (no recipe is `starter`); existing saves keep the recipes they already learned. Call it from `GET/POST /api/craft` paths (`craft()` also calls it). `canCraft` checks `recipes_known` and an active job before ingredients.
- `GET /api/craft` returns ONLY learned recipes plus `activeJob`; `POST /api/craft` returns `{ mode: 'instant', output }` or `{ mode: 'job', job }`; `POST /api/craft/claim` returns `not_ready` with `remainingMs` until `finishes_at`.
- `craft_jobs` keeps one unclaimed job per character via `idx_craft_jobs_active` (partial unique index); claim marks `claimed_at` and keeps history. `server/db/craft-repo.ts` owns the SQL.
- Client workbench uses `recipe.recipeId` (the API field), not `recipe.id`; it shows only learned recipes, a live job timer and a claim button. Since v0.26 the screen has three tabs (`craft`/`upgrades`/`training`); the training tab renders `GET /api/craft.training` and calls `trainRecipe(recipeId)`.
- v0.6 workbench clarity: `GET /api/craft` ships the full item definitions for every visible input/output, not just icons. Each recipe card shows the output item name, item/weapon/armor level, weapon category, hands, damage, burst, range, penetration, AP cost, ammo, magazine, armor coverage, set name and item description. The list is filterable by output category and sorted by type → level → name. The four level-1 prehistoric weapon recipes are no longer `starter`; the workshop catalog lists them at price 0 (shown as «Бесплатно»). `TrainingOfferSchema.price` allows 0.
- Tests: `tests/v03-craft-jobs.test.ts` (entity + REST), plus craft/trainer cases in `tests/client-screens.test.js`.

## v0.4 accounts (auth, up to 6 characters per account)
- `accounts` (login COLLATE NOCASE unique, scrypt `password_hash` + `salt`) and `sessions` (token, account_id, selected `character_id`) live in `schema.sql`; the session cookie is `tw_sid` (HttpOnly, SameSite=Lax, 30 days; `Secure` only when `[server] secureCookies = true`, because plain-HTTP LAN play would drop the cookie). `[server] trustProxy` feeds Fastify so `req.ip` is the real client behind a reverse proxy. No cookie dependency: `parseCookies` in `server/auth/accounts.ts`.
- `characters.account_id` is nullable. While the DB has **zero accounts** the server runs in legacy mode: `/api/*` needs no cookie and the oldest character is active (this keeps the whole test suite and pre-v0.4 saves working). The first registered account adopts all orphan characters.
- Request-scoped character: `installCharacterContext(app)` adds an `onRequest` auth hook plus an `onRoute` wrapper that runs each handler inside `runWithCharacter(...)` (AsyncLocalStorage, `server/db/context.ts`). Repositories call `activeCharacterId(db)`: inside a request it is the session's character (0 when none is selected), outside a request it falls back to the oldest character.
- Guard: `/api/auth/*`, `/api/i18n/*` and `/health` are public; every other `/api/*` and `/ws/*` answers 401 `unauthorized` without a valid session once an account exists.
- Character endpoints: `GET /api/characters`, `POST /api/characters`, `POST /api/characters/:id/select`, `DELETE /api/characters/:id` (deletes child rows explicitly — foreign keys are off). Limit 6 (`character_limit`), duplicate names per account (`name_taken`). Legacy `POST /api/character` still answers `character_exists` outside accounts.
- Migration: pre-v0.4 tables carry `CHECK (id = 1)` / `CHECK (character_id = 1)`, which SQLite cannot drop. `openDb()` rebuilds them from their own DDL with the constraint stripped and re-applies `schema.sql` for indexes; the `characters.account_id` index is created after the ALTER, not in `schema.sql`.
- Client: `screens/auth.js` (login/register) and `screens/character-select.js` (list/create/delete) with routes `auth` / `select` in `main.js`; the character screen has a "Персонажи" button back to the list. i18n: `ui.auth.*`, `ui.select.*`, `ui.character.button.characters`.
- `GAME_DB=<path>` overrides the SQLite file and `PORT=<n>` the listen port (used by smoke runs without touching the live save).
- Character creation (v0.4): `POST /api/characters { name, gender, stats }`; `stats` is optional and defaults to the reference build 3/3/3/3/0/0. Rules live in `server/game/entities/character.ts`: `CREATION_POINTS = 12`, `CREATION_MIN` (1 for str/agi/int/end, 0 for per/intel), `CREATION_MAX = 8` per stat, integers only; errors `invalid_stats` / `invalid_gender`. `hp_max = 50 + 5×end`, `ap_max = 15 + 2×end` at creation. `characters.gender` is `'male' | 'female'`, cosmetic only (explicit ALTER in `openDb` for old DBs).
- `applyLevelUp` (formulas.ts) ADDS the `level_table` growth of the target level to the character's current stats instead of replacing them, so a custom creation allocation survives. With the reference build the result equals the table row (stage5b/stage9 tests pin this). The level-2→3 stage9 test had to be fixed because it fed level-1 stats into a level-2 character.
- Client creation screen: `client/js/screens/character-create.js` (route `create` in `main.js`, entry button on the character-select screen). It mirrors the server rules for the UI only; the server re-validates. `tests/v04-character-create.test.ts` and `tests/client-auth.test.js` cover both sides.
- Account entry in `client/js/main.js` resumes `auth/me.activeCharacterId` on reload (and after login when the session already has one character). `select` opens only when no character is active or several exist without a choice. `loadCharacter()` is skipped for the select screen; `?battle=<id>` still wins and restores the battle map. `tests/client-auth-routing.test.js` pins both paths; no character is auto-created on registration.
- Custom player portrait: the creation screen offers the 8 preset sprites plus a photo upload opening `client/js/screens/portrait-crop.js` (drag/zoom square crop, output 128×128 PNG data URL). `POST /api/characters` accepts `customPortrait`; `server/game/entities/portrait-image.ts` validates the PNG signature and IHDR size (max 512 KB), and `character_portraits` stores the BLOB. `GET /api/characters/:id/portrait` serves it only to the owning account and `has_custom_portrait` rides on `GET /api/characters` / `GET /api/character`. Player photos stay in the DB, never in `import/` or `client/assets/`.

## v0.5 item condition, ammo and arsenal
- `inventory` rows now carry `durability`, `durability_max`, `upgrade_accuracy`, `upgrade_magazine`, `upgrade_range`; `openDb()` has explicit migrations for old saves. Weapons/armor are inserted with `addItem(..., unique=true)` (starter/shop/loot/craft do this) so two copies cannot share one condition.
- `server/game/items/condition.ts` is the single source for rating: `conditionRatio` uses `current / base` (not `max`), `effectiveWeapon` applies critical damage/spread/range penalties and upgrade bonuses, `repairedMaxDurability` lowers the permanent max by `battle.json itemCondition.repairMaxLoss` and floors it at `repairFloorRatio`. Ten repairs leave it at 10% (critical), not 0.
- Battle state carries `weaponCondition`, `armorCondition`, `ammoReserve`, `ammoTotal`, `weaponShots`, `weaponHits`, `armorHits`. The engine uses effective weapon stats and jams at `criticalJamChance`; wear is applied to inventory rows in `sync.ts`. `playerEquipment()` in `start.ts` builds `equipment.armorValue` (v0.40): every worn piece that covers a zone adds its effective value, so a coat over a vest is 11 + 14 = 25 on the torso. `equipment.armor` still holds the top piece per zone for the slot icon, and `equipment.armorInventoryIdsByZone` lists every contributor so the wear pass hits all of them. `item-stats.js armorTotals()` must stay on the same sum.
- Honest ammo: `start.ts` loads the magazine from loose rounds of the matching `ammoType`; `ammoReserve` is the spare pool. `reload` moves rounds from the reserve, not from thin air. Manual fixture states without `ammoReserve` keep legacy behavior.
- v0.5-fix ammo visibility: `inventory.rounds` (explicit `openDb()` migration) stores the rounds left in the opened ammo pack; `qty` stays packs and `rounds: 0` means the last pack is full. `server/game/items/ammo.ts` (`ammoRoundCount` / `splitAmmoRounds`) is the only conversion, used by `start.ts`, `engine.ts` loadout and `ammo-settlement.ts`. The old `sync.ts` code deleted a whole pack as soon as one round was fired, so a 10-round purchase vanished after a short fight; `settleAmmoAfterBattle` writes the exact remaining rounds back. The inventory card/detail show the total round count, and shop sell only accepts a whole pack (a partial pack is filtered from the sell tab). All six ammo recipes are `craftTime: 0`: ammo appears in the backpack immediately instead of turning into an easy-to-miss craft job. The job tests use `craft_spore_antidote` for a timed recipe.
- City services: `POST /api/inventory/repair` and `POST /api/inventory/upgrade` (accuracy/magazine/range). The inventory screen shows condition and current upgrade levels, but upgrade buttons live in the workshop screen's `Улучшения` tab; `GET /api/inventory` supplies server-computed `upgradeOptions` (stat, level, maxLevel, price, perLevel, unit). The server re-checks city and money. `weaponAccuracyBonus` multiplies the accuracy level by `battle.json itemCondition.upgrades.accuracyPerLevel`, so the UI's `+2%` per level matches the engine.
- **v0.21 effective instance display:** `server/game/items/display.ts` converts a stored weapon/armor row into the numbers a screen should show (`effectiveWeapon` + `armorConditionValue`: upgrades, quality, critical wear). `GET /api/inventory` and `GET /api/bank` return that as `item` and the untouched definition as `baseItem`; `item-stats.js` (`statDelta`, `damageDeltaText`, `statBuffed`, `statDebuffed`) renders the delta in place, so an upgraded Type 54 shows `4 гекс. (+1)` in green and a critically worn gun shows the reduced value in red. The equipped inventory weapon also adds the character's `weaponRange`/`weaponDamageMin/Max` perk bonuses, so the doll and the battle weapon card show the final in-hand numbers. Bank entries now carry `accuracy`/`magazine`/`range` in `condition`; the old bank payload dropped them.
- **v0.21 battle range/armour fixes:** `battleHighlight` uses `effectiveWeapon` + `weaponRange` perks, so the green aim area matches the server's real `out_of_range` check after an upgrade or Eagle Eye; `fireFlare` uses `effectiveWeapon` as well. `buildPlayerParticipant` puts the best arms armour into `equipment.armor.arms` (it used to hardcode `null`, so arms hits always bypassed armour). Player shots against a player target use `armorConditionValue`, the target's quality and `setArmorFlat`, and pass `setDodgeFlat` into `shootChance`; previously PvP ignored all of them. Inventory carry capacity now includes `setBonuses.stats.str`, matching battle. Set/gear END and flat set HP raise the battle participant and the displayed sheet, but out-of-battle rest/heal/medkit/regen cap at the persisted `characters.hp_max`; `sync.ts` clamps the post-battle HP back to that row. The old `effectiveHpMax` out-of-battle path was removed in v0.22 because it violated the DB `hp_current <= hp_max` CHECK.
- **v0.22 inventory drop:** `POST /api/inventory/drop { inventoryId, qty? }` removes a stack or part of it (`qty` defaults to the whole row). It rejects equipped gear (`equipped`), non-integer/zero/oversized quantities (`invalid_qty`) and missing rows (`not_found`). Dropped goods vanish immediately; there is no world pickup. The inventory detail has a `Выбросить` button with a quantity input for stacks above one (default 1), and the reply carries `inventory`, `equipped`, `capacity` and `setBonuses` so weight updates without a reload. This is the sink for overflow resources.
- **v0.22 corpse cleanup:** `battle-map.js` records the round in which a dead participant is first rendered (`ui.deathRounds`) and filters it out of the map and roster once `state.round` advances past that round. The local player token is kept through the result overlay; bosses/robots/animated mobs no longer hold their death frame forever. The server state still keeps dead participants, so XP, loot and mission sync are unchanged.
- 36 new weapons were added to `data/items.json` and distributed across the four existing shops; RU/EN keys mirror them. Icons are cut from `import/firearms_icons_v0.3.0.png` (6×6) into `client/assets/icons/equipment/<id>.png` with `cut-grid --canvas-w 32 --canvas-h 32 --figure-h 28 --align center`; `iconImage` is set for all 36. `--align center` is an item-icon mode in `sprite_tools.py` (horizontal weapons are width-limited, so the default bottom baseline would leave the cell empty above them); character/spawn sheets keep the default `bottom`.
- Firearm balance (v0.5): `specs/spec-11-weapon-balance.txt` documents the model. Anchors are the clone's AK-47 (11–18, burst 2, range 6, pen 25) and PPSh-41 (7–12, burst 4, range 4, pen 14); per-shot damage comes from real muzzle energy (`0.65·E^0.41·classMult`), range from effective range on a two-segment log scale, burst from cyclic rate with category caps (MGs 2–3, snipers 1, AN-94 2). Prices were repriced from real 2025–2026 civilian-market USD at ~1 army tag = $1 (AK-47 1100, PPSh-41 2500, Mosin 450, SVD 3800, PKM 8000, Kord/NSV 12000), while levels, categories and ammo types stayed put. All 36 carry `faction:soviet`; future sets use `faction:usa`, `faction:europe`, `faction:china`. Faction atlas prompts: `art_extraction/09-firearms-usa-atlas.md`, `10-firearms-europe-atlas.md`, `11-firearms-china-atlas.md` (36 panels each, same 6×6/32×32 contract). `tests/v05-firearm-content.test.ts` pins the icons, anchors, faction tag and price anchors.
- Shop departments (v0.5): the buy tab is split by `faction:<id>` tags into `Страна Советов` / `Ястребы войны` / `Гинеколог у власти` / `Красный дракон` (`ui.shop.department.*`). Untagged goods (medkits, ammo, armor, base weapons) stay on `ui.shop.supply` (“Общий прилавок”), so the shop keeps working before the USA/Europe/China item sets exist. `server/api/shop.ts` now includes `tags` in each serialized entry; `client/js/screens/shop.js` routes by them; empty departments render `ui.shop.department.empty`. The four ids are `soviet`/`usa`/`europe`/`china`; add new faction stock only through tags. `tests/client-screens.test.js` covers the split and the empty state, `tests/stage8.test.ts` checks the API exposes the tags.
- Faction reputation (v0.5): every weapon has `factionRep` (default 0). Exactly one weapon per faction is free; for the Soviets that is `nagant_1895` (0), and all four shops stock it so each department has one buyable gun. `character_reputation` and `character_faction_contracts` live in `schema.sql`; `server/game/entities/faction.ts` is the source of factions, allies, icons, patrol mobs and contracts (Soviet→USA, USA→Soviet, Europe→China, China→Europe; allies Soviet↔China, USA↔Europe). Attacking a patrol costs 15 rep with the victim (floor -100) and advances the enemy contract by one; 3 attacks pay +20 rep. Reputation is settled only after a won battle (`context.factionVictimId`), so attack/retreat does not farm contracts. Patrol mobs are **not** in `data/mobs.json` (that would break the 24-mob/content and sprite tests): they are built by `patrolMob()` in `faction.ts`, and `service.ts` merges `getPatrolMobs()` into `mobsForEngine` and `syncBattle` so the engine and loot can resolve them.
- Road patrol encounters (v0.5): `POST /api/travel` returns `npcEncounter` (22% chance, only when no mob battle) from `rollRoadEncounter`; the client shows `client/js/screens/travel-encounter.js` — faction icon next to the NPC name, click opens the attack confirmation, then `POST /api/faction/attack { npcId, lang }` starts a normal battle via `buildBattleState` and settles reputation. `client/js/main.js` routes both map and location travel through `handleTravelResult`. `ui.encounter.*` strings are in both dictionaries.
- Location actors / stub players (v0.6): `location_actors` is seeded once per character by `ensureLocationActors()` from a deterministic PRNG (character id + name), so tests do not consume `Math.random` and a save always gets the same cast. Every location gets **1–10** people, always **1–3 faction members**, the rest are `neutral` or `corsair`; each has a profession, level-scaled weapon, head/torso/arms/legs armour, guaranteed ammo and medkits. v0.7: the cast size is configurable via `server.conf [actors]` (`total` world-wide or `countMin/countMax` per location; `reseed = true` regenerates an existing save). The right-rail `nearby-panel.js` owns “Players nearby” (self → LAN → stubs), with stub attack and ally-side `Help`; rail order is nearby → world → quest. Do not move the list back into the location body. v0.7 panel also shows a compact location brief (control/danger/services/event/battle/caravan), a shared custom tooltip with faction reputation/profession/status but no HP, and collapses more than 12 actors behind “Show all”; reputation comes from `getFactionState()`. One tooltip element is reused via list event delegation — do not add per-row tooltip nodes. `GET /api/location/:id` returns `actors` plus `player` (self) and `lanPlayers` (recently active sessions in the same location, `server/db/presence-repo.ts`, 10-minute TTL); the location screen merges self → LAN players → stubs, shows profession and level, never the weapon, and only stubs have an attack button. The attack icon must reveal a confirmation block; `confirm.append(question, cancel, go)` is mandatory (the block was once shipped empty, so the second click was impossible), and the 300px list needs `scrollIntoView` after revealing it on bottom rows. `POST /api/actors/:id/attack` starts a battle; a faction victim can pull 1–2 same-faction mates from the location (`rollActorHelpers()`). `rollActorAmbush()` is weighted: neutral/corsair actors ambush most, faction actors almost never, and corsairs are much more likely at farm locations (`dangerLevel >= 30`, mines, ruins). Since v1.81 it also takes `characterLevel` and refuses a weaker lone ambusher (see the ambush level rule), and the travel route builds the fight from `actorAmbushGroup()` so a weak ambusher really arrives with a mate. Actor battle mobs are `actor_<id>` built by `actorToMob()`; `service.ts` merges `getActorMobs(db)` into the engine/sync mob list and `markActorsDeadForBattle()` sets a random 10–30 minute `respawn_at`; `refreshLocationActors()` revives due actors with a fresh identity. If you add a new actor source, keep this merge or the engine/loot lookup fails.
- Faction art (v0.5): `import/firearms_icons_us_v0.3.0.png`, `..._eu_...`, `..._cn_...` were cut into `client/assets/icons/equipment/` (36 each); all 105 non-default icons now have item entries, i18n keys, `factionRep` and shop stock. v0.36 added eight real launchers per faction (44 weapons each).
- `repair_discount` from the engineer profession is now consumed by the repair endpoint.
- Full four-faction arsenal (v0.5, widened v0.36): 44 weapons per `faction:soviet|usa|europe|china` (36 firearms + 8 launchers), all with 96×96 icons (32×32 before v0.39), RU/EN keys, `factionRep` gates and shop stock. v0.65: a faction base sells only its own weapon line (`soviet_base`, `pepel`, `rusty_key`, `caravan_stop`); the neutral `zarya_shop` sells no faction-tagged weapons. The old "free starter pistol in every shop" rule is removed.
- NPC gear/drop (v0.5): `location_actors.equipment_json` stores a deterministic random weapon and armor set generated from the faction armory by actor level. Gear selection is capped by `200 + level × 200` tags so a level-1 actor cannot guarantee a 12k rifle. `actorToMob(actor, items)` uses the real weapon damage/range/pen, folds visible armor into effective HP (the engine has no mob armor model) and puts the weapon, armor and matching ammo into guaranteed loot, so killing an actor drops the gear they visibly carry.
- Faction membership (v0.5): `characters.faction_id` is nullable (neutral). `GET /api/faction`, `POST /api/faction/join`, `POST /api/faction/leave`; the client screen is `client/js/screens/faction.js` and the character screen has the entry button. Joining gates faction quests and unlocks the faction shop department through the existing reputation model. `REPUTATION_MIN/MAX` (repo `faction-repo.ts`) clamp standing to -100..100 and `GET /api/faction` exposes `reputationMax`; the character sheet shows the joined faction and current/max reputation under the profession. `GET /api/location/:id` also returns a display-only `player` row; the client puts it first in "Players nearby" with no attack button.
- Faction quests (v0.5): 12 quests (3 per faction) in `data/quests.json` with `factionId`, given by `*_quartermaster` NPCs in the four faction cities. `getAvailableQuests` reports reason `faction` for non-members; claiming a faction quest adds its `rewards.reputation` to the matching faction. Four new NPCs are added to `data/npcs.json` and the matching `world.json` locations. Each envoy also gives a follow-up `faction_oath_*` quest after the intro; its objective type is `join_faction`, `POST /api/faction/join` calls `onJoinFaction`, and `startQuest` pre-completes it if the character already joined. The faction screen shows the base hint from `ui.faction.join_at_base` so membership is not confused with reputation.
- Battle/location backgrounds (v0.5): `client/js/battle/backgrounds.js` is the explicit list of generated `client/assets/battle-bg` files; all 22 world locations now have one. `battleBackgroundUrl(locationId, dungeonId)` uses the dungeon id as-is (dungeon ids already end in `_dungeon`/`_ruins`/`_pit`; do not add another `dungeon_` prefix). `hex-render` draws that image under the hexes and falls back to procedural terrain when no art exists. `locationBackgroundUrl()` prefers `client/assets/location-bg/<id>.png` for `zarya` and `ash_road`, otherwise reuses the battle background; the location screen keeps a dimmed `::before` layer.
- The 30 Nov city batch lives in `import/30novgeneration/` (gitignored). Final mapping: `trade_town`→`zarya`, `mining_town`→`pepel`, `factory_hub`→`rusty_key`, `caravan_stop`→`caravan_stop`, `ash_road_clear`→`ash_road`, `crossroad`→`old_crossing`, `southern_highway`→`south_road`, `forest_outpost`→`pine_guard`, `old_pine_forest`→`pine_forest`, `dead_forest`→`dead_forest`. `zarya_background` and `ash_road_background` are rejected trials and stay source-only. City landmarks are in `client/js/location-hotspots.js`; only prompt-reserved zones are clickable, all other services remain in the action panel.
- Special weapons (v0.5): `spec-12` mechanics are implemented. `ThrowableItemSchema` (`type: 'throwable'`, `slot: 'thrown'`) is separate from weapons; `throw` consumes the inventory row in `service.ts`, validates range/LOS, scatters on a miss and applies the centre + 6-neighbour blast with friendly fire, armour, penetration and shrapnel. `fireFlare` uses an equipped `weaponCategory: 'flare'` gun and is the **only** flare path: normal `shoot` returns `flare_action_required`; the action accepts a hex (`to`) or the spec-shaped `targetId` + optional `ammoId`. `energy` weapons track `Participant.energyShots`, add an overheat `hitPenalty` after 3 shots and empty the magazine after 5. `BattleState.areas` anchors smoke/burn to hexes (`AreaEffectSchema`), so smoke cover follows the hex (`inArea`) and burn ticks anyone standing in the fire. A directly hit molotov victim also gets the same burn as a participant effect, so leaving the hex does not stop the ticks; `Math.max(effect, area)` prevents double damage. `fireFlare` applies the weapon's 6–10 damage to the centre target and its flash payload includes a one-turn `stunRounds`; flashbangs keep accuracy-only. `runEnemyTurn` decrements area TTL with the participant effects. A successful `fireFlare` increments `weaponShots` (launcher wear) and returns `weaponCategoryHit: 'flare'`, so it trains the mapped light skill; explosion damage passes the player's armor skill/profession bonuses when the target is the player (friendly fire), while mob targets still have no armor model. Tuning lives in `battle.json` `specialWeapons`, whose schema rejects `energyForcedReloadShots <= energyOverheatShots`; flare/energy skill XP maps to the existing light/heavy skill rows so no DB migration is needed. UI has `throw`/`flare` buttons; a throw first shows the blast preview and a confirm button, and `GET /api/battle/:id/highlight` accepts `action=throw|flare` and `itemId`. Explosion log entries carry `meta.targetId`/`meta.center`, so the client shows each victim's own damage number and an `anim-explosion` on their hex. Effect badges use both the kind and id classes and expose `ttlRounds` via `data-ttl`. Icons arrive from `atlas_throwing_weapons.png`, `atlas_flare_guns.png` and `atlas_energy_weapons.png` (doc 12 §7): the five live throwables, `flare_pistol` and `plasma_pistol` carry `iconImage`; unused panels stay in `import/` as reserve.
- Battle status visuals are procedural SVG/CSS, not atlases: `hex-render.js` builds `.area-fx-*` layers for burning/foggy hexes and `.token-fx-burn` / `.token-fx-flash` overlays on affected participants; `battle-map.js` adds `anim-burn-tick` / `anim-flare` from burn and flare log entries. `tests/client-battle-effects.test.js` pins the layers. Add new statuses here rather than generating fixed animation sheets.
- v0.5-fix battle depth: generated actors now carry real `Mob.equipment.armor` into `Participant.equipment.armor`; `actorToMob` no longer folds armour into HP, so zone absorption/penetration works for NPCs. `influences.ts` centralises poison/bleed/burn ticks and stun checks; spore hits poison the player, melee player hits bleed NPCs, antidotes cure by kind. `data/abilities.json` + `server/schemas/abilities.ts` define six psi abilities; `characters.psi_current` persists the pool, `profession: psionik` unlocks the `Пси` toolbar, and `POST` uses the `useAbility` action through `/api/abilities`. Cooldowns live in `Participant.abilityCooldowns` and tick down at the end of the enemy turn. Starter abilities are a vertical slice; the full TZ profession quest, psi helmet/crystals and three subprofessions are still future work.
- v0.5 battle depth roles: `mobs.json ai` now accepts `brute`, `skirmisher`, `pack` and `support` in addition to the old `aggressive`/`coward`. Pack mobs use `findPackFlankStep` to surround instead of queueing; ranged skirmishers keep the existing retreat/LOS behaviour. `MobSchema.abilities` carries telegraphed actions: `slam` for `rust_hulk` below 50% HP, `aimed_shot` for `bandit_shooter`, `spore_cloud` for spore casters, `spore_mend` (heal_allies) for `spore_priest` and `spore_shaman`, and `warcry` (rally_allies) for `marauder` and `bandit_leader`. Support wind-ups are marked `pendingAbility.harmless` and paint `.hex.ability-support` instead of the red danger area; heal resolves on the `targetId` so an ally that moves during the wind-up is still healed. `decideMobAction` returns `telegraph`; `runEnemyTurn` stores `Participant.pendingAbility` (fixed target hex, `resolveRound`), spends AP and sets the cooldown, then resolves or misses on the next enemy turn. Stun clears the pending action (`battle.log.mob_ability_interrupted`). The client paints `.hex.ability-danger` and shows `.battle-intent-badge`; `tests/client-battle-effects.test.js` pins the danger hexes. Do not resolve a pending action on the same turn it is queued, and do not move the target hex with the player — the whole point is that leaving the marked area avoids it.
- Early-game balance: `spawn.packSizeByLevel` is now 1–2 / 2–3 / 3–5 / 4–6 / 5–8, and `rollEncounter` picks the band from the **mob's** level (`mob.level`), not the location's upper bound. A level-3 road no longer spawns a 5–8 pack of level-1 rats. Pack AI also counts as a pack for this rule (`mob.ai === 'pack'`). `wake_up` rewards three `bandage`s so a naked level-1 character has some healing before the first purchase.
- Mixed encounters (v0.5): `spawn.mixedGroupChance` + `spawn.mixedGroupMinLevel` replace one or two members of a group with a compatible mob from the same location spawn table. Compatibility uses `groupKey`: bandit → bandit, spore → spore, animal → animal; level difference is capped at 2 and the mixed group is disabled below the configured level. This keeps early roads pure while later ruins can roll scout + marauder, hound + wolf, etc. Candidate weights favour a different attack range and AI profile, so a melee pack is reinforced by a shooter rather than another copy of the same brute. The primary member stays first, so mixed groups are still identifiable in logs/tests.
- Leader and support roles (v0.5): `rally_allies` is a harmless telegraphed buff that grants `apBonus` to mobs in radius for `buffTtl` rounds; `runEnemyTurn` starts each mob turn with `apMax + effectNumber(effects, 'apBonus')`. `marauder` and `bandit_leader` use it, and a lone leader skips the cry (`allyCount < 2`). The `support` AI profile is a ranged caster profile; `spore_shaman` now uses it and heals allies with `spore_mend` before casting `spore_cloud`. The client maps `mob_ability_warcry` to `battle.effect.warcry` and paints a buff badge.
- Boss phases (v0.5): `MobAbilitySchema.phase` marks the phase that unlocks an action. When such an action is queued for the first time, `runEnemyTurn` writes `battle.log.boss_phase` and stores `Participant.bossPhase`. `rust_hulk` slam and the new `spore_priest` `spore_burst` are phase 2; `spore_burst` is a wider/stronger poison cloud available below 50% HP. The spore priest's `spore_mend` can heal itself, so it naturally becomes a sustain boss unless the player interrupts it.
- v0.5-fix character inventory: the character sheet owns the full item panel (`renderInventoryPanel` in `inventory.js`), with the paper doll above and one scrollable `.char-inventory-body`; equipping from that panel re-renders the doll through `onChanged`, and equipped rows are filtered out of the inventory grid. The detail panel is sticky inside that scroll (`top: 0`, own scrollbar), so item stats and equip/repair buttons stay visible with a long inventory. Clicking a filled paper-doll slot opens that instance's card in the inventory panel (`selectEntry` on the `renderInventoryPanel` handle), which is how worn gear reaches the repair service (v1.78); unequipping is the card's own button. Equipped rows stay filtered out of the grid so one instance never reads as two. The old standalone `renderInventory` remains only for direct-link/test compatibility and is no longer routed or linked; craft/dungeon inventory buttons go back to the character sheet. The topbar now carries `#characters-toggle` (select screen) and `#logout-toggle` (`authLogout` + `auth` screen), both hidden until an account is loaded.
- UI textures: cropped runtime copies live in `client/assets/textures/ui/`; `client/css/ui-textures.css` loads after `style.css`/`battle.css` and applies `border-image` to panels, headers, buttons, slots, dialogs and result cards. The original generated 512×512 files stay in `client/assets/textures/`; do not wire those directly because their transparent margins break `border-image-slice`.
- Battlefield terrain is procedural and client-only: `client/js/battle/terrain.js` derives a palette from `location.type` / `location.id` / `art.ground`, seeds per-hex variation and a repeating grain pattern from `state.id`, and `hex-render.js` draws those under/over the SVG hexes. No server terrain data or image assets are involved; `world.json` `art` fields are now consumed by the battle screen.
- Player battle animation: `import/animation_atlas_v0.3.0.png` (male) and `import/animation_atlas_female_v0.3.0.png` are the section-11 6×6 atlases; the 36 frames of each were cut with the documented `cut-grid` command into `client/assets/player/` and `client/assets/player_female/` (128×128, same names). `client/js/battle/player-sprites.js` owns the clip table (`idle`/`walk`/`crouch`/`shoot`/`shootCrouch`/`melee`), frame URLs, sprite-directory selection and facing mirroring. `Participant.gender` (optional `male|female`) is set in `start.ts` from `characters.gender`; the client falls back to the male sheet when it is absent. `hex-render.js` replaces the old `@` token with `.player-sprite`; its 100 ms interval starts only when a player token exists and is cleared in `destroy()`. `battle-map.js` plays `walk` on a player hex change and `shoot`/`shootCrouch`/`melee` from fresh player log entries; melee comes from `weaponCategory`, loaded by `loadWeaponBurst` (map values are now `{ burst, category }`). Frames face right; NW/W/SW use `scale(-1,1)`. `tests/client-player-sprites.test.js` pins both 36-file sets and the render path; `tests/v05-player-gender.test.ts` pins the gender plumbing.

## v0.4 golden mobs (loot variant + art)
- Golden mobs are a rare loot variant of **any** mob, rolled in `rollEncounter` **before** the elite roll and mutually exclusive with it (golden wins). `spawn.golden` lives in `data/config/battle.json`, not in 24 `mobs.json` entries; `spawnConfigGolden()` supplies `DEFAULT_SPAWN_GOLDEN` for hand-built configs (tests).
- Flags: `Participant.isGolden` (battle state) alongside `isElite`; both are plumbed through `service.ts` → `start.ts` (appended last arg) → `api/world.ts`. Dungeon rooms never roll golden (fixed rooms already have guaranteed loot).
- Loot (`sync.ts`): golden uses `golden.rareChanceBonus` instead of the elite bonus and rolls `golden.bonusLoot` independently; `battle.log.loot_golden` is written once per defeated golden mob.
- Fix: `elite.xpMult` used to be a dead config field (elites only gained XP via boosted HP). `battleVictoryXp` now multiplies per participant by elite `xpMult` or golden `xpMult` and rounds.
- Art: golden sprites are **not** generated by Kimi — `art_extraction/tools/gold_variant.py` builds `<mob>_golden.png` from the base sprite (luma-stretched gold ramp + 1 px rim), so the silhouette is identical. `--preset elite` writes a red `<mob>_elite.png` as a fallback when an atlas elite panel drifts. Re-run it after importing new base sprites.
- Client chain: `_golden → _elite → base` in `icons.js` / `hex-render.js`; the battle list marks golden rows with `✦` and `.golden`, `map.js` shows `ui.travel.encounter_golden`.
- Elite configs were missing for `bandit_brute`, `spore_hound`, `spore_priest` although they carry the `elite_candidate` tag; added (`tests/v04-golden.test.ts` pins the tag↔config invariant).
- `GET /api/craft` now also returns `items` (id/nameKey/icon/iconImage) for the visible recipes; the workbench used to hardcode emoji and never rendered sprites.
- Atlas prompts 8 (10 new mobs + 6 elites) and 9 (20 craft item icons) are in `art_extraction/05-kimi-atlas-prompts.md`; canvas and grid rules are unchanged.

## v0.6 LAN world and economy (first slice)
- **City bank:** `bank_items` mirrors inventory item instances (condition, upgrades, ammo rounds survive). `GET /api/bank`, `POST /api/bank/deposit {inventoryId}`, `POST /api/bank/withdraw {bankId}` require a city or a location with `bank: true` (v0.26 added the flag for the caravan stop); equipped items cannot be deposited. The client screen is `client/js/screens/bank.js` (route `bank`, city/trade-post action button).
- **Contract board:** `data/contracts.json` + `server/schemas/contracts.ts` define repeatable `kill` and `deliver` contracts. `character_contracts` stores one active row per character, progress and cooldown. `GET /api/contracts`, `POST /api/contracts/accept|claim|abandon`. Kill progress is advanced by `onContractKill()` from the battle sync path for every player-side participant. Claim enforces the destination city, consumes deliver goods, pays money/XP/reputation/items and starts `cooldownMinutes`. The client screen is `client/js/screens/contracts.js` (route `contracts`, city action button).
- **Caravan/trade routes:** deliver contracts may carry `cargo {itemId,qty}`; accepting grants the cargo, the player physically travels to `destinationId`, and claiming consumes it. This is the first trade-route loop; there is no separate auction/market.
- **Resource sinks:** `battle.json itemCondition.repairResources` / `upgradeResources` are consumed by city repair/upgrade in addition to money. Missing resources return 400 `missing_resources` with the missing map; existing tests seed scrap/polymer. `consumeItem`/`countItem` in `inventory-repo.ts` are the shared stack helpers.
- **World events:** `data/world-events.json` + `server/schemas/world_events.ts`; `getWorldEvent()` derives a deterministic event per location per `windowMinutes` (no background job). `GET /api/location/:id` returns `event`, `effectiveDangerLevel` and `controllingFaction`; the location screen shows the event/faction banner. Event `dangerMod` feeds `rollEncounter`, `shopPriceMult` feeds shop buy prices.
- **Import deliveries (v0.6):** the `server_import` activity template carries `shopImport { discountPercent, stockBonus }`. While it is active in a shop's city, `prepareShopStock` adds the bonus once per restock window (`meta` key includes the activity id and `restocked_at`) and `getShopBuyContext` applies the discount to both the catalog and the actual charge. `GET /api/shop/:id` returns `importEvent`; the shop screen renders the delivery banner. This is still additive supply, not a global shortage system: the real deficit layer is future work.
- **Vendor value / crafting guard (v0.6):** `server/game/economy/vendor.ts` separates shop price from vendor value. Weapons and armor use a 16% vendor base (effective 8% at the normal sell rate); other types keep 50%. `tests/v06-craft-arbitrage.test.ts` rejects any recipe whose vendor output exceeds its input base value, and `craft_ammo_ap` now consumes 4 medium packs so buying medium and selling AP is not a loop. `GET /api/shop/:id` exposes `sell.weaponMultiplier` / `armorMultiplier` and the client uses them for non-stock loot.
- **Sell-side depth (v0.6):** `sellItem` now adds one unit to the local `shop_state.stock` and cools inflation by 0.5 when the shop stocks the item. `getSellPrice` applies a narrow stock-saturation factor (0.75–1.15), so dumping loot into a saturated shop pays less; the no-arbitrage cap at the local buy price stays. `GET /api/shop/:id` returns exact `sell.rates` for stocked goods plus `sell.baseMultiplier` for other loot, and the client uses those instead of its old hard-coded 50/70% table.
- **Faction influence:** world locations may set `controllingFaction` (the four faction cities do). Shop buy prices get a reputation discount/markup clamped to ±15% (+100 rep = 15% cheaper). The location screen displays the controller; the shop mechanically applies the reputation modifier.
- **Golden/boss money (v0.6):** golden mobs always add `spawn.golden.guaranteedArmyTags` (default 1–3) independently of the mob table; `rust_hulk` carries guaranteed `army_tag` 5–10. This keeps the 2.5× XP golden variant economically meaningful after weapons/armor dropped to vendor value.
- **Tiered stock / caravans (v0.6, re-tiered v0.28, supply model v0.31):** the NPC counter seeds only consumables, ammo, materials and **tier-1** gear. Tiers 2+ never appear from NPCs; they reach the shelf only when a player sells them (`shop_state.player_stock`, which survives restocks forever and carries the last seller's name). Tier 7–8 stays event stock: `shop_offers` stores at most four active one-unit offers, generated lazily every 4 hours per shop by `ensureShopOffers`; each offer expires in 2–4 hours. A sold offer is removed. An expired offer becomes a `caravans` row at a connected road location with 2–3 guards; `GET /api/location/:id` and `GET /api/caravans` expose it, `POST /api/caravans/:id/attack` starts a normal battle with `context.caravanId`, and victory grants the item once through `claimCaravan`. Unrobbed caravans despawn after 2 hours. `GET /api/feed` also runs the lazy offer tick and lists active caravans. This layer never removes baseline goods, so a dead server day cannot empty a shop.
- **Map markers:** `GET /api/world` enriches each location with `controllingFaction`/`faction`, `event`, `activeBattle` and `services` (shop, bank, contracts, workshop, arena, dungeon, npcCount). `client/js/screens/map.js` renders faction-tinted cells, event-tone badges, a `⚔` active-battle marker, service icons and a legend; the refresh button re-reads the map. Keep the map payload display-only — it must not leak hidden location details.
- Auction and clan shop are intentionally not implemented yet; they wait for real multiplayer exchange.
- Shop buy prices include the rotating world-event `shopPriceMult` (seeded by the wall clock), so tests that pin base prices must pass a `worldEvents: undefined` gameData (`tests/stage8.test.ts` does).

## v0.6 enlistment-office missions (военкомат)

- `data/missions.json` + `server/schemas/missions.ts`: a mission is a chain of 1–7 battles (`rooms`) with `officeLocationId` (a city or a location with `missionOffice: true`; `caravan_stop` uses the flag so it keeps its camp services), `battleLocationId` (battles use that location's terrain while the character stays in the office city), `factionId`, a level band, a `minRank` gate (0 = none), a `fee` in `characters.money` (UI currency is army tags; the `army_tag` item is not the fee), a `kit` granted on acceptance and `rewards` (money/reputation/items every completion, `perkPoints` only on the first completion). Kit base value must not exceed the fee, otherwise accept → sell kit → exit is a resource faucet; `tests/v06-missions.test.ts` pins the invariant. `loader.ts` cross-validates locations, mobs, items, factions, room keys and i18n keys.
- DB: `mission_runs` (one active row per character via the entity, same shape as `dungeon_runs`) and `character_missions` (completions + first/last completion). Both tables are created by `schema.sql`; no explicit migration is needed.
- `server/game/entities/mission.ts` is the only rules layer: `canAcceptMission` (office location → level band → military rank → no active run → no dungeon run → no battle → money fee → equipped weapon), `acceptMission` (re-reads the character, pays the fee, issues the kit and opens the run in one transaction), `completeMission` (payout + completion row in one transaction), `failMissionRun`.
- REST: `GET /api/missions` (catalog with `canAccept/reason`, active + latest run), `POST /api/missions/accept`, `POST /api/missions/next` (requires the office city and starts the current room battle), `POST /api/missions/exit` (between battles only). `GET /api/location/:id` returns `missionOffice` and `activeMissionRun`.
- Battle wiring: `startBattle({ mission })` sets `context.missionRunId/missionRoom/missionId` and builds the state for `battleLocationId` (extra optional arg in `buildBattleState`). `syncAfterBattle` advances the room or pays the mission inside the same transaction, in the **host's** character context (`runWithCharacter`), because an ally may land the last hit. A defeat teleports to the mission's office (not `world.startLocationId`) and a defeat or player-initiated flee/abandon fails the run; mobs never flee (v0.21), so a mission room always ends with kills or player defeat.
- Skills do not grow in mission battles (`context.missionId` gates the weapon/armor increments in `service.ts` and `sync.ts`); missions pay perk points instead. Mission battles skip `markRespawn` for the battlefield.
- Travel, city rest/heal, dungeon entry, Arena/battle start, battle join, actor attacks and faction-road attacks are blocked while a mission run is active (`active_mission_run`). The client screen is `client/js/screens/missions.js` (route `missions`), entered from the location action panel; `battle-map.js` returns mission rooms to it via `onMissionReturn/onMissionFailed` and the `ui.mission.return` key.
- Co-op: an ally can join a mission battle through the normal battle-join route, but the run, room progress and payout belong to the host.
- v0.6 depth: 12 missions cover all four faction offices (Zarya, Pepel, Rusty Key, Caravan Stop); the new 8 use `minRank` 1–3 and pay one perk point only on selected first completions. `GET /api/missions` returns `military` (rank/next/total), and the screen shows the rank and next threshold. Rank also grants a 2%-per-rank city-shop discount (max 10%), exposed by `GET /api/shop/:id` as `military { rank, nameKey, discountPercent }`.
- `canAcceptMission`/`acceptMission` take an optional `militaryRank`; pass the state from `syncMilitaryRanks`. Existing rank-0 missions stay open so the first operation needs no prior rank.
- v0.31 reward calibration: missions are split into level bands 1–3 / 4–6 / 7–12 / 13–22 with scaled fees, payouts and mobs. `clear_ash_road` sits in 4–6 (fee 80, payout 650), `zarya_command` pays 8000 in 13–22. First completion still pays one perk point; repeats pay money/reputation/supplies. Every band also has profession starter missions (one room, weak mobs) — see the v0.31 section.

## v0.6 armor sets and instance quality
- `data/armor-sets.json` + `server/schemas/armor-sets.ts` define 8 tiers and 63 sets (v0.28): 3 core sets per tier plus 13 imported alternatives on tiers 6–8, exactly five armor pieces each. Armor items carry optional `setId`; loader cross-validates every set item exists, is armor, has the matching `setId`/level and covers five distinct slots.
- v0.9 tiers: `data/armor-sets.json` version 2.0 has a class table `tiers.light/medium/heavy` (exactly 3/4/5 pieces) and each set carries its five-piece thematic `stat`. A set activates from **three pieces of the same set**; tiers grant all steps whose `pieces <= equipped`. Light: +1 AP / +10 dodge / +1 stat. Medium: +10 HP / +5 dodge / +1 stat. Heavy: +20 HP / +2 armor / +1 stat (all values fixed except AP/stat).
- A mixed-quality set still uses its **lowest** quality. Quality raises only AP and the five-piece stat by +1 above `common`, capped at +2; HP/dodge/armor tiers are fixed because each armor piece already scales its own zones by `1.00/1.15/1.30/1.50` (`qualityArmor`). Do not reintroduce `QUALITY_BONUS_ADD` on flat tiers.
- `Participant.setArmorFlat` / `setPoisonResist` / `setDodgeFlat` carry set defense for host and joined players; `buildPlayerParticipant` adds stat bonuses, flat HP/AP and the END-derived delta. Mob attacks subtract `setDodgeFlat` in `engine.ts`. `GET /api/character` returns effective stats plus `setBonuses` (`active[].pieces`, `active[].tiers[]`, `hpFlat`, `apFlat`, `dodgeFlat`); `resolveArmorClass` accepts a 3-piece partial set. Set HP/AP affect the battle maximum and the sheet, but do not rewrite `characters.hp_max/ap_max`, so out-of-battle rest/regen cap at the persisted row and `sync.ts` clamps `hp_current` back to it after a fight.
- Quality is an **instance** property: `inventory.quality` and `bank_items.quality` (explicit `openDb()` migrations), never a separate item id. `common` ×1.00, `blue` ×1.15, `yellow` ×1.30, `purple` ×1.50 armor; crafted/shop gear is common. Boss/golden drops roll quality in `sync.ts`; mission armor rewards use `rollMilitaryQuality(rank)` in `completeMission`.
- The 120 new set items and recipes are in `data/items.json` / `data/recipes.json`; icons are `client/assets/icons/equipment/<id>.png`. L1 set recipes are taught by the `workshop_armor` quest (the class pick decides which five); L2–L4 are sold in the workshop training tab; L5–L8 are one-use `type: "recipe"` scroll items (`recipeId`) dropped by bosses/golden NPCs and paid by enlistment-office missions. `canCraft` accepts a held scroll, `craft()` consumes it before ingredients, and `GET /api/craft` lists held one-shot recipes with `oneShot: true`. Existing 11 armor items stay as uniques and are not overwritten.
- Workbench UX (v0.9): `GET /api/craft` also returns the `armorSets` catalog (used by the client only). Recipes are collapsed by default (`expandedRecipeId`, one open at a time); the summary shows recipe/item names, level/type/set and ingredient sprites with `have/need`, while description, requirements, stats, craft button and result live in the expanded body. The craft button must stay inside the expanded body.
- Armor filter groups cards by `setId` (light → medium → heavy, then level, then name; slots inside a set) and shows an “other armor” group for unset pieces. Hovering/focusing a set header or card opens one shared `.craft-set-tooltip` with the class, level, equipped count and 3/4/5 tier lines; list-level delegation, not per-card listeners.
- Tests: `tests/v06-armor-sets.test.ts` (data integrity, 3/4/5 tiers, quality caps, mixed/incomplete sets, battle hand-off), `tests/client-screens.test.js` (collapse/expand, armor grouping, tooltip), plus the existing craft-arbitrage and i18n/data validators.
- v0.57: unique (non-set) armor is normalized against the **same-gate, same-slot** set median; `tests/v057-armor-uniques.test.ts` enforces 0.3–1.35×. `army_vest` is 0/22/8/0 @150 and `spore_cloak` 0/22/9/9 @170 at gate 3; the hi-tech trio keeps its numbers but moved to its real gate (`hitech_vest` 20 / tier 8, `stalker_cloak` 19 / 7, `titan_armor` 22 / 8), and their recipes carry the same gate. Known debt, quarantined in the test: `combat_helmet` (60 head at gate 4) and `reinforced_pants` (50 legs at gate 5). `server/scripts/sim.ts` `gearForLevel` now equips only gate-legal gear (it used to throw on `fire_axe`/`katana`).

## v0.8 stat points, item stats and bank stacks
- `characters.stat_points` is the free-point pool. `applyLevelUp` grants 5 per level (`STAT_POINTS_PER_LEVEL`), and `POST /api/character/stats { stat, amount }` validates `stat_points` and recalcs HP/AP. The character sheet shows the free pool, stat descriptions from `ui.stat.<key>.desc`, and a `+` button per stat.
- The TZ client (`import/tz.swf`, decompiled with FFDec) confirms the model: `CharacterParametersData.free` / `empty_up`, `UpWin.as` sends `<UP param count>`, and `CharacterParametersEditor.as` is the distribution UI. The SWF does not contain the server award rate; 5/level is the rate used here and matches the 2010 guide examples (+4 then +6 with one banked point).
- `BaseItem.statBonuses` (`{str,agi,int,end,per,intel}`) adds flat stats while equipped. `server/game/items/stat-bonuses.ts` is the shared helper used by `GET /api/character`, `buildPlayerParticipant` and inventory capacity. The sheet includes `statBreakdown.equipment`, greens the total and shows it in the 2 s tooltip.
- Bank deposit/withdraw accept an optional `qty`. `bank-repo` splits normal stacks and preserves ammo loose rounds with `ammoRoundCount`/`splitAmmoRounds`; `bank.js` renders a quantity input for stacks above 1.
- Intuition now scales psi damage by +2% per point in the ability path, so the `INT` description is not dead text.
- Quest objectives now carry target metadata: `targetNameKey`, `targetLocationId`, `targetLocationNameKey`, `targetHere`. The quest log and tracker render `Цель: … · локация: …`; explore quests name the actual location, talk quests name the NPC location.
- Quest ordering v0.21: `client/js/screens/quests.js` is the single taxonomy/comparator owner (`questCategory`, `sortQuests`, `compareNpcQuests`, `questKind`). Available order is next chain step → can take → local giver/target → category (prologue, story/workshop, faction, side) → level → chain step → name. Do not restore the old alphabetical root-name sort. `/api/quests` serializes `requirements`, `giverLocationId`, `giverLocationNameKey`, `giverHere` and `reputationFactionId`; the card must show a concrete lock reason. `startQuest` auto-completes an `explore` objective when the character already stands at the target. The NPC dialog re-reads the NPC after accepting a quest so the `onTalk` hook fires without reopening the dialog, and calls `onQuestsChanged` so the right-rail tracker refreshes.
- Language buttons (`.lang-btn[data-lang]`) are shown only on auth and character-select screens. `renderCurrent()` calls `syncLanguageButtons()`; do not expose them in-game. The character shell now passes `onCharacterUpdated` so stat spending updates the cached `character`, not just the local sheet.
- Quest tracker clicks pass `questId` (`onOpen(questId)`); `go('quests', questId)` stores `currentQuestId`, and `renderQuests({ focusQuestId })` opens the owning tab (available/active/completed/turned_in), adds `quest-focus`, scrolls to `[data-quest-id]` and consumes the focus once. Do not restore the argument-less `onOpen`.
- v0.22 navigation: `client/index.html` has a global `#game-nav` (Character / Location / Map / Quests) under the topbar. `main.js` owns `syncGameNav()` and hides it on auth/select/create/battle; `RAIL_HIDDEN` stays the single list of full-screen routes. The right rail reserves a 340 px strip via `body:has(.right-rail) .screen` at ≥1280 px, and the nearby-panel title opens the current location.
- v0.22 history and view memory: `go(next, param, { history })` pushes `{screen,param}` entries, but replaces on the first render, on both entry to and exit from `battle-map`, and on same-screen parameter changes; `popstate` restores them, and an active `battle-map` rejects Back. Replacing on exit is what keeps a finished battle out of the Back stack. Scroll is stored per `screen:param` in `main.js`; tabs/filters/expanded recipe are passed to screens as `initialState` and reported through `onStateChange` (in-memory only). Do not move this state into modules: direct screen tests must start from defaults.
- v0.22 map/quest routing: `renderMap({ focusLocationId })` selects the target and draws the route; a foreign location shows `ui.map.button.route` instead of a dead-end `open`. Quest cards expose `ui.quest.show_on_map` through `onShowOnMap(locationId)`. A foreign location preview has the same route button and no auto-travel.
- v0.22 auto-walk: `startAutoRoute()` sends one `POST /api/travel` per adjacent edge and stops on `battle`, `npcEncounter` or `ambush`; it never sends the final distant id in one request. `tests/client-map` pins the per-step order and the stop on a later NPC encounter, and `tests/stage3` pins that a later step uses the normal encounter roll. A road `npcEncounter` is the pass/attack dialog, not an automatic fight; mob encounters and actor ambushes start battles directly.
- The character-sheet skills panel (`.char-skills`) is inserted right after `.char-top`, before the controls/equipment/inventory blocks. It used to sit below the 620 px inventory body and read as missing. `tests/client-screens.test.js` pins the DOM order.
- v0.58: global out-of-battle hotkeys live in `client/js/hotkeys.js` (`hotkeyAction` is pure, `installNavigationHotkeys` binds and returns a disposer). `I` opens the character sheet on the equipment tab (`openEquipmentTab`, because the standalone inventory screen is not routed since v0.37); `M` opens the map. They match `event.code` (`KeyI`/`KeyM`) so a Russian layout works, and are blocked on auth/select/create/battle screens, with Ctrl/Meta/Alt, on `repeat`, while focus is in an input/select/contenteditable, while a `.npc-dialog-overlay` is open, and when the tab is locked. The map nav button carries a `(M)` tooltip and the equipment tab a `(I)` one. Do not add battle keys here: W/A/D/X belong to `battle-map.js`.
- v0.60: `installBrowserNavGuard` (same module) cancels the browser's history commands while the game owns the screen: `Backspace`, `Alt+Left`, `Alt+Right`, `Alt+Home`, `BrowserBack`/`BrowserForward`. Without it a stray key threw the player to the previous page (usually the Yandex start page) because the router history had already left the app. Text fields are exempt (`isEditableTarget`) and auth/select/create are not guarded. Browser-level combos (`Ctrl+W/T/N`) and OS hotkeys of a Yandex app cannot be blocked from a page; that needs fullscreen + `navigator.keyboard.lock()`.

## v0.10 out-of-battle regeneration

- `server/game/entities/regeneration.ts` is the only rules source: `regenPerMinute(level, multiplier) = max(1, floor(4 * level * multiplier))`. Regeneration is **out-of-battle only**; the battle engine has no HP regen tick.
- `characters.last_regen_at` (explicit `openDb()` migration) is the online clock. `GET /api/character` calls `applyOnlineRegen()`: first sight only starts the clock, less than 60 s does nothing, more than 120 s is treated as an offline gap and restarts the clock without healing, and an ordinary minute grants exactly one tick. A character at 0 HP, at full HP or in an active battle still advances the clock but does not heal. Active-battle HP stays owned by `BattleState`.
- Online-only is implemented by the client: `main.js` polls `GET /api/character` every 60 s while a character is loaded, the tab is visible and the screen is not auth/select/create/battle. A closed or suspended tab stops asking, so offline time never accumulates. `updateHpBars()` patches the visible HP bar instead of re-rendering the screen.
- Restoration chain: `restoration` (rank I, keeps +10 max HP, `regen_mult: 1.25`), `restoration_2` (rank II, level 5, ×1.5), `restoration_3` (rank III, level 9, ×2). `regen_mult` uses `max` aggregation because ranks replace rather than stack. The old `regeneration` perk still only adds +20 max HP.
- `GET /api/character` returns `regen { perMinute, multiplier, lastAt }`; the character sheet renders it. The cap is the persisted `hp_max`, so temporary +HP from armor sets is not counted (same limitation as rest/heal).
- Do not confuse this with `battle.json healLimit.regenPerRoundMult`: that restores the per-battle consumable healing budget, not character HP.
- **World map (v0.10):** `data/world.json` version 1.3 uses the TZ rectangle `-179..180` on both axes and `size {width:360,height:360}`. Locations were remapped from the old 20×20 grid with scale 50 around centre (8, 7.5); `server/schemas/world.ts` no longer requires grid-adjacent connections. `GET /api/world` returns `size` and `bounds {minX:-179,minY:-179,maxX:180,maxY:180}`. `map.js` draws one SVG field (`viewBox="-179 -179 359 359"`) with a faint 30-unit grid, roads from connections, corner coordinate labels and HTML location markers; do not restore the 20×20 `.map-grid`/`.map-hex` loop or 129k DOM cells. Coordinates are inclusive corners, so the rendered span is 359 units, not 360. `tests/client-map.test.js` pins the rectangle, roads and marker positions. v0.13: `getVisibleLocations()` returns every world location (open map); `visited` still tracks actual travel. `/api/location/:id` and `/api/feed` no longer 403/limit by fog.

## v0.12 level 22 and high-level content

- `data/level_table.json` has 22 rows. Levels 1–10 keep `600 × level` XP; levels 11–21 carry explicit `xp` costs (8k, 11k, 15k, 20k, 27k, 36k, 48k, 62k, 80k, 100k, 125k). `xpToNextLevel()` accepts an optional `levelTable` and prefers the row `xp`. Level 22 is the cap; no row `xp` is needed there.
- `STAT_MAX = 50` in `entities/character.ts`; `POST /api/character/stats` returns `stat_cap`. Gear/perk/set bonuses can still exceed 50, so the sheet checks the base value before showing the `+` button.
- `GET /api/character` returns `xpNext`, `maxLevel` and `radiation`; the client no longer hardcodes `600 × level` and shows `ui.character.max_level` at the cap.
- High-level mobs are levels 9–25 in `data/mobs.json` (18 entries). They use `spriteId` to reuse a base sprite and also have copied `<id>.png`/`_golden`/`_elite` files in `client/assets/mobs/`. `Participant.spriteId` is plumbed through `start.ts` and used by `icons.js` / `hex-render.js`.
- High-level zones: `dead_facility` (9–14), `obsidian_quarry` (12–17), `sunken_city` (15–20), `hell_gate` (19–25), chained from `institute_9`. They have procedural battle backgrounds; `tests/v04-assets.test.ts` intentionally skips wide backgrounds for level >10.
- The real TZ item list is `design.xml` in `import/TimeZero-Resurrection-Windows-20260814-building-refresh.zip` / `import/temp/design.xml` (1194 objects, levels 1–21), not `2_tz_eqipment/tzequ.tzp` (a UPX-packed client plugin with no item data). `scripts/generate-high-level-content.py` imports a curated selection: 39 sets / 195 armor pieces and 39 weapons, levels 9–21. It copies existing paid icons to new per-item filenames. Since v0.28 those items are folded into tiers 6–8 by `scripts/retier-equipment.py`; re-running the importer would reintroduce levels 9–21, so run the retier script after it.
- `ArmorSetSchema.level` is capped at 21 but the shipped data only uses tiers 1–8. Boss/golden armor-set drops use `tier = clamp(ceil(mob.level / 3), 1, 8)` with a one-tier spread. `rusty_key` is a 5–21 city: tiers 3–6 rotate there; tiers 7–8 are offer/caravan/boss loot (`isEventOnlyItem` threshold is now 7).
- High-level gear has no workbench recipes by design; the L5–L8 armour recipes come as one-use scrolls. Missions now cover level bands up to 13–22 (v0.31).

## v0.16 active abilities

- `data/abilities.json` is version 2.0 and carries the source (`psi`/`profession`), `unlockLevel`, `requiresAbility`, `targeting` (`self`/`participant`/`hex`), `radius`, effects and optional `terrain`. 11 psi powers and 6 profession actives: `one_shot_one_death` (mercenary), `sneak` (stalker), `trench` (engineer), `restore` (medic), `double_medkit` (trader), `run` (scavenger).
- `server/game/entities/ability.ts` (`unlockedAbilities` / `abilityLockReason`) is the only gate. Both `GET /api/abilities` and `battle/service.ts` use it, so a client cannot cast a locked ability. Psi requires `profession === 'psionik'` or `psi_awakened`; profession actives require the exact profession.
- `useAbility` supports hex targeting with radius: Supernova (radius 1) and Inferno (radius 2) damage every participant in range, friendly fire included; `barricade` is the only terrain ability and adds an `ObstacleSchema` with `ttlRounds`, expired at round end. `ttlRounds` is optional on obstacles; static map obstacles have none.
- `distant_cure` heals the chosen participant (ally in co-op, self in solo); `ability.heal` is no longer self-only. `Viper bite` adds poison with `apPenalty`, subtracted from both mob and player start-of-round AP.
- `one_shot_one_death` writes a `critReady` payload consumed by the next shot (forced crit). `sneak` writes `stealth`; when every player-side participant is stealthed, mobs skip their turns with `battle.log.mob_no_target`. `trench`/`psi_shield` use `damageReduction`; `double_medkit` uses `healMult`; `run` grants AP immediately.
- Psi resource loop: `psi_kit_crude/fine/perfect` (`effect.psiRestore`) work in battle (`useItem`) and out of battle (`POST /api/inventory/use`). Out-of-battle psi regenerates `max(1, floor(psiMax * 0.05))` per online minute inside `applyOnlineRegen`; battle time and offline gaps pay nothing.
- Icons: `client/assets/icons/loot/psi_kit_*.png` are temporary copies (32×32) named after the item; replace with real art later.
- Client: ability panel is sectioned by `source` (`ui.battle.abilities.source.*`); hex abilities highlight the radius on the first click and cast on the second click on the same hex (same deliberate-friendly-fire rule as throwables). Tests: `tests/v016-active-abilities.test.ts`, `tests/v010-regeneration.test.ts`, `tests/stage6b-fix.test.ts`, `tests/client-battle-attack-ux.test.js`.

## v0.17 tactical plan queue

- `POST /api/battle/:id/actions { actions: Action[] }` executes a tactical plan in order through the normal `processBattleAction` path. The cap is 32 actions; `endTurn` must be the last entry (`end_turn_not_last`); execution stops at the first invalid step and returns `{ ok: false, index, error, state, results, logEntries }` with the partial state.
- The batch is the only new server primitive for the plan. There is no `undoTurn` and no snapshot rollback: TZ cancels **planned** actions, not executed ones, so the client owns the queue and the server only executes it.
- `shoot` now accepts `to` without `targetId` (ground shot). An occupied hex resolves as a normal shot at that participant; an empty hex spends AP and one round and logs `battle.log.shoot_ground`. Ctrl+click and the «По земле» toolbar button use it.
- Client (`battle-map.js`): `ui.tactical` + `ui.plan`. In tactical mode `doAction` queues instead of sending, the plan bar shows chips, total AP and a clear button; U/Backspace removes the last chip, Delete clears, E/End Turn submits plan + `endTurn` as one batch, Esc closes the current mode. Flee stays immediate. Outside tactical mode nothing changes.
- The queue is client-side and validated by the server on execution; the total AP shown is an estimate. If a step fails, the client applies the partial state, clears the plan and shows the error.
- Tests: `tests/v017-tactical-plan.test.ts` (batch, partial failure, endTurn ordering, ground shot), `tests/v016-active-abilities.test.ts` (ground shot engine), `tests/client-battle-attack-ux.test.js` (tactical queue + batch call).

## v0.18 battle HUD and command bar

- **Superseded by v0.53:** the top HUD strip and the roster strip under the field are removed. The section stays for the command-bar history.
- The battle screen is a full-width board with a HUD strip: round/phase, AP pips, HP and psi bars, weapon/ammo, stance and connection. `.battle-weapon`, `.battle-ap`, `.battle-psi`, `.battle-position` remain the text hooks used by tests and other screens.
- The right 320px column is gone; the log is a bottom drawer (`battle-log-panel`) with filters (all/damage/system) and a collapse toggle. The roster is a collapsible chip strip above the map (`battle-roster`), not a permanent side panel.
- Commands are grouped (stance / attack / support / turn) with AP cost badges and disabled reasons. Stance is four buttons (`stance_stand|crouch|run|cover`) instead of a cycle; the old `stance` cycle action remains handled for compatibility but is no longer rendered.
- Ability, item, weapon and zone pickers are absolute popovers above the action panel (`.battle-items`, `.battle-zones`); they no longer push the layout.
- Hovering a hex shows the estimated move cost (distance × stance step cost) while idle, and the exact BFS path cost in move mode. In shoot/ground/flare modes it shows the distance.
- Tests: `tests/client-battle-attack-ux.test.js` covers the HUD, four command groups, AP cost badges, roster collapse and log filter selection.

## v0.19 weapon SFX

- CCO firearm and reload samples live in `client/assets/audio/sfx/weapons/` (10 mono MP3s, ~126 KB total). Originals stay in `import/Prepared SFX Library/` and `import/Gunreload/`; `scripts/gen_weapon_sfx.py` trims, mixes to mono, resamples, normalizes and can `--check` the runtime set. Credits and source URLs: `docs/audio-credits.md`.
- `client/js/audio.js` preloads the buffers after the first user gesture and exposes `weaponFireSound(info)` / `weaponReloadSound(info)` as pure mapping functions. Selection uses weapon category + item tags: shotgun, sniper, machine_gun/heavy, smg, rifle, pistol/light, medium → rifle; M4/AR-15/M16/HK416/G36/FAMAS/SCAR/ACR ids → carbine; melee/flare/energy keep the synthesized fallback.
- `battle-map.js` stores weapon `tags` in `weaponBurst` and plays `audio.playWeaponFire` / `playWeaponReload`. Player shots are recognised by `meta.shot` on the shoot log entries (ground shots also carry `meta.to`); psi/ability hits are not gunshots.
- Tests: `tests/client-audio-weapons.test.js` pins the mapping; `tests/client-battle-attack-ux.test.js` mocks the new audio methods.

## v0.20 participants under the field

- The roster moved from above the map to below it (`map → roster → commands` via flex `order`). The command bar stays the bottom-most block.
- Roster rows follow `state.turnOrder`; the current actor gets `.current-turn` (accent border and a ▶ prefix). Collapse toggle is unchanged.
- Tests: `client-battle-attack-ux` asserts the current-turn marker.

## v0.21 battlefield layout, quickbar and ammo choice

- Map sizes: the Arena stays `16×8` (explicit `mapSize` in `server/api/battle.ts`); every other `startBattle` caller defaults to `FIELD_MAP_SIZE = 32×16`. `buildBattleState` still defaults to `16×8` for direct callers/tests.
- Field maps render at natural pixel size in an `overflow-x:auto` wrapper (`.battle-map-wrap`), so tokens do not shrink; the view scrolls right. `hexRender.centerOn()` centers the player on the first draw.
- Hexes are squashed visually with `HEX_Y_SCALE = 0.8` in `client/js/battle/hex-render.js` (grid math stays regular). Player sprites and tokens are not squashed.
- Field cover is generated in clusters (`rollFieldObstacles`): 12–18 clusters of 2–5 cells by location type, spawn/neighbour protection and a BFS connectivity check. The Arena keeps `3–4` random single obstacles.
- Battle right column: `.battle-weapon-card` (icon, damage/range/pen, magazine/reserve, ammo selector, shot AP) and `.battle-character-card` (portrait, name/level, HP/PSI/AP) above the log. `main.js` passes the cached `character` into `renderBattleMap`.
- Bottom quickbar: six slots (`1–6`) for weapon, medkit and the first four abilities; hotkeys call the same actions as the existing panels. `renderQuickbar`/`activateQuickSlot`.
- Explicit ammo: `selectAmmo { itemId }` action. `Participant.ammoChoiceId`, `ammoPoolsByItem` and `ammoChoices` drive the selector; shots consume only the selected item's pool, reloads use that pool, and `ammo-settlement.ts` settles per item. `ammoPools`/caliber totals remain for legacy/manual states.
- Magazine capacity is `baseItem.charges + weaponCondition.magazine` (the upgrade level). `GET /api/inventory` returns the **effective** item, where `effectiveWeapon` already added the upgrade to `charges`, so the battle weapon card must take the base definition for the capacity — adding `weaponCondition.magazine` to the effective `item.charges` counted the upgrade twice (M1911A1 with a level-3 magazine showed «10 / 13» instead of «10 / 10»).
- Bank transfers merge stackable items in both directions (`mergeInventoryStack`/`mergeBankStack`) and combine ammo loose rounds; weapons/armor stay separate instances. `server/api/bank.ts` passes `stackable` from the item type.
- Set preview/refresh: `client/js/armor-set-lines.js` renders the 3/4/5-piece tiers in the inventory detail and paper-doll tooltips (catalog comes from `GET /api/inventory`). Equipping/unequipping now re-reads `GET /api/character` and re-renders the sheet, so `setBonuses`, stat breakdowns and HP/AP are not left stale. The stats panel does not print a separate set line; set info lives in the tooltips and stat breakdowns.
- Character sheet navigation: a primary «Текущая локация» button opens the current location directly, so city/local services no longer require a detour through the world map.
- Quest log start: `POST /api/quests/start` returns grouped `available/active/completed` plus a flat `quests` list. The client now feeds the grouped payload to `splitQuestGroups`; passing the flat array made the active tab empty right after accepting a quest.
- UI theme: global scrollbars are dark parchment (`style.css` `::-webkit-scrollbar` + `scrollbar-color`). `client/js/tooltip.js` replaces native `title` tooltips with `.game-tooltip`; paper-doll tooltips use colored HTML lines, set bonuses are green and item names use the instance-quality color.
- Panel icons: the 36-icon 6×6 atlas is cut into `client/assets/icons/ui/`. `panelIcon`/`spriteIcon` supply leading icons for topbar, character navigation, city services and battle commands. Do not replace button text with icons; the labels remain the accessible/test contract.
- Battle display: a wide map sets both the SVG and `.battle-map-view` to the natural field width, so floating damage labels are positioned against the full map, not the viewport. `.damage-number` is red; crit/miss labels keep their own colours.
- Event ally v0.21: `solo_stalker_ambush` carries `allyMobIds: ['stalker_ally']`. `stalker_ally` lives in code-level `PATROL_MOBS` (no atlas); `startBattle` resolves `allyIds`, `buildBattleState` spawns them next to the player, and `runEnemyTurn` runs them with `decideMobAction({ targetSide })`. Allied NPCs use `kind: 'mob'` + `side: 'player'`: loot, XP and kill credit must keep filtering `sideOf(p) === 'enemy'`, and defeat is based on a living player-controlled participant, not a living NPC ally.
- Loot: bandits/marauders/leaders have guaranteed partial gear (ammo + one clothing piece). Do not remove these entries; event attackers must pay some ammo/clothing even when the rare roll fails.
- Procedural POIs v0.21: non-city `GET /api/location/:id` materializes 1–3 hidden points in `location_pois`. A searched point is replaced 10 minutes after the search; if all are searched, the new set also arrives after 10 minutes (`markPoiSearched` touches the `poi_at` meta key). `server/game/world/poi.ts` generates them, `POST /api/pois/:id/search` pays loot or starts an ambush, and the location screen renders the section. POIs are per character and only for the current location.
- Animated mobs v0.21: all 30 ordinary sheets are cut into `client/assets/mobs/<id>/` (15 frames each) and wired through `client/js/battle/mob-sprites.js` + the `mobAnimation` branch in `hex-render.js`. That is the 19 level 1–6 base mobs (`ash_dog` … `spore_brute`) plus the 11 high-level sheets from `art_extraction/24-mob-animation-atlases.md`; the 19 base sheets are 4×4 but seven of them are 2752×1536 landscape cells (688×384), not 2048 square, so they are still cut with `cut-grid --cols 4 --rows 4`. The seven boss-tier sheets (`bandit_warlord`, `bandit_overlord`, `bandit_apex`, `robot_titan`, `robot_annihilator`, `spore_leviathan`, `spore_god`) are in `client/assets/bosses/<id>/` (35 frames each) and registered in `boss-sprites.js`. `spriteId` was removed from all eighteen high-level `data/mobs.json` entries; the static `<id>.png` is derived from idle_1 (48×48). Golden/elite variants are generated from that static frame, while in-battle variants use CSS filters. Four boss sheets arrived as 2752×1536 with 6×6 non-square cells; `cut-grid` handles that grid. **Do not re-add the generic static `.mob-icon` block for `boss`, `robot` or `mobAnimation` participants**: each animated branch already appends its own hidden fallback, and a second unmirrored icon under the token makes the sprite look double-headed (this was the `pipe_rat`/`spore_youth` bug fixed in v0.21).
- Tests: `tests/v021-ammo-select.test.ts`, `tests/v021-field-map.test.ts`, `tests/v021-bank-stack.test.ts`, `tests/v021-event-ally-poi.test.ts`, `tests/v021-mob-animation.test.ts`, `tests/client-mob-sprites.test.js` (one sprite + hidden fallback for every animated id), `client-battle-attack-ux` quickbar/hotkey assertions, `client-screens` set preview/refresh, `client-tooltip`.

## v0.23 backpacks and the textile chain

- `rat_pelt` is now only a processing input: `craft_thread` (1 hide → 2 thread)
  and `craft_rope` (2 thread → 1 rope) are instant recipes taught by
  `workshop_basics` (v0.26; they used to be starter). All 126
  armor recipes require `thread`; the 49 that used hides keep their exact hide
  cost as `floor(N/2)` rope + the remaining thread (N hides = 2N thread).
- `backpack` is a separate item type (`slot: 'backpack'`, `level`, `backpack
  { cells, capacityKg, loadReduction }`), not armor. It is in `EQUIP_SLOTS` and
  the paper doll's fourth row, but it must stay out of armor sets, armor totals,
  repair and radiation.
- Cells: one unequipped inventory row is one cell. A stack never takes more than
  one. Equipped rows do not count. Without a backpack there are five pockets and
  only `weapon`/`throwable`/`ammo`/`armor`/`consumable`/`backpack`; `misc` and
  `recipe` need a backpack. Backpack cells add to the five pockets.
- `wake_up` grants `duffel_bag` and `claimQuest` auto-equips it when no backpack
  is worn. Backpacks are not item-bound: a spare pack is ordinary loot and can
  be sold or dropped. The last remaining backpack is protected by
  `isLastBackpack` (`last_backpack`), so the hide/thread/rope chain cannot be
  soft-locked. Unequipping a backpack is blocked (`backpack_in_use`) when
  non-pocket rows exist or when the removed bag plus carried rows would exceed
  five pockets (the bag takes one, leaving four for its contents).
- Capacity checks live in `server/game/items/capacity.ts`: `canFitEntries` for
  batches, `canCarryWithoutBackpack` for unequip. Voluntary acquisitions
  (shop/craft/quest/mission/contract/caravan/bank/POI/dungeon) block with
  `inventory_full`/`needs_backpack`; battle loot is split into granted and
  `rewards.overflow` and logged as `battle.log.loot_overflow`. The mine crate is
  also blocked before the battle state is persisted.
- Backpack quality multiplies only `capacityKg` (common/blue/yellow/purple =
  1.0/1.15/1.3/1.5), never cells. Crafted/shop packs are common; the five
  named packs also drop as mission rewards with `rollMilitaryQuality`.
- Balance: duffel/canvas/tactical/assault/named grant 13/18/26/34/39–47 cells,
  +7/13/23/33/46–65 kg and 13/20/26/33/39–52% load-penalty reduction. Names:
  «Струна», «Платон», «Гиви», «Моторолла», «Зубр».
- Art: `art_extraction/26-backpack-atlas.md` cuts `import/atlas_backpacks.png`
  (4×4, 9 used panels, 3 reserve) into `client/assets/icons/equipment/`.
  Thread/rope icons come from `art_extraction/30-textile-profession-icons.md`
  (`import/atlas_textile_professions.png`, 4×2: thread, rope, stalker, trader,
  scavenger). Cut with `--figure-h 27` and check with `--edge-min 2
  --height-jitter 20`; `--figure-h 28` pushes the margin to 1–2 px because the
  source figures are width-limited. `thread`/`rope` land in `icons/loot/`
  (paths in `items.json` unchanged), the three professions in
  `icons/professions/`, and `client/js/profession-icons.js` now maps all seven
  professions while keeping the emoji fallbacks. The dark `stalker` pair needs
  one extra step after every re-cut: `icon_rim.py --alpha 140
  client/assets/icons/professions/stalker.png` grows the silhouette by 1 px of
  light outline, otherwise the binoculars disappear at 16 px in the nearby rail.
- Test characters use `gm_backpack` (999 cells, service item) because the seed
  gives them the whole catalogue; a normal duffel would block every new pickup.
- Tests: `tests/v023-backpacks.test.ts` covers the chain, cells, pockets,
  quality and unequip guard. Existing `stage4b`, `v04-character-create`,
  `stage-c5`, `stage-c6a/c6c` expectations were updated for the fourth starter
  row and the new recipe counts.

## v0.26 workshop overhaul

- Recipe learning moved out of the NPC dialog into the workshop: `data/training.json` (`offers`) is one city-independent catalog shown on the third workbench tab (`Обучение`) in every workshop location. `POST /api/craft/train` replaces `POST /api/npc/:id/train`; `NpcSchema` has no `training` field any more.
- Nothing is `starter`: a new character knows zero recipes. The tutorial hands them out: `workshop_basics` grants thread, rope, bandage, medkit, leather jacket, the three basic ammo types and the duffel bag; the psi profession quest `psi_awakening` grants both psi-kit recipes on turn-in; `workshop_backpack` grants the canvas pack + duffel; `workshop_weapon`/`workshop_armor` grant the picked recipes on accept.
- Branching quests: `quests[].choice` (`nameKey`, `descriptionKey`, `options[]`) plus `startRecipes` and `rewards.recipes`. An option may set `objectiveTargetId` + `objectiveDescriptionKey`; `resolvedObjectives()` overrides the first `fetch` objective, so "craft the weapon you chose" tracks the real item. The pick is stored in `character_quests.choice_id` (explicit `openDb()` migration) and every hook (`progressByObjective`) resolves through it. `POST /api/quests/start` takes `{ questId, choiceId }` and returns `choice_required` / `invalid_choice`.
- The four single-weapon `workshop_*` quests are gone; `workshop_weapon` (choice of four) replaces them, `workshop_armor` is new (light «Пугало» / medium «Бродяга» / heavy «Скраппер», five recipes each, objective = the chosen coat), and `workshop_backpack` now requires level 2 and follows `workshop_basics`.
- `craft_bandage` (1 thread → 1 bandage) closes the cloth chain; without it the taught "bandage" recipe did not exist.
- Cities are complete service hubs: `services` in `GET /api/world` now reports `hospital` and `arena` for every `type: 'city'` location, and the Arena (`POST /api/battle/start` with one `pipe_rat`) accepts any city instead of only Zarya. The client shows the arena button in every city. The caravan stop is the one non-city trade post with `crafting: true` and `bank: true`; `GET /api/location/:id` now returns `crafting`/`bank` so the client does not have to guess from `type`.
- Client: the workbench has three tabs (`craft`/`upgrades`/`training`); the quest card renders the branching options with their "why this one" text, shows the recipes granted on accept and sends `choiceId` when taking the quest.
- Tests: `tests/v026-workshop.test.ts` (no starter recipes, basics grant without psi kits, branch validation, objective override, armor class pick, psi kits from the psi quest, shared training catalog, training location gate, city services, caravan-stop bank, arena in another city).

## v0.27 recipe and item sources

- Every recipe now has a learning source, and every weapon/backpack/consumable has an acquisition source. `tests/v027-content-sources.test.ts` pins both invariants over the real data files, so dead content fails in CI.
- The seven backpack recipes that had no source (`craft_tactical_backpack`, `craft_assault_backpack`, `craft_hero_pack_struna/platon/givi/motorola/zubr`) are taught in the workshop training catalog (550–2000 tags). The training catalog is now 78 offers.
- Four legacy non-faction guns (`sawnoff`, `sniper_rifle`, `machine_gun`, `minigun`) are stocked on the common counter of every shop, so a neutral character has a gun line without faction reputation. They obey the normal L3–8 assortment rotation.
- Orphan medical goods `big_medkit` and `stimulant` are stocked in every shop.
- `psi_kit_perfect` gets `craft_psi_kit_perfect` (L18: 2 refined kits + 2 rare crystals + electronics), granted by `psi_awakening` together with the other two kits.
- Recipe scrolls (armour tiers 5–8) are drop-only; v0.28 reworked the pool to mob-level proximity and added ordinary-mob drops (see the v0.28 section). Any new `type: "recipe"` item joins that pool automatically.

## v0.36 real launchers, scroll icons and exit arrows

- **Real launchers.** The five invented models (`rpg_light`, `rpg_standard`, `rpg_heavy`, `rocket_lance`, `siege_launcher`) are removed from items/recipes/shops/i18n. In their place: 32 real models, eight per faction, tiers 1–8 — USSR/RF `rpg2 rpg7 rpg18 rpg22 rpg26 rpg29 rpg30 rpg32`, USA `m9a1 m20 m72 m67 m202 smaw javelin m3maaws`, Europe `cgm1 pf44 armbrust lracf1 apilas pf3 eryx nlaw`, China `type56_rpg type69_rpg type65_rr pf89 pf98 hj73 hj8 hj12`. All are `weaponCategory: heavy`, `ammoType: heavy`, `charges` 2–3, AP 15, gates 6/8/10/12/14/16/19/22.
- Tier 1–2 sit in the owning faction shop (`zarya`/`soviet_base`, `pepel`, `rusty_key`, `caravan`); the v0.31 NPC seed zeroes tier 2, so tier-2 launchers also get a workshop recipe (`craft_rpg7`, `craft_m20`, `craft_pf44`, `craft_type69_rpg`, training price 400). Tiers 3–8 are one-use front-token blueprints generated by `scripts/add-faction-blueprints.py` (24 new offers; total 155).
- `scripts/add-real-launchers.py` is the idempotent source: removes the five fictional rows and their two scrolls, adds the 32 items with RU/EN names/descriptions, shop stock, tier-2 recipes/training offers. `scripts/add-faction-blueprints.py` must run after it.
- **Art.** Four sheets `import/atlas_launchers_{ussr,usa,europe,china}.png` (2048²); actual grids USSR/Europe/China 4×3, USA 3×3. Figures came 4–6.5:1 and left-facing: cut with `cut-grid` + `despill`, `thicken_icons.py --max-aspect 1.6`, then mirrored to face right. Details and prompts: `art_extraction/33-real-launchers.md`.
- **`gauss_magnum`** is now a real item (tier 6, gate 16, sniper, 46–66 damage) with the fifth Gauss icon; shop row + workshop recipe.
- **Scroll icons.** Superseded in v0.74: each of the 278 `type: "recipe"` items is a 96×96 squared-notebook page with a ballpoint-pen sketch of the output item (`/assets/icons/loot/scroll_<outputId>.png`, unique per scroll). `scripts/gen-notebook-blueprints.py` builds the pages, the transparent sketches and the paper tile; `scripts/add-recipe-icons.py` only rewrites `iconImage`. The four shared parchment icons are gone. `tests/v04-assets.test.ts` exempts recipe items from the per-id filename rule; `tests/v074-notebook-blueprints.test.ts` pins per-output uniqueness and the sketch/paper contract.
- **Exit arrows.** `client/assets/icons/ui/exit_{n,ne,e,se,s,sw,w,nw}.png` (48×48, cut 4×3 from `import/atlas_location_exit_arrows.png`) replace the text `↑ ↗ →` in `location.js`. Each `.scene-exit-<DIR>` has a `background-image`; keep the `aria-label`/`data-tooltip`.
- **Caravan icon.** `client/assets/icons/ui/service_caravan.png` regenerated (26×21 inside 32×32), no Qwen watermark. Prompt/cut: `art_extraction/34-recipe-scrolls-and-caravan.md`.
- Tests: `tests/v036-real-launchers.test.ts` (roster, gates, icons, shop/blueprint split, `gauss_magnum`), `v029` narrowed to Gauss/energy, `v028` heavy floor now 6, `v05-*` 44 weapons per faction, counts in `stage-c5`/`stage-c6c`/`v03-craft-jobs`/`v026`/`v06-armor-sets`.
- Open debt: launchers still use `ammo_heavy` (machine-gun rounds); a dedicated `ammo_rocket` type and icon are not implemented.

## v0.35 high-level road patrols

- `scalePatrolMob(mob, level)` (in `server/game/entities/faction.ts`) scales the code-level patrol definitions: HP by `(level/base)^1.15`, stats linearly, damage by `^0.9`, penetration `+1.5` per level above the base (capped 90), army-tag loot scales with the level. `getPatrolMob(id, level?)` returns the scaled clone; a lower level never downgrades a patrol and the level is clamped to 22.
- `POST /api/faction/attack` derives the patrol level from the character's current location band (`min(22, levelRange[1])`) and stores it in `battle.context.patrolLevel`. `service.ts` rebuilds the patrol definitions at that level for both `mobsForEngine` and `syncAfterBattle`, so the scaled damage/HP survives every action and the loot sync — do not rely on the base `getPatrolMobs()` there.
- Deep zones send free stalkers: `rollRoadEncounter(rng, heat, location)` returns a `stalker_patrol` encounter with 35% probability when `location.levelRange[1] >= 13`. The pseudo-NPC is `free_stalkers` (guild): attacking it costs no territorial reputation, but the fight and loot are normal. `findRoadEncounterNpc('stalker_patrol')` returns the guild entry; `stalker_patrol` lives in `PATROL_MOBS` with `ai: skirmisher`.
- Tests: `tests/v035-high-level-patrols.test.ts` (scaling/clamp, stalker vs faction pick, pseudo-NPC lookup, battle context and participant level).

## v0.34 market depth, contracts and advanced agents

- **Lots.** `shop_lots` (schema + `server/db/shop-lot-repo.ts`) holds every player/AI-supplied unit with its own price; NPC stock stays in `shop_state`. `buyItem` merges lots and NPC stock and buys the **cheapest unit first** (requirements still go through `canBuy`). The catalog shows `price` = min(NPC, best lot), `stock` = NPC + lots, `lotQty`/`lotSellers`; `GET /api/shop/:shopId/lots?itemId=` returns every lot for the "show all lots" expansion. Selling creates a lot priced at the shop's resale price (`insertLot`), never a `shop_state` row.
- **Buy contracts.** `shop_buy_orders` stores standing orders (`buyer_character_id` or `buyer_agent_id`, `qty`, `remaining`, `price`). `POST /api/shop/:shopId/orders { itemId, qty, price }` charges the buyer immediately, `DELETE /api/shop/:shopId/orders/:orderId` refunds the remainder. `sellItem` fills the best order (highest price, never the seller's own) and pays the seller the contract price; a character buyer receives the row in their own context via `runWithCharacter`, an AI buyer is abstract. Only when no order matches does the goods become a lot.
- **AI market use.** Advanced producers (level ≥ 10) post resource contracts at 1.5× base price (`postAgentOrder`, `agent_order` feed event); all producers fill standing orders before shelving. The bot market is tier-capped at 4 so high-tier gear stays player/loot-driven.
- **Advanced agents.** `ADVANCED_LEVEL = 10`; `GET /api/location/:id` marks them `advanced` for the trade gate. In the nearby panel every simulated player (`isAgent`) is red at any level, human characters (self and LAN) are green, and static NPCs are grey; the panel re-polls `GET /api/location/:id` every 10 s so newcomers appear without a screen change. `GET /api/agents/:id/trade` / `POST /api/agents/:id/trade/buy` sell four deterministic items at **double** the base price. A killer that defeats the player is credited with half the value of the lost resources (the player already loses stacks through `loseResourcesOnDeath`). At `AGENT_LEVEL_CAP = 20` the agent is wiped to level 1/tier 1/zero wealth (`agent_wipe` feed event).
- **Shop UI.** One-use blueprints get their own «Чертежи (1 прогон)» section in the buy tab (they are ordinary sellable items in the sell tab), lots expand inline, and the buy tab carries a «Контракты на покупку» form plus the open-order list with cancel for own orders.
- Tests: `tests/v034-market.test.ts` (cheapest-lot order, lots endpoint, contract charge/fill/refund, AI order posting and filling, advanced trade, level-cap wipe).

## v0.33 simulated players (world agents)

- `world_agents` (schema + `server/db/agent-repo.ts`) holds 16 persistent bots seeded once by `ensureAgents`: 6 producers, 5 miners, 5 killers, levels from their home city band, `gearTier = ceil(level/3)`. Unlike `location_actors` they are world entities with memory (level, wealth, hp, heat-driven aggression) and are not regenerated per character.
- `server/game/world/agents.ts` runs a lazy tick (`ensureAgentTick`, 60 s) called from `GET /api/world`, `GET /api/location/:id` and `GET /api/feed`. The tick uses a **private mulberry32 PRNG** (`tickRng(now)`), not `Math.random`: sharing the battle RNG made travel/encounter tests non-deterministic. Do not call the tick from `/api/travel`.
- Actions: producers restock the home shop (v0.34: a priced `shop_lots` row or a standing buy order, 8% per tick, tier capped at 4 so bots never undercut high-tier crafting); miners fight a local spawn mob; killers fight another agent or a mob; every agent may move along a road (20%). Power is `level*10 + gearTier*8 + killer 12`, fights are a single roll, the loser loses HP and can die (1–6 h respawn, −1 level, −1 tier, half wealth).
- Battle integration: `getAgentMobs` is merged into `mobsForEngine` and `syncAfterBattle` so the engine resolves `agent_<id>` by refId; `markAgentsDeadForBattle` kills the world entity after a real victory and writes `agent_death`. `POST /api/agents/:id/attack` starts a normal battle in the character's location; `agent.factionId` sets `context.factionVictimId`, so patrol reputation/front-token settlement applies.
- Hostility: `rollAgentAmbush` (35%) fires on travel when a killer of a faction with reputation < −20 stands at the destination; the travel reply carries `battle` + `agentAmbush` and the client opens the battle map.
- Client: `GET /api/location/:id` returns `agents[]` merged into the nearby panel with an `ИИ` badge and the normal attack confirmation; the chronicle renders `agent_move`/`agent_sale`/`agent_kill`/`agent_death`/`agent_respawn`/`agent_levelup`.
- Tests: `tests/v033-agents.test.ts` (seeding, tick interval, producer supply, level sync, death/respawn, mob shape, API battle, hostile ambush).

## v0.32 faction blueprints for front tokens

- `data/faction-blueprints.json` (155 offers: 131 firearms + 24 launchers) is the only way to obtain a faction weapon above tier 2: one scroll + one recipe per weapon, sold at the faction base for front tokens. `server/schemas/faction-blueprints.ts` validates the file; `server/schemas/loader.ts` cross-checks the faction, the scroll (`type: "recipe"` + matching `recipeId`), the recipe output and the weapon's faction tag/tier.
- Prices are tier-based: tokens `3/5/8/12/18/25` and reputation gates `0/10/20/35/50/70` for tiers 3–8. Tier 1–2 faction guns stay on the normal shop counter (starter pistol is free at rep 0).
- `scripts/add-faction-blueprints.py` generates the offers, recipes, scrolls and RU/EN keys. It sizes recipe inputs from `price * 0.08` so `v06-craft-arbitrage` stays green (worst slack 8); recipe gates equal the weapon character gate, and the scroll copies that gate.
- `POST /api/faction/blueprints/buy { itemId }` requires standing at the faction base (`not_at_base`), the reputation gate (`reputation`), the tokens (`front_tokens`) and inventory space (`inventory_full`/`needs_backpack`). `GET /api/faction` returns `blueprints[]` with `canBuy`/`reason`, `ownedTokens` and `standing`; the faction screen shows tokens, heat and a «Чертежи фронта» section.
- The scroll is consumed by `craft()` like every one-use recipe, so a blueprint is a single craft. Do not convert these to permanent recipes — that would remove the token sink.
- Tests: `tests/v032-faction-blueprints.test.ts` (coverage of every tier-3+ faction weapon, scroll/recipe/weapon pairing, monotonic prices, base/token/reputation gates, purchase flow).

## v0.31 player supply, front tokens, heat and mission bands

- **Shop supply split.** `shop_state` gained `player_stock`, `seller_id`, `seller_name` (explicit `openDb()` migrations). `restockIfNeeded` tops up only the NPC part (`stock = baseQty + player_stock`), so player supply is permanent. `applyAssortment` no longer rotates tiers: any weapon/armor/backpack above tier 1 is zeroed on the NPC side and survives only as player stock. `sellItem` creates a row even for items the shop never stocked (previously that loot vanished), and `buyItem` spends the player part first.
- **Provenance in the catalog.** `GET /api/shop/:id` items carry `source: 'shop' | 'player'`, `playerStock` and `sellerName`; the client prints «Со склада магазина» / «Продано: <имя>». Do not drop those fields — the sell/buy tabs use them to explain where gear came from.
- **Front tokens** (`server/game/entities/faction-front.ts`, table `character_front_tokens`): a won patrol kill pays one token to every faction whose `contract.targetFactionId` is the victim. They are the only currency for faction one-shot blueprints above tier 2 (v0.32).
- **Heat** (table `character_faction_heat`): +1 per won patrol kill, −1 per game day (`GAME_DAY_MS = 15 min`, the restock window), applied lazily on read. `rollRoadEncounter(rng, heat)` raises the encounter chance (cap 65%) and weights the faction pick; the attack route builds `heatPackSize(heat)` patrol members (1/2/3/4 at 0/3/6/10). `GET /api/faction` returns `frontTokens` and `heat`.
- **Mission bands** (`data/missions.json` v1.2): 12 existing missions rebalanced into 1–3 / 4–6 / 7–12 / 13–22 bands with matching mobs, fees and payouts, plus six profession starter missions (engineer, medic, mercenary, scavenger, stalker, trader) with one room each. `tests/v030-mission-bands.test.ts` pins the bands and the profession starters.
- **AI players** are designed but not implemented: `docs/ai-players.md` (persistent agents, producer/miner/killer archetypes, lazy tick, simulated battles, shop supply with caps, feed events, heat-driven aggression).
- Tests: `tests/v031-front-heat.test.ts` (token payee, spend guard, heat growth/decay, pack size, encounter chance and weighting).

## v0.28 equipment stretch (8 tiers over 22 levels)

- Two numbers that used to be equal are now separate: `item.level` is the **tier** (1–8: offer/caravan pools, armour-set drops; the NPC counter seeds tier 1 only since v0.31) and `item.requirements.level` is the **character level** needed to wear the item. `canEquip` already enforced the latter, so no new schema field was needed.
- Armour is class-staggered: tier 1 is wearable at 1 for all three classes; tier `t` (≥2) is light `3t-4`, medium `3t-3`, heavy `3t-2` — tier 8 = 20/21/22. The 39 imported sets (195 items) were folded into tiers 6–8 as alternative models (`9–12 → 6`, `13–16 → 7`, `17–21 → 8`), so every tier 6–8 class has 5–6 sets to choose from instead of 1.
- Weapons use a per-category ladder instead of one shared curve: light `1,2,3,3,4,5,5,6`; medium `1,4,7,10,13,16,19,22`; heavy `6,8,10,12,14,16,19,22`; sniper `4,6,9,11,14,16,19,22`; energy `6,8,11,13,15,17,20,22`; melee `1,4,7,10,13,16,19,22`; flare `3,5,7,9,11,13,15,17`. Improvised prehistoric weapons are exempt (`requirements.level = 1`) because the tutorial quest hands their recipes out at level 1.
- Armour-set and weapon recipes now carry the same character gate as their output, so "craft it" and "wear it" unlock together. Recipe scrolls copy the recipe gate (the drop pool sorts by it).
- `scripts/retier-equipment.py` is the transform: it folds imported levels, writes the class/category gates into `requirements.level`, and re-levels recipes and scrolls. It is idempotent for tiers 1–8.
- Drop rework: `rollRecipeDrops` now lets **any** defeated enemy drop a scroll — boss 30%, golden 20%, ordinary 3% — and the pool is scrolls within ±3 character levels of the mob (previously only the 5–8 band, so a level-15 scroll could never drop). Bosses/golden still roll finished armour pieces with quality.
- `isEventOnlyItem` is `item.level >= 7`; `isVisibleBaseItem` maps the city band to tiers. Caravan escorts scale by tier (3/5/7/8).
- The energy branch ships one model per high tier (`plasma_pistol` + imported), so the 6–16 character range only gets filled by the art order in `art_extraction/32-high-level-weapons.md` (Gauss, RPG/heavy, energy/plasma).
- Tests: `tests/v028-level-stretch.test.ts` (gate table, imported fold, ladder bounds, recipe/scroll gates, event tier, city tier bands).

## Art 32 (Gauss and energy branches) + workshop recipe grouping

- v0.36 split the old order: the five fictional rocket launchers are gone (see the v0.36 section and `art_extraction/33-real-launchers.md`). Two sheets remain: `import/atlas_gauss.png` (5 panels: scout, rifle, marksman, **magnum**, annihilator) and `import/atlas_energy_plasma.png` (8 panels). `atlas_gauss_heavy.png` is retired; `import/atlas_gauss.png` is cut 4×4 with five names.
- Both sheets still come back 2.2–2.8:1, so `art_extraction/tools/thicken_icons.py --max-aspect 1.6` remains mandatory (26×9…26×13 → 26×16). Every shipped firearm icon is 1.3–1.7:1. This is a deliberate distortion: the next order must ask for 1.6:1, not 2:1. `tests/v029-gauss-energy.test.ts` fails if any icon is thinner than 12 px.
- Data: `scripts/add-gauss-energy-weapons.py` (idempotent) now adds **13** weapons (8 energy + 5 Gauss), 3 tier-7/8 scroll+recipe pairs, RU/EN keys and shop placement. `gauss_magnum` (tier 6, gate 16) is added by `scripts/add-real-launchers.py` with a `rusty_key` stock row and a workshop recipe, because v0.31 zeroes NPC stock above tier 1. Recipe inputs keep `vendorSellValue(output) <= Σ input.price·qty`.
- Gates follow the ladders: energy 8/11/13/15/17/20/22, sniper 9/11/14/16/22.
- Counts: `stage-c5` 840 items, `v06-armor-sets`/`v028` 218 recipe scrolls, `v03-craft-jobs`/`v026` 84 training offers, `stage-c6c` 327 recipes.
- Workshop crafting screen: recipes are grouped into per-tier sections (`Уровень N` + the character gate, `19–20` when a section mixes gates) instead of one flat list, and set armour cards carry a light/medium/heavy chip (`.craft-summary-class`, `.craft-output-class`). Grouping comes from `levelGroups()` + `buildLevelGroup()`; the `Броня` filter keeps its set grouping. i18n: `ui.craft.level_group`, `ui.craft.level_group_any`, `ui.craft.req_level_range`.

## Art 30/31 (icons for professions, workshop background and tabs)

- `art_extraction/30-textile-profession-icons.md` replaced the procedural thread/rope icons and added `stalker`/`trader`/`scavenger`. `client/js/profession-icons.js` maps all seven professions; emoji fallbacks stay. `stalker` needs `art_extraction/tools/icon_rim.py --alpha 140` after every re-cut (dark binoculars vanish at 16 px). `tests/client-profession-icons.test.js` pins the seven 32×32 PNGs and both textile items.
- `art_extraction/31-workshop-and-tabs.md` supplies `client/assets/craft/workshop_bg.png` (1920×1080, no alpha) and `client/assets/icons/ui/craft_tab_{craft,upgrades,training}.png` (32×32). The source background carried a baked Qwen logo over the drill base; `art_extraction/tools/clean_watermark.py` masks the grey corner pixels (`--box`, `--mask-preview`) and diffusion-fills them, so never ship `import/workshop_interior.png` without that step. `import/` keeps the untouched original.
- CSS traps on `.craft-screen::before`: `background-size: cover` on a ~10 000 px tall container shows one blurred crop, so the layer uses `background-attachment: fixed`; the art is dark, so it needs `opacity: 0.42` + `filter: brightness(1.25)` (0.3 is invisible, full brightness kills card contrast).
- The training tab renders into `craft-recipes craft-training-list` (one column). Its five-column row needs ~530 px; inside the default two-column grid the title collapsed to 0 px and the button left the row border.
- Tests: `tests/client-workshop-art.test.js` pins the background size/colour type, the three icons and the CSS layer; `tests/client-screens.test.js` pins the tab icon paths and the single-column training list.

## v0.24 desktop UI shell

- The game title banner is gone. The topbar only exists on auth/select for the
  RU/EN buttons; `body[data-screen]` in `main.js` controls it. Feed, characters,
  logout and music live in `.game-nav-actions` inside `#game-nav`.
- `body` min-width is 1024px; `.screen` has no top padding, the nav has no
  bottom border/margin, and `#screen-root` has no top margin. The location
  root also drops its 24px inset so the scene starts directly under the nav.
- Location: the title is overlaid inside `.location-scene`; only the foreign-
  location route button remains there (map/character live in the game nav).
  The scene is `min(100%, calc(48vh * 2048/816))` and centered;
  `.location-actions` is an auto-fit grid (2–4 columns) with a compact one-line
  HP + money status; description/NPC/connections follow below.
  At `max-height: 640px` the scene and actions sit in two columns. Do not put
  the description back above the actions: it pushes the commands off a laptop.
- Battle: `max-height: 1180px` switches to compact mode. The map is 840px
  (1100px at ≥1600 wide), the roster starts collapsed and is hidden at ≤800px,
  the quickbar/WS status/mute are hidden at ≤760px, and command groups become
  one row each. On `max-width: 1100px` the title is hidden and the HUD keeps a
  truncated weapon line because the weapon card stacks below the field.
- The right rail is hidden below 1280px. `ui-textures.css` loads after
  `battle.css`, so battle panel border overrides need
  `body:has(.battle-screen) ...` specificity.
- Tests: `tests/client-battle-attack-ux.test.js` pins the short-viewport
  collapsed roster and the toggle.

## v0.37 character gear screen

- `character.js` has two tabs: overview / equipment. The skills tab was removed
  when the skill summary moved into the equipment tab's right column. The
  equipment tab contains `.char-gear-stage` with `.char-equipment` (paper doll
  plus side column) above `.char-inventory` (item grid). Do not reintroduce a
  third tab: the player must see gear, zone protection and skills together.
- The doll is a compact two-column slot stack around a 220px figure. Grid:
  `head | figure | backpack`, `army_tag | figure | torso`,
  `jacket | figure | weapon`, `legs | figure | boots`; the backpack is above the
  torso and the army-tag currency slot is between head and jacket. Slots are
  104×104px (v0.39: 8 px texture border leaves 88 px of art), gap 2px, no labels
  and no item captions: the art fills the slot.
  Item name/stats stay in the DOM for accessibility/tests but are visually
  clipped because the hover tooltip owns that information.
- The character name is a caption above the figure (`char-doll-caption-name`),
  with level and HP/max on the next line. The old one-line `char-sheet-head`
  (name/level/HP/money/location) was removed; money is shown by the army-tag slot
  and location by the right rail.
- The right column `.char-gear-side` holds "Защита по зонам" plus a two-column
  `.char-skills` summary. The skills block uses the plain 1px border/background
  of the totals panel, not the 16px panel texture. The old floating weapon
  preview next to the hand is gone; the weapon slot is the only weapon
  affordance and the character sprite already holds the art in its idle frame.
- `.char-gear-stage` is capped at 1180px and centered; both `.char-equipment`
  and `.char-inventory` are 1040px, and the detail column is 280px. The
  character-sheet top margin/padding is zero so the tabs sit directly under the
  nav. Do not restore the 19mm gap or make the inventory narrower than the doll.
- `.inv-grid` is a fixed 92px icon grid (`repeat(auto-fill, 92px)`, 68px icons);
  v0.39 raised it from 66/44 along with the icon canvas. Do not reintroduce the
  old fixed-width rows. Cards carry `data-item-tooltip`; `bindInventoryTooltips`
  uses the shared tooltip manager. The item name is clipped visually (not removed
  from the DOM) so the grid stays icon-first; do not switch back to labelled
  cards or drop the tooltip attribute. The "Инвентарь" heading and its panel
  padding are intentionally removed.
- Tooltips are centralized in `client/js/tooltip.js`: native `[title]`, stat
  rows and inventory cards all schedule/hide the same `.game-tooltip` node.
  `scheduleGameTooltip` replaces the previous target and `hideGameTooltip(target)`
  ignores a late mouseout from the old card. Do not reintroduce per-list tooltip
  elements; that was the fast-sweep “stuck tooltip” bug.
- `item-filters.js` checks the `launcher` tag before the generic `weapon` type,
  so the 32 RPGs have their own «Гранатомёты» filter (`ui.filter.launcher`).
  Keep that order: checking `type` first buries them among all firearms.
- The `preview` / `preview123` account (`Тест-Гранатомёты`, level 22, every
  current weapon and armor piece) exists for human art checks. The seed now
  deletes inventory rows whose item id no longer exists, so removed content
  (e.g. the v0.43 `tz_*` line) cannot leave broken backpack entries.
  `server/scripts/seed-preview-character.ts`
  keeps a launcher equipped (RPG-32 unless another launcher is already held);
  the six `tester` characters stay level 10 and are pinned by
  `tests/v05-test-seed.test.ts`.
- Tests: `tests/client-screens.test.js` pins the three tabs, the merged gear
  tab, the large icon frames and the inventory hover tooltip.

## v0.39 equipment icons at 96×96

- Every `client/assets/icons/equipment/*.png` is 96×96 RGBA (596 files, ~5.9 MB).
  The gear screen paints them into an 88 px doll slot and a 68 px inventory
  icon, so it is a downscale; do not re-add 32 px icons there — the guard
  `tests/v04-assets.test.ts` fails on any other canvas.
- Loot icons are mixed on purpose: 17 are true 96 px re-cuts (ammo classes,
  `ammo_flare`, `ammo_energy`, `ammo_ap`, `ammo_rocket`, `large_medkit`,
  `super_stimpack`, `universal_antidote`, `combat_stim`, `electronics`,
  `chemicals`, `rare_crystal`, `energy_cell`, `thread`, `rope`) and the rest
  stay at 32 px because their sheets (`atlas_loot`, doc 05 §2;
  `resource_icons_v0.3.0.png`) are gone from `import/`. `ammo_rocket` is the
  rocket round from `atlas_throwing_weapons.png` panel 5:2 — the old file was a
  placeholder arrow.
- `scripts/recut-item-icons.py` is the only source of those two directories
  (destination is picked by whether `<name>.png` already lives in `loot/`). It
  re-cuts the sheets still in `import/` (four faction firearm sheets,
  `atlas_energy_plasma`, `atlas_gauss_heavy`, `atlas_flare_guns`,
  `atlas_throwing_weapons`, `game_item_icons_2048x2560`, `atlas_ammo_classes`,
  `atlas_textile_professions` = 188 real re-cuts) and upscales 32 → 96
  (Lanczos + unsharp) for the equipment whose sheet is gone (434 icons: armour,
  launchers, `gauss_magnum`, legacy and prehistoric guns, backpacks). The pass
  is idempotent; `--report` prints sizes for both directories.
- **Armour, launchers, Gauss, backpacks, prehistoric weapons and resources are
  true 96 px re-cuts on the work PC** (09–10.12.2026):
  `import/armor_l1..l8_v0.3.0.png`, `atlas_launchers_*`, `atlas_gauss.png`,
  `atlas_backpacks.png`, `prehistoric_weapons_icons_v0.3.0.png`,
  `resource_icons_v0.3.0.png` are present here even though the home PC had
  deleted some of them. `--only recut` re-cut 171 icons; all 422 equipment
  icons are 96×96. Recipe scroll art is generated by
  `scripts/gen-notebook-blueprints.py` and is not part of
  `recut-item-icons.py`. Current loot icons: 327 at 96×96 (including the 278
  notebook scroll pages) and 10 at 32×32 (`army_tag_stack`, `bolt_pile`,
  `bone_fragment`, `broken_gear`, `filter_cartridge`, `old_coin_stack`,
  `rag_bundle`, `rat_skull`, `spore_sac`, `water_flask`). Do not call those 10
  "re-cut".
- Gauss/energy stay on `art_extraction/tools/thicken_icons.py --max-aspect 1.6`;
  the tool now takes the canvas from the input file (32 or 96), so it needs no
  `--canvas` flag.
- CSS: `.char-doll-slot` 104 px, `.inv-grid` 92 px, `.inv-item .inv-item-icon`
  68 px, the army-tag slot 64 px (it is a 32 px loot icon). Equipment icons paint
  with `image-rendering: auto` — the art is painted, not pixel art; player
  sprites, UI icons, portraits and profession icons stay `pixelated`.
- Tests: `tests/client-gear-icons.test.js` pins the canvas, the CSS numbers and
  the rendering mode; `v04-assets`, `v029` and `v036` moved their size and
  figure-thickness floors to 96 px.

## v0.38 variant sources, prices and drops (2026-12-10)

- `scripts/complete-variant-sources.py` finishes the 234 generated `tz_l*`
  variants: armour prices follow the base set's same-slot price, weapon prices
  follow the base category/tier median scaled by damage ratio, both with the
  same 0–8% within-tier premium as the armour normalization. Every variant gets
  a `craft_<id>` recipe modelled on the base recipe (inputs topped up when the
  vendor-output <= input-value guard would fail) and a one-use
  `recipe_<id>` scroll with the same character gate. Existing
  `rollRecipeDrops` then drops the scrolls (boss/golden/ordinary) and
  `rollWeaponDrops` adds a 50% boss/golden direct weapon drop within the tier
  band. Pipeline: generate → retier → normalize → complete sources.
- Counts: 1074 items (840 + 234 scrolls), 561 recipes (327 + 234), 452 recipe
  scrolls (218 + 234), 6126 i18n keys per language. Tests pin the counts and
  `tests/v038-armor-audit.test.ts` checks every variant has a recipe, a scroll,
  matching gates, i18n keys and a tier price.

## v0.38 weapon and armor audit (2026-12-10)

- Armor skill is level-scaled, not absolute: `skillArmorBonus` /
  `armorBonusPerLevel` (1.5 per character level at a full cap) gives +2 at level
  1, +15 at level 10 and +33 at level 22. `getSkillFlatBonus` stays for medicine
  only. Do not restore `value * bonusPerPoint` for armor: at skill 100 a
  level-10 character used to add +50 armor to a 19-armor starter vest, which
  made level-1 weapons look useless.
- `armorAbsorb` must receive `weapon.requirements.level` (character gate,
  1-22), not `item.level` (tier, 1-8). `weaponArmorLevel()` in `engine.ts`
  converts; the TZ term `20 × level − 80` is calibrated for character levels.
  Passing the tier made every tier-6+ weapon hit the 65% mitigation cap against
  imported armor (e.g. 223 → 65% instead of 46.9% at gate 16).
- Two imported TZ pistols had normal-pistol gates with late-game stats
  (`tz_l15_praetorian_lw_7` req 5, `tz_l20_wasp` req 6). They are now 19/22 via
  `WEAPON_GATE_OVERRIDES` in `scripts/retier-equipment.py`; re-running the
  re-tier script keeps them late.
- `tz_*` is a misleading name: these 234 items are **generated high-level
  variants**, not wholesale TZ imports. `scripts/generate-high-level-content.py`
  scaled the game's own tier-8 templates (`phantom`/`prototype`/`colossus`) for
  levels 9-21 (armor `1 + (level-8) × 0.14/0.16/0.18`, icons cloned from the
  templates) and took only weapon names/base damage from `design.xml`. The base
  24 sets (8 levels × 3 classes) are the generated doc-18 art; the 39 `tz_l*`
  sets were the "next level" sets kept as variants. After the 22-level stretch
  and re-tier they landed in tiers 6-8; `scripts/normalize-variant-armor.py`
  now rescales their **armour** to the base set of the same tier/class plus a
  2%-per-former-level premium (max +8%), so `tz_l21_agony` is 204 torso next to
  `colossus` 189, not 631. Weapon stats were not normalized. The variants are
  still mostly dead content: shops list them with `qty: 0`, tier 6 has no
  recipe/loot/mission/blueprint source, and only tier 7-8 can appear as
  offers/caravans. The open issue is a source pass, not armour numbers.

## v0.37 battle projectiles and impacts

- `client/js/battle/weapon-effects.js` is the single weapon→effect mapping
  (`bullet`, `shotgun`, `sniper`, `gauss`, `laser`, `plasma`, `flare`, `rocket`,
  `grenade`, `melee`). Each profile owns duration, arc, colour and `explosive`.
  Add a new family there, not as an if-chain in `battle-map.js`.
- `hex-render.js` owns a separate `.battle-fx-layer` SVG. Do not append tracers
  or scorch to the map SVG: `draw()` calls `svg.replaceChildren()` on every WS
  update and would erase a projectile in flight.
  `tracer(from, to, kind, { explode })` returns the flight duration;
  `impact(hex, kind)` adds a persistent ground mark; `blast(center, radius,
  kind)` draws the one-hex area, ring and soot.
- `client/js/battle/vfx-sprites.js` maps `import/VFX-atlas.png` to painted
  projectile frames: `rocket`, `laser`, `plasma`, and `gauss` (railgun row).
  The cut files are `client/assets/fx/projectiles/*.png` (192×96, transparent).
  `hex-render` uses `<image>` for those kinds and keeps the procedural flight,
  impact and blast; bullets, thrown grenades, flares and melee stay procedural.
  Re-cut with `scripts/cut-vfx-atlas.py`; the script fills the Qwen watermark
  strip below the last railgun frame. Details: `art_extraction/36-vfx-projectile-atlas.md`.
- The client reads `meta.shot`, `meta.throw`, `meta.flare` and
  `meta.blast { center, radius, kind }` from the battle log. Never infer an
  explosion by matching translated log text.
- Server: a rocket is a weapon with the `launcher` or `rocket` tag, not merely
  `weaponCategory: heavy` (machine guns are heavy). A direct hit keeps normal
  shot damage and `applyRocketBlast` damages the surrounding radius
  (`specialWeapons.rocketBlast`, default radius 1 / neighbour 0.5). A ground
  shot includes the centre; a miss deals no blast damage but still gets a
  projectile and impact mark. Grenades/flares write `meta.blast` too.
- v0.52: the same blast runs in `runEnemyTurn`. A mob participant whose
  `equipment.weaponId` resolves (via `findWeapon`) to a launcher fires one
  blast per shoot action, centred on the last hit hex, with the direct target
  skipped. Data-only mobs have `weaponId: null` and stay single-target;
  generated actors and patrols carry real weapons, so they do blast.
- All 32 launchers have `charges: 1` and `burst: 1`: one rocket per magazine,
  then the normal reload. `scripts/add-real-launchers.py` keeps that in sync.
- Launchers use dedicated `ammo_rocket` (`ammoType: "rocket"`), not
  `ammo_heavy`. `scripts/add-rocket-ammo.py` adds the item, seeds it in all
  shops, and writes the craft/training offer. `item-filters.js` maps both
  `ammo` and `throwable` to the «Амуниция» filter, so grenades, molotovs,
  flares and throwing knives appear there. The rocket icon is
  `client/assets/icons/loot/ammo_rocket.png`.
- `audio.js` maps the same profile names to synthesized sounds; `launcher` must
  never fall through to the `mg` sample. `playExplosion` is scheduled at flight
  duration, not at the trigger pull.
- Hit numbers, hit flashes and impact sounds are delayed by the projectile
  flight; the result overlay delay is 1400 ms so a rocket blast is not cut off.
- Tests: `tests/client-weapon-effects.test.js`, `client-battle-effects.test.js`,
  `client-audio-weapons.test.js`, the rocket cases in
  `tests/v05-special-weapons.test.ts`, and the `charges: 1` case in
  `tests/v036-real-launchers.test.ts`.

## World-map UI and pending art (2026-12-09)

- `client/js/screens/map.js` clusters markers by real distance (union-find,
  38px threshold converted to world units from the rendered width), never by
  `floor(x / cell)` grid cells: the grid split neighbours that sat on opposite
  sides of a cell border and their 36px markers overlapped. The current location
  is pinned and a pixel-space `declutter` pass pushes every other marker/cluster
  42px apart without moving the player marker. At `MAX_ZOOM = 16` clusters are
  not drawn: their members fan out on a circle around the group centre so dense
  mine fields stay clickable. Cluster clicks double the zoom; labels are shown
  only for current/selected/hover (the old `show-labels` at ≥2× produced
  overlapping captions).
- Zoom keeps the world point at the viewport centre (`captureViewCenter` /
  `restoreViewCenter`). Mouse drag pans the zoomed field (pointer events,
  5px threshold, a 300ms click-suppression window so a drag does not select the
  marker it started on). At 1× `.map-grid-wrap` is `overflow: hidden`: the world
  is sized to fit, so a scrollbar there is only noise; scrolling and grab
  cursors appear after zooming (`.is-zoomed`).
- v0.38 layout and teleports: the map field is a 12×12 matrix of `.map-cell`
  rectangles (`data-biome` = grass/dirt/desert/ash). v0.39 replaced the flat fills
  with the seamless textures from art 37: four `<pattern id="map-biome-*">`
  elements in `map.js`, keyed in world units at two cells across, so the ground is
  one continuous field. `client/js/map-biomes.js` is the explicit tile list; the
  tiles are 512×512 RGB in `client/assets/textures/map/`, cut by
  `scripts/cut-map-biomes.py` (removes the generator watermark by patch copy and
  cross-fades each panel with a half-rolled copy to make it seamless). `.map-cells`
  is dimmed/saturated down in CSS or the photographic texture swallows the
  markers. Faction bases sit in the four corners of the 360×360 field
  (`soviet_base` NW, `pepel` NE, `rusty_key` SE, `caravan_stop` SW), the
  neutral city `zarya` stays at the centre. Coordinates are presentation-only;
  travel is still the graph. `data/teleports.json` defines 8 paid routes
  (`GET /api/teleports`, `POST /api/teleport`): the pad is `ash_fields` (3 hops
  from zarya), landings are `quiet_domes`/`bone_yard`/`dead_forest`/
  `rotten_hollow` (3-5 hops from the matching faction base, never a city), the
  return route exists for each, fees 15-25 tags. The loader rejects a route
  unless one end is 3-5 hops from `startLocationId` and the other is 3-5 hops
  from the faction base; the API blocks dungeon/mission/battle and charges
  `characters.money`. The location screen shows a «Телепорт» modal, the map
  draws a ⚡ badge. Teleport does not roll an arrival encounter on purpose.
- Map POI tiles: locations with a battle background show a 54×34 rectangular
  thumbnail (`.map-location.has-thumb`, `mapThumbUrl`) instead of the round
  emoji marker; locations without art keep the icon. Thumbnails are 160×90
  JPEGs in `client/assets/map-thumbs/`, regenerated with
  `scripts/gen-map-thumbs.py` (Pillow; the old `.sh` needed ffmpeg, which the
  project does not ship, ~130 KB total), never the full 2048×820 PNGs.
- v0.39 shared backdrops (art 38): 13 family images live in
  `client/assets/battle-bg/` and 33 mines point at them through
  `LOCATION_BACKDROP_FAMILY` in `client/js/battle/backgrounds.js`;
  `backdropKey()` is the only resolver, and both `battleBackgroundUrl` and
  `mapThumbUrl` go through it, so a mine gets its battle terrain, its location
  scene and its map thumbnail without a file per mine. The 13 PNGs arrived as
  2048×2048 squares with the horizon in the top band; `scripts/cut-location-backdrops.py`
  crops the top 2048×820 slice (watermark falls below the crop). Adding a unique
  variant for one mine means adding its id to `BATTLE_BACKGROUNDS` with its own
  file — the family entry is then bypassed automatically. Do not copy a family
  PNG per location.
- Tests: `tests/v039-map-and-backdrops.test.js` (tile format/seams, every mine
  resolves, family/existing-location consistency, thumbnails) and
  `tests/client-map.test.js` (the four biome patterns and their `href`).

## v0.43 TZ generated content removed

- All 468 generated item records are gone: 39 armour sets (195 pieces), 39
  weapons and 234 one-use recipe scrolls (234 recipes as well). The matching rows were removed from
  `data/items.json`, `data/recipes.json`, `data/armor-sets.json` and every
  `data/shops.json` stock list, plus their i18n keys and runtime icons.
  `scripts/remove-tz-content.py` is the idempotent cleanup; the generator
  scripts (`generate-high-level-content.py`, `retier-equipment.py`,
  `normalize-variant-armor.py`, `complete-variant-sources.py`) must not be run
  on the current data because they would recreate the removed line.
- This includes the two regenerated TZ variants `tz_l9_sense` and
  `tz_l9_striker`: their source art stays in `import/`, but the items and
  runtime icons are gone. The core 24 combat sets and the 12 profession sets
  remain (36 sets).
- `rollWeaponDrops` was removed with the weapons it fed. Armour-set drops and
  the recipe-blueprint drops still work on the remaining sets/scrolls.
- Counts after cleanup: 678 items, 387 recipes, 36 sets, 230 `type: recipe`
  items, 422 equipment icons.

## v0.42 profession armor sets (implemented)

- 12 profession sets exist in `data/armor-sets.json`: 6 psi (`psionik`) and 6
  engineer (`engineer`), gates `6/9/12/15/18/21`, 5 pieces each (60 items).
  They are 85% of the same-tier combat set's zone armor and have no AP/HP
  tiers; all three tiers are profession effects.
- `requirements.profession` gates wear; `canEquip` returns missing
  `profession`, and the client prints «Требуется профессия». `RequirementsSchema`
  validates the id against `data/professions.json` in the loader.
- `ArmorSetSchema` accepts `profession` plus set-specific `tiers`; the fixed
  class table cannot express `psi_max_flat`, `psi_damage_mult`,
  `psi_heal_mult`, `repair_discount`, `upgrade_discount`.
- **Every set part has its own one-use blueprint** `blueprint_<itemId>`
  (`type: "recipe"`, single `recipeId`). There are 60 blueprints, not one per
  set. Crafting with a blueprint consumes only that part's scroll; it never
  unlocks the other four recipes.
- Drops: finished pieces use `rollArmorSetDrops` (boss/golden, one random piece
  per defeated boss/golden); part blueprints use `rollRecipeDrops` (ordinary 3%,
  golden 20%, boss 30%, within ±3 mob levels). In addition every blueprint is
  a military-office reward: distributed round-robin across the missions of the
  matching level band (4–6, 7–12, 13–22). There is no shop/trainer source.
- Bonuses are wired into `getArmorSetBonuses` (psi damage/heal merged into
  battle `playerBonuses`, psi cap in battle/sheet/abilities, repair and upgrade
  discounts in the city services). `tests/v042-profession-armor.test.ts` covers
  data, gate, bonuses, blueprint crafting and drops-by-data.
- Full contract, final bonuses and art mapping: `docs/profession-armor-sets.md`;
  prompts/cutting: `art_extraction/40-profession-armor-atlases.md`. The 12 blurry starter
  items (leather jacket … sawnoff) are regenerated from one 4×3 square atlas:
  `art_extraction/41-legacy-item-atlas.md`.

## v0.41 inventory equip and bank deposit on double-click

- Inventory grid cards equip on `dblclick` (`equipFromGrid` in
  `client/js/screens/inventory.js`); the detail panel no longer renders an
  «Надеть» button. A single click still selects the item and shows its stats,
  repair and «Выбросить». An equipped row (rare in the detail) keeps only
  «Снять», because the grid filters equipped rows out.
- Bank screen: `dblclick` transfers **one unit** in both directions — a carried
  item is deposited, a stored item is withdrawn. The bank detail card remains
  the place for a custom quantity. A persistent hint under the title explains
  the shortcut.
- Tests: `tests/client-screens.test.js` pins the missing equip button, the
  dblclick → `equipItem(inventoryId)` call and the bank `deposit(..., 1)`.

## v0.40 bank grids, holding quests and layered armor

- **Bank screen** (`client/js/screens/bank.js`): two cell grids — «Банк» on top,
  «Инвентарь» below — built from the same `.inv-item` markup as the inventory
  screen, plus one sticky detail card (`.bank-detail`) with the quantity input
  and the deposit/withdraw button. The old two-column `.bank-row` list split the
  width in half and its name/meta/controls collided; those classes are gone.
  Both grids scroll at 290 px (`.bank-grid`), the screen has no extra padding,
  and the wrap no longer carries `.screen` — that class picks up the right-rail
  margin (`body:has(.right-rail) .screen`), which squeezed nested screens to
  ~620 px. `contracts.js` had the same `.screen` mistake and was fixed with it.
  Tests: `tests/client-screens.test.js` ("bank partial stacks") pins the two
  sections, the cell markup and the deposit quantity.
- **Fetch quests are a holding requirement** (`server/game/entities/quest.ts`):
  progress is recomputed from the inventory in `getAvailableQuests` (in memory)
  and at `claimQuest` (persisted), instead of only advancing through
  `onItemAdded`, which was wired to shop/craft/rewards. Loot, bank withdrawals,
  dungeon crates, contracts and stacks owned before the quest started now count;
  spending the goods before hand-in cancels readiness on purpose. `onItemAdded`
  recounts rather than adding a delta. Guards:
  `tests/v040-quest-fetch.test.ts`; `tests/stage-c1a.test.ts` moved to the new
  hook semantics.
- **Armor layers add up**: `equipment.armorValue` (summed effective value per
  zone, quality + condition applied) is built by `playerEquipment()` and used by
  `zoneArmorValue()` in the engine for shots, explosions, abilities and the mob
  AI preview; `item-stats.js armorTotals()` sums the same per-piece values for
  the doll. The paper doll therefore shows a drifter coat over a vest as torso
  25, not 14. `equipment.armor` still names the top piece per zone (slot icon,
  condition record) and `armorInventoryIdsByZone` lets `sync.ts` wear every
  contributor. Tests: `tests/v040-armor-layers.test.ts` (server values),
  `tests/client-armor-totals.test.js` (doll sums). Balance note: stacked layers
  raise absorb noticeably; the `armor.diminishingAfter` curve still caps it.


## v0.53 battle board without the top HUD (2026-12-12)

- The head strip is gone: no `.battle-head`, `.battle-hud` or battle title.
  Round and whose turn live in the participants tab header
  (`.battle-team-head .battle-round/.battle-turn`), which also carries the
  socket state (`.battle-ws-status`, right-aligned).
- One character block only: `.battle-character-card` in the right column
  (portrait, name, stance, HP/PSI/AP) with the compact `.battle-mute-btn` and
  `.battle-abandon-btn`; the host-only `.battle-skip-btn` stays a separate
  button there. Do not reintroduce HP/AP/psi in a second place.
- The weapon readout is `.battle-weapon-hud`: an absolutely positioned,
  frame-less overlay in the lower-left corner of `.battle-map-shell`, placed in
  the empty wedge the offset hex grid leaves there. Do **not** reserve a strip
  or shrink the field for it (`padding-bottom` was tried and removed) and do not
  let it cover hexes at 1:1. It keeps the `.battle-weapon-card-*` element names
  (art, name, ammo, stats, condition, AP); pointer events are off, so clicks
  pass through to the field. Ammo, damage, range, penetration, magazine and AP
  use the icon cells (`.battle-stat[data-stat]`), not text labels. The ammo-type
  select lives in the character card (`.battle-character-ammo`), not here.
- The battle board is full-bleed: `body:has(.battle-screen) .screen { padding: 0 }`
  (the rule lives in `battle.css`, which loads after `style.css` — a padding
  override in `style.css` loses), the page frame around `main.screen > .panel`
  is removed, and `.battle-map-wrap` has no border, background or padding. The
  field keeps its 1:1 width (~1932 px) inside the scroll container (1620 px at
  1920 with the 300 px side column), so the board always scrolls horizontally.
  Do not add side gutters or shrink the field to fit.
- The participant list is a tab of the right panel: `.battle-log-panel` has
  `.battle-panel-tab` buttons (log/participants) and `.battle-panel-body`
  sections. The participants body splits
  `.battle-participants[data-team="player"|"enemy"]` around
  `.battle-team-title` / `.battle-team-divider`; rows are two-line compact
  entries (name + level, then a full-width HP bar). The "system" log filter is
  removed — system lines stay in "Всё".
- Aim: hold W (head), A or D (arms), X (legs); releasing returns to the torso.
  `AIM_KEYS` / `heldAimZones` in `battle-map.js` drive `ui.aimZone`,
  `mapShell[data-aim]` (32×32 cursors in `client/assets/cursors/`, art 43)
  and the active `.battle-zone-btn`. The first click on an enemy selects the
  target; a second click on the same target fires at the held zone. The zone
  buttons still work for mouse-only play.
- v0.59: `E` does not end the turn on the first press. It arms a 2.5 s
  confirmation (`ui.battle.hotkey.end_turn_confirm` in `.battle-hint` with the
  `.battle-hint-warning` colour); a second `E` inside the window sends
  `endTurn`. `event.repeat` is ignored for end turn, reload and quick slots, so
  holding the key cannot confirm its own warning. Any other `doAction`
  (`disarmEndTurn`) drops the pending confirmation. The command-bar buttons
  still end the turn immediately — they are deliberate clicks.
- The battle shell is no longer capped at 1600 px. A 32-column field is about
  1930 px, so the rest is panned: drag with LMB (a finished drag suppresses the
  click through `suppressClickUntil`), the wheel scrolls horizontally, and
  `.battle-map-wrap.is-pannable` shows the grab cursor.
- Tests: `tests/client-battle-attack-ux.test.js` pins the new structure, the
  tabs, the two teams, the missing system filter and the hold-to-aim shot.

## v0.56 battle compositing (L0)

- `.battle-grade` lives inside `.battle-map-shell` as a viewport-sized sibling of
  the scroll container, so panning the wide field moves the board under it and
  the vignette stays put. Layers: `battle-grade-tint` (`mix-blend-mode: color`,
  palette from the `data-biome` attribute), `battle-atmo` (two transform-only
  drifting layers), `battle-vignette`, `battle-grain` (static data-URI noise),
  `battle-impact` (damage flash). Nothing there takes pointer events.
- `data-biome` is `terrainPalette(location).kind`, set in `battle-map.js`, so the
  grade never disagrees with the ground palette. `data-atmo` comes from
  `atmosphereFor(kind, art.weather)` (`rain|fog|spore|ash|dust`); explicit
  `art.weather` wins. Dungeon battles without a world location fall back to the
  `ash` palette.
- Tokens carry a `.token-shadow` ellipse (scaled for bosses). `cameraKick(1|2)`
  and `impactFlash()` fire only on local-player damage and explosions, plus a
  1-px kick on the player's own shot; every mob hit shaking the field was
  rejected on purpose.
- `.battle-map-svg.has-bg .hex` fill-opacity is **0.38** (was 0.48): at 0.48 the
  board read as a translucent grid stacked on a photo. Reachable/LOS overlays
  keep their own 0.3 alpha.
- `prefers-reduced-motion: reduce` disables the atmosphere drift, shake and
  impact flash.
- Tests: `tests/client-battle-attack-ux.test.js` pins the five layers and the
  biome/atmo attributes; `tests/client-battle-grade.test.js` pins the preset
  mapping; `tests/client-battle-effects.test.js` pins the contact shadow.

## Repo state
- This is a git repository (branch `master`, remote `origin` → github.com/ptich9km/time_wastelands). `.gitignore`: `import/`, `node_modules/`, `game.db*`. Commit only when the user explicitly asks; commit messages in English.
- `import/` holds original-game assets and is ignored; do not add or commit it.

## v0.61 interlude cards (world pushes into the session)

- `data/interludes.json` + `server/schemas/interludes.ts`: a card is a declarative situation with `conditions`, 2–4 `choices`, `weight`, `cooldownMinutes`, `expiresMinutes` and an `artId`. Loader cross-validates mobs/items/factions/sectors and every choice i18n key, including the derived `interlude.<id>.<choice>.result` key.
- Conditions are evaluated against `InterludeContext` (`server/game/world/interludes.ts`): location type, sector, safe zone, danger, controller relation (`own|foreign|neutral`), total heat, carried loot value (unequipped rows only), mine depth, owned locations with unrest, caravan presence and reputation. `resolveFactionRef` accepts `controller`/`own` keywords; never hardcode a faction id where the controller is meant.
- Generation is lazy and rate-limited: one open card per character, 8-minute global gap, 3 per rolling hour, no offers during an active battle. `maybeOfferInterlude` is called by `GET /api/interludes/current` and by the socket tick, so there is no background job.
- `player_events` stores the offer (`offered|accepted|declined|expired`), the payload snapshot (controller, owned location, danger) and the chosen id. `POST /api/interludes/:id/choose` is the only way to answer: requirements are re-checked, effects are applied server-side, and the card cannot be answered twice.
- Effects: money, resource percentage, item consumption/grant (capacity-checked; overflow is reported, not forced), reputation, heat, hidden cache POI, losing a captured location, and a battle spec. A `battle.patrolFaction` resolves to the code-level `<faction>_patrol`; `startBattle` now falls back to `getPatrolMob` for those ids but still returns `unknown_mob` for unknown ids.
- `GET /api/interludes/current` returns `{ offer }` or `{ offer: null }`; there is also `GET /api/interludes/:id` for reconnect and `POST /api/interludes/:id/decline` for the close button.
- Push channel: `/ws/player` (`server/ws/player.ts`) authenticates with the same cookie session as the battle socket, sends `hello`, then pushes `interlude` offers every 20 s while one is due. It carries no game state — answers travel over REST. `pushToCharacter` is the future hook for chat/party.
- Client: `client/js/player-events.js` keeps one socket per loaded character with backoff reconnect; `client/js/screens/interlude.js` renders the card (art `/assets/interludes/<artId>.png`, gradient fallback on 404), locked answers with the server reason, a result report and a battle hand-off. `main.js` queues a late offer while the battle screen is open and shows it after `go()`.
- Art: `art_extraction/44-interlude-cards.md` — one 2048×2048 4×4 sheet, 512 px cells, full-bleed illustrations, no chroma key, last cell reserved for the watermark. Runtime files are `client/assets/interludes/<artId>.png`; the card crops the square to 16:9, so keep the action in the central band. Cut them with `scripts/cut-interlude-cards.py` (plain crop): `sprite_tools.py cut-grid` builds alpha from the corner colour and would punch holes in the illustrations. The 2026-12-13 sheet also painted seven extra landscapes in the reserved cells; they stay in `import/interlude_cards/` as reserve, and `tests/v061-interludes` guards the eight live 512×512 files.
- Do not turn a card into a popup tax: every card needs a safe answer with a known cost, a neutral timeout, and a condition that ties it to what the player did. Cards never appear in a safe-zone robbery or during a fight.

## v0.62 territory capture rewards

- A won garrison assault now pays a trophy and opens a daily income. `character_captures` (explicit `schema.sql` table) stores one row per character/location; `server/game/world/territory.ts` owns the numbers: trophy `50 + danger × 4`, income `10 + danger × 2` per game day (15 min, the shared restock window).
- Income is lazy: `GET /api/character` calls `collectTerritoryIncome`, which pays **one game day per read** (`TERRITORY_MAX_CATCHUP = 1`) and only for time the client was actually watching — a gap larger than `TERRITORY_DAY_MS + TERRITORY_GRACE_MS` (15 + 5 min) is an absence: nothing is paid and `last_income_at` jumps to now. The client polls that endpoint once a minute while the tab is visible, so leaving the game closed or switching tabs earns nothing. History of this rule: the original code paid `min(4, elapsed/day)` per read, so an offline backlog dripped up to four days of income per poll for hours after login (tens of thousands of tags); the v1.78 4-day window still paid for unobserved time (a 45-minute tab switch credited 210 tags), which v1.82 removed. Do not restore either shape. A capture pays only while `effectiveControllerId` still equals the character's faction; losing the location freezes the flow without deleting the row, so recapturing resumes it.
- `GET /api/character` carries `territory { captures, totalPerDay, pending, paid, notice }`. `notice` is a one-shot meta value (`territory_paid:<id>`) so the sheet can show what was just collected. The character sheet prints the active territory count and the income line.
- Neutral characters can still liberate ground in the assault route, but they have no faction to hand it to, so no capture row or income is written.
- Battle log: `battle.log.territory_captured` must exist in both dictionaries. Tests: `tests/v062-territory.test.ts` (trophy once, active/inactive control, lazy caps, real assault through `syncAfterBattle`).

## v0.63 procedural expeditions

- `data/expeditions.json` + `server/schemas/expeditions.ts`: `rooms`, `offerCount`, one `rewards` block and a modifier pool (`extraMobs`, `levelBonus`, `eliteFirst`, `goldenFirst`, `moneyMult`). Loader validates modifier i18n keys.
- Offers are deterministic per character, location and 6-hour window (`expeditionWindow`), seeded by `mulberry32(hash(character:location:window))`. A refresh redisplays the same three runs; there is no reroll before the window ends.
- `GET /api/expeditions` returns offers only on non-city ground with `dangerLevel >= EXPEDITION_MIN_DANGER` (10); otherwise `eligible: false` with a reason. `POST /api/expeditions/start` validates the offer, rejects city/dungeon/mission/active-run/active-battle states, creates an `expedition_runs` row and starts room 0. `POST /api/expeditions/next` starts `run.cleared`; `POST /api/expeditions/exit` fails an active run.
- The mob picker caps the spawn band at `character.level + 1 + levelBonus` and falls back to the lowest table entry when nothing fits; count is `2 + room + extraMobs`, max 6. Elite/golden flags are per-participant arrays. `startBattle` skips the level check for expeditions on purpose.
- Progress lives in `expedition_runs.cleared`; `syncAfterBattle` advances it on victory, marks `completed` on the last room and pays `context.expeditionReward` once. A defeat marks the run `failed`. Fleeing leaves the run active without progress, so the room can be retried but pays nothing.
- Battle context fields: `expeditionRunId`, `expeditionRoom`, `expeditionRooms`, `expeditionReward`, `expeditionModifiers`. Logs: `battle.log.expedition_room`, `battle.log.expedition_complete`.
- Client: `client/js/screens/expeditions.js` (route `expeditions`), entry button on current non-city locations, three offer cards with modifier chips, active run progress and next/exit. `client/js/api.js` has the four calls. Tests: `tests/v063-expeditions.test.ts`, `tests/client-expeditions.test.js`.

## v0.64 campaign spine (levels 9-22)

- 12 quests continue `truth_of_silent_hour` to level 22: facility (9-12, `merc_captain`), quarry (13-17, `trail_master`), sunken city/hell gate (18-22, `europe_quartermaster`). They use existing objective types only (`kill`, `fetch`, `explore`, `talk`), existing mobs, items and locations; no new art or systems.
- Rewards are money/XP/consumables, not recipes: the point is to give the 9-22 levels a reason to fight and to make the high-level zones and items reachable through authored content.
- `tests/v064-campaign-spine.test.ts` pins the chain, the monotonic level gate, giver/objective/i18n coverage and the level bands. `tests/stage-c1c.test.ts` now expects 58 quests.

## v0.65 political missions, offices and battle ownership

- **A live battle blocks travel.** `POST /api/travel` now returns 409 `battle_already_active` at the top, before `canTravel`. Previously only an encounter branch checked it, so a player could walk away from an active fight, orphan it in the old location, and then get `active_battle` from every mission while no screen could reach the fight. On boot the client asks `GET /api/battle/active` and reopens that battle before the default screen (`main.js`, right after `loadCharacter()`), so a reload cannot hide it either.
- **Faction shops sell only their own weapons.** `scripts/clean-faction-shops.py` removed 59 foreign weapon rows from `soviet_base_shop`, `pepel_shop`, `rusty_key_shop`, `caravan_shop` and the neutral `zarya_shop` (all faction-tagged weapons there). Untagged improvised/legacy guns stay on the common counter. Do not re-add another faction's starter pistol "so the department is not empty".
- **Missions are political.** `missionReputationChanges()` pays the employer `+rep`, its `contract.targetFactionId` enemy `−rep`, its ally `−ceil(rep/2)` and the remaining territorial faction `−ceil(rep/4)`. `completeMission` applies every entry and battle sync logs `battle.log.mission_reputation` per faction. This includes starter and repeatable contracts.
- **Patrol-hunt quests:** one per faction (`soviet_patrol_hunt`, `usa_patrol_hunt`, `europe_patrol_hunt`, `china_patrol_hunt`) at level 4, targeting the opposing code-level patrol (`usa_patrol`, `soviet_patrol`, `china_patrol`, `europe_patrol`). Loader quest refs now include `PATROL_MOB_IDS`, and `api/quest.ts` falls back to `getPatrolMob()` for the objective name.
- **4-6 band closed for USA and China:** `pepel_sweep` (Pepel office, south road) and `caravan_convoy_guard` (caravan office, Ash road), rank 2, fee 90/85. Mission count is 20; this content comes from `scripts/add-v065-content.py`.
- **Radio follow-up:** the `radio_voice` "Take the job" answer now has `effects.startQuest: radio_deal`. `radio_deal` is a three-step quest (talk to the Zarya broker, kill 3 bandit scouts, bring a rare crystal) and its result text points at the broker. `InterludeEffectReport.questStarted` is shown as `ui.interlude.reward.quest`. Do not leave a card text promising "details later" without a `startQuest`.
- **Office blueprint rotation:** table `office_blueprints` + `server/game/entities/office-blueprints.ts`. Each office stocks 4-5 one-use `type: "recipe"` scrolls with no `faction:` tag, restocks every 2-4 real hours, and **deletes the previous batch** on restock. Prices use both currencies: army tags (`characters.money`) and operation tokens; `GET /api/missions` returns `blueprints`, `POST /api/missions/blueprints/buy { offerId, currency }` buys. The client section is `.mission-blueprints` on the missions screen.
- **Stance tooltips:** `ui.battle.stance_hint.*` describes AP and accuracy effects; battle buttons use them as native titles (replaced by the shared tooltip manager). The per-update button loop must keep the stance title while stripping other enabled-button titles — it silently erased the hints after the first render. Crouch now actually does something: `battle.json hit.positionMods.crouch.enemyPenalty` is `-10` (10% less likely to be hit); before it was mechanically identical to standing.
- **Reserve art:** `docs/art-reserve.md` is the source-of-truth list (interlude landscapes 12-15, portraits, backpacks, HUD/atlas spare panels). Three reserve landscapes were promoted to real cards with `scripts/add-interlude-reserve.py`: `open_road` (09), `ruin_cache` uses `ruins` (10), `scrap_dealer` uses `junkyard` (11). Runtime art lives in `client/assets/interludes/`; the other four stay in `import/`.
- **Support panels cancel battle modes:** opening weapons, items, throwables or abilities calls `clearMode()`. Previously the weapon panel hid the zone picker but left `ui.mode = 'shoot'`, so after closing it empty-hex clicks only redrew and the player could not move.
- **Enemy shots are audible and animated:** mob shots always pushed `meta.shot`, but only the player's own shot played a gun sample. `playEffects` now plays one sample per enemy shooter and calls `hex-render.playHumanClip(id, 'shoot')`, which briefly swaps the human NPC's `.npc-sprite` to the shoot frame. `tests/ai.test.ts` pins that a generated NPC with a `psm_pistol` fires at range 3 when its definition is in the engine mob list (the real `mobsForEngine` merge provides it).
- **AI medkits:** generated `stub`/`agent`/`patrol` mobs at level 4+ spawn with `Participant.medkitCharges = 1`. `decideMobAction` returns `heal` below 40% HP when `apCosts.useItem` is affordable; `runEnemyTurn` consumes the charge, restores the `medkit` heal (20, capped at hpMax) and logs `battle.log.mob_medkit`. Ordinary data mobs and bosses are unchanged. This is the NPC's own kit, not the faction's strategic `supplies`.
- **Mine crate rendering:** `battle-map.redraw()` now passes `crates: state.crates` into `hexRender` on both create and update. The server already rolled the crate (35-40% per mine fight) and stored it in state, but the client never forwarded it, so the sprite never existed and could not be clicked. Ordinary field battles still spawn no crates by design. The loot crate is deliberately distinct from decorative obstacle crates: metal sprite, pulsing gold ellipse and a `✦` marker; obstacle crates stay brown wood and are not clickable.

Tests: `tests/v065-content.test.ts` (shops, missions, rep deltas, patrol quests, office restock/buy, radio data), `tests/stage3.test.ts` (travel blocked by an active fight), `tests/v061-interludes.test.ts` (quest start), `tests/client-auth-routing.test.js` (boot resume).

## v0.66 mission deployment and stealth assassinations

- **Deployment range.** Every `data/missions.json` battlefield is a non-city location **1-2 graph hops** from its office. `crossValidate()` rejects a city battlefield and any hop count outside 1-2, so a data pass cannot silently send the squad across the map. The mission card prints the area name (`ui.mission.battlefield`); the character still stays in the office during the fights.
- **Stealth missions.** Any kill operation (`assassinate` and `eliminate`; `survive` stays a straight defence) sets `context.missionStealth = true` in `startBattle`. Every enemy is initialized with `aware: false` plus `aggroRadius` / `aggroRadiusCrouch` (`server/game/battle/stealth.ts`): `clamp(attack.range + 1, 2..7)` and half of it for crouch. New waves are re-initialized the same way, so the next room does not inherit the alarm.
- **Detection.** `runEnemyTurn` skips an unaware mob until a living non-stealthed player is inside its radius **and** in line of sight. Detection uses the player's current stance, so crouching genuinely halves the ring; a spotted mob logs `battle.log.mob_spotted` and acts that turn. `sneak` still hides every player from all mobs.
- **Noise.** A `shoot`, `throw` or `fireFlare` breaks stealth for the direct target and every enemy within `STEALTH_NOISE_RADIUS = 6` of the shot/blast (`alertStealthMobs`). Psi and support actions stay silent. Firing a sniper from outside every radius can finish the mission without waking the camp.
- **Client.** `hex-render` draws `.aggro-ring` ellipses for every enemy in a stealth battle (amber dashed = unaware, green while the player crouches, red solid = aware); the circle is an information overlay and never a click target. `battle-map` forwards `state.context` to the renderer and shows `ui.battle.stealth.hint` in the empty hint line.
- Tests: `tests/v066-stealth-missions.test.ts` (1-2 hop contract, unaware start for assassinate and eliminate, survive staying loud, distance/crouch detection, noise wake) and the aggro overlay cases in `tests/client-battle-effects.test.js`.

## v0.67 melee attacks are not gunshots

- **Melee is not a gunshot.** The engine adds `meta.melee: true` to a mob attack when its weapon category is melee (or its `attack.range <= 1`). `detectEffects` maps that to the `melee` effect kind, and `playEffects` does not call `playWeaponFire()` for it. Player melee already has no firearm sample; `playWeaponFire()` plays `playMelee()` for `category: 'melee'` instead of falling into the synthesized gunshot branch.
- **No sampled player hit foley.** A CC0 hit/death sample pack was tried in v0.67 and removed in v0.69: the grunts were male-only and did not fit the game. Player and mob damage use the synthesized `playHit()` / `playDeath()`; do not re-add the `client/assets/audio/sfx/hits/` folder without a fitting voice set.
- Tests: `tests/client-battle-effects.test.js` pins `meta.melee` → `effects.shots[].kind === 'melee'`; `tests/v067-melee-foley.test.ts` pins the server flag on a pipe-rat bite.

## v0.68 phantom damage and duplicate melee foley

- **No damage without a hit log.** `detectEffects()` used to create a hit effect for every participant whose HP dropped, even when the fresh log held no `hit`/`crit`/burn entry for them (influence ticks and stale deltas produced a floating number and a synthesized hit on the wrong token). `damageForParticipant()` now prefers `entry.meta.damage`, and an HP drop with no matching damage entry is skipped entirely.
- **Attacker name is not a target.** The name fallback used to match the mob's own attack line because it starts with the mob's name, so a rat that lost a bleed tick showed its own bite damage over its token. `damageForParticipant()` ignores entries where `entry.actor === participant.id`; `meta.targetId` remains the primary key.
- **One sound per melee attack.** Enemy melee no longer calls `playMelee()` in the shots loop; the hit sound owns the impact. `playMelee()` is only the player's own melee attack and the no-sample fallback path.
- Tests: `tests/client-battle-effects.test.js` pins the suppressed phantom HP drop, the kept real `meta.targetId` hit, and the mob-attacker-name case.

## v0.69 melee impact samples from the Darkworld library

- **Source.** `client/assets/audio/sfx/melee/` holds mono 44.1 kHz MP3s cut from `import/Darkworld Audio - Survival Effects/`: `punch1..4` (Combat/DesignedPunch1..4), `axe1..4` (Tools/DesignedAxe1..4), `hammer1..3` (Tools/Hammer1..3). License text is in `import/.../License Agreement.pdf` (royalty-free, no attribution, no standalone resale); credits live in `docs/audio-credits.md`.
- **Mapping.** `meleeImpactSound(info, rng)` in `audio.js`: `axe` tag → `axe*`, `blunt` tag → `hammer*`, everything else (beasts, blades, unarmed) → `punch*`. `playMeleeImpact(info)` plays at gain 0.28 (samples are ~11 dB hotter than weapon recordings) and falls back to `playHit()`.
- **Server/client contract.** The engine now adds `meta.melee: true` to player melee hits as well as mob attacks. `detectEffects()` carries `melee` and `meleeActor` on each hit; `playEffects()` calls `playMeleeImpact(weaponInfoFor(player))` when the melee actor is the local player (axe/hammer by tags) and `playMeleeImpact(null)` for mob bites/other actors (punch). Ranged hits keep `playHit()`; enemy melee still skips `playWeaponFire()`.
- Tests: `tests/client-audio-weapons.test.js` pins the tag mapping and all eleven runtime files; `tests/v067-melee-foley.test.ts` pins `meta.melee` for both a pipe-rat bite and a player pipe hit; `tests/client-battle-effects.test.js` pins `melee`/`meleeActor`.


## v0.70 wasteland food, cooking skill and branch-first workbench (2026-12-14)

- **Items.** `data/items.json` has 8 ingredients (`wild_mushroom`, `wasteland_berries`, `edible_roots`, `wild_herbs`, `mutant_egg`, `raw_meat`, `fat_grubs`, `clean_water`) as `misc` with tags `['ingredient','food']`, and 4 dishes (`mushroom_stew`, `root_flatbread`, `herb_tea`, `meat_stew`) as `consumable` with tags `['food']`. Icons are 96×96 in `client/assets/icons/loot/`, cut from `import/waseland-food-craft.jpg` with `--despill-fringe` (never full `--despill`). Ingredients are never edible: `/api/inventory/use` rejects non-consumables (`not_consumable`), only dishes can be used. Dishes heal, restore psi (`herb_tea`), give a short in-battle AP buff (`effect.buff`) and a persistent food buff (`effect.foodBuff`, `durationSeconds`, optional `stats/hpFlat/apFlat`).
- **Food buffs.** `character_buffs` (schema.sql) keeps one row per character. `server/game/entities/food-buffs.ts` owns `applyFoodBuff`, `getFoodBuffRow`, `getFoodBuffBonuses` and lazy expiry; eating a second dish overwrites the first (never stacks). `GET /api/character` adds the stats to `stats`/`statBreakdown.food`, HP/AP to `hpBreakdown.food`/`apBreakdown.food`, and returns `activeBuffs` only while one is active. Inventory capacity, `buildPlayerParticipant` and the character doll count the same bonuses. The doll has a live `.char-doll-buffs` bar with a 1 s countdown; it expires on read and reverts the stats.
- **Cooking skill.** `cooking` is the 8th `skills` row; `data/config/battle.json` has `skills.cooking`. `cookingSkillLevel(value) = 1 + floor(value / 10)`. Recipes with `requirements.cooking` are learned automatically by `server/game/entities/cooking.ts` (`ensureCookingRecipes`) on GET/craft when the rank is reached; `canCraft` returns `cooking` if the rank is too low. Crafting a dish calls `incrementSkill('cooking', ...)`. Recipes: `cook_mushroom_stew` (rank 1), `cook_root_flatbread` (rank 1), `cook_herb_tea` (rank 2), `cook_meat_stew` (rank 3). Old DBs rebuild the `skills` table once to allow the new skill type (`rebuildSkillsCookingCheck`). `GET /api/craft` returns `cooking` with value/uses/cap/level/need/nextRecipe.
- **Drops and forage.** `server/game/battle/food-loot.ts` (`rollFoodDrops`) gives every defeated human/animal/spore mob at most one ingredient stack; human NPCs also drop a cooked dish rarely (4%, 16% golden). `sync.ts` `collectLoot` appends these. `server/game/battle/forage.ts` spawns 1–2 mushroom patches (`state.forageables`, `BattleForageSchema`) on non-dungeon/non-mine battlefields; `gather` action (AP `apCosts.gather`, default 2) requires adjacency and grants the item through `forageLoot` in `service.ts` with capacity check. Client draws `.battle-forage` in `hex-render.js`; clicking an adjacent patch sends `gather`, otherwise walks to it. `battle.log.mushroom_gathered` exists in RU/EN.
- **Branch-first workbench.** There is no "All" branch in the craft menu: `client/js/screens/craft.js` uses `CRAFT_BRANCH_ORDER` (`weapon`, `launcher`, `armor`, `ammo`, `backpack`, `food`, `items`), `craftBranchOf(item)` (food tags map to `food`) and branch cards `.craft-branch-card[data-branch]` with 96×96 icons in `client/assets/craft/branch_*.png`. The craft screen is full-bleed (`body:has(.craft-screen) .screen` padding/margin 0, right rail hidden), with a static top banner art per branch (`branch_bg_workshop/forge/kitchen/armory.png`, composed from existing game art) and animated worker sprites (`.craft-branch-worker`, player sprite frames looped by `startBranchWorkers` at 6 fps) placed per branch. The food branch shows `.craft-cooking-panel` with rank, progress bar, uses, next unlock and hint. Do not re-add the old `all` item filter to craft; inventory/shop filters still use `ui.filter.all`.
- **Tests.** `tests/v070-food-craft.test.ts` (ingredients not edible, buff replace/expiry, cooking auto-unlock and growth, battle stats from buff, human/animal food drops, mushroom gather), plus client cases in `tests/client-screens.test.js` and `tests/client-battle-effects.test.js`. Counts: 740 items (53 loot icons 96px, 10 loot icons 32px), 392 recipes, 181 test files / 1785 tests.


## v0.71 dynamic gathering cursor and cursor art order (2026-12-14)

- **Runtime cursors.** `client/js/battle/gather-cursor.js` owns `gatherCursorState` (pure: `far` when distance > 1, `blocked` when AP < cost, `ready` otherwise, `null` when not hovering/idle), `gatherCursorKey` (`wild_mushroom`/`wild_herbs`/`crate`, unknown forageables fall back to mushroom), `gatherCursorUrl`/`gatherCursorCss` and `gatherCursorPreloadUrls`. Runtime frames are `client/assets/cursors/gather/<key>_{far,blocked,ready_0..3}.png` (32×32, hotspot `2 2`), generated by `scripts/gen_gather_cursors.py` from the existing item/obstacle icons. `battle-map.js` sets `data-gather-cursor` and the `--gather-cursor` CSS variable on `.battle-map-shell` while hovering a forageable patch or mine crate in idle mode; `ready` cycles 4 frames every 140 ms, `far`/`blocked` are static; `clearGatherCursor()` runs on leave, mode change, redraw and after the target is collected. CSS `.battle-map-shell[data-gather-cursor] .battle-map-svg { cursor: var(--gather-cursor, pointer) }` with descendant `cursor: inherit` overrides the pointer rules. Hints use `ui.battle.forage.hint_{ready,far,no_ap}`.
- **Art order.** `art_extraction/46-cursors-static-and-animated.md` is the ready-to-paste order for two 1:1 2048×2048 sheets: static cursor atlas (far/blocked for mushroom/herbs/crate + default/blocked pointers, 8 used + 8 reserve) and animated gather atlas (3 loops × 4 frames + reserve). Cutting uses `cut-grid --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe`; filenames match `gatherCursorUrl()` so replacing the runtime frames needs no code changes. Built-in image generation is unavailable (API balance), so the prompts are prepared for Qwen/Kimi chat.
- Tests: `tests/client-battle-cursor.test.js` pins the state transitions, frame URLs/cycling, all 18 PNGs (32×32) and the CSS hook.


## v0.72 hostile faction cities and murderer/outlaw marks (2026-12-15)

- **Hostile cities.** `server/game/world/hostile-city.ts` (`isFactionHostile`, `hostileCityController`, `buildHostileCityDefenders`). A character with a territorial `faction_id` traveling into a `type: 'city'` whose effective controller is an enemy faction (not the same faction and not an ally; `allyId` is symmetric) is attacked on arrival instead of arriving peacefully. The battle gets two `<controller>_patrol` guards scaled to the city's upper level band plus up to two local actors of the controller faction (one resident is promoted to the controller if the cast has none), `context.hostileCityId`/`hostileCityFactionId` and `patrolLevel`; it does not set `factionVictimId` (self-defense). Neutral characters, the same faction and allies enter normally. `/api/travel` returns `hostileCity { cityId, factionId, nameKey, factionNameKey }` together with `battle`; the client already opens `result.battle`. `/api/location/:id` exposes `hostileCity` and the battle log gets `battle.log.hostile_city_attack`.
- **Outlaw mark.** `characters.outlaw_until` and `world_agents.outlaw_until` (schema + explicit `openDb()` migrations for old saves) store an ISO expiry (`OUTLAW_DURATION_MS = 1h`). `server/game/entities/outlaw.ts` owns `markCharacterOutlaw`, `markAgentOutlaw`, `isCharacterOutlaw`, `isAgentOutlaw`, `defeatedPeople` and `recordPlayerMurders`. Killing an enemy person (enemy player or a ref starting with `actor_`/`agent_`/`garrison_`, or a `*_patrol` ref; ordinary human-tagged mobs such as bandits do not count, see v0.81) in a won battle calls `recordPlayerMurders` from `sync.ts` (host and joined winners), marks the character outlaw and appends `player_kill` to `world_feed`. An agent tick that kills another agent marks the winner via `markAgentOutlaw` (existing `agent_kill` feed line); an agent that kills the player in a lost battle is also marked and gets an `agent_kill` line with `targetName`. Defeat clears the player's outlaw mark.
- **Attack penalty bypass.** `/api/agents/:id/attack` checks `isAgentOutlaw(agent)`; when true it does not set `battle.context.factionVictimId`, so no reputation/heat/contract penalty is attached. It returns `outlaw: boolean`. `/api/location/:id` agents carry `outlaw`, and the player row carries `outlaw`.
- **Chronicle and nearby UI.** `feed.js` renders `player_kill` as `ui.feed.player_kill`, accepts `targetName` fallback in `agent_kill`, and paints `player_kill`/`agent_kill` rows with `.tone-murder.feed-murder` (dark flashing `outlawFlash` CSS). `nearby-panel.js` adds `.actor-outlaw`, the `ui.location.players.outlaw_short` label and the `ui.location.players.outlaw` tooltip line for outlaw agents/players.
- Tests: `tests/v072-hostile-city-outlaw.test.ts` (faction hostility, arrival battle with guards + locals, neutral/ally safety, player/animal kill marking, sync integration, bot tick marking, outlaw attack without `factionVictimId` vs normal penalty) and the chronicle/nearby cases in `tests/client-screens.test.js`. Counts: 183 test files / 1800 tests, 5521 i18n keys.


## v0.74 notebook blueprint pages (2026-12-15)

- **Fantasy scrolls replaced.** Every one-use recipe item (278 `type: "recipe"`) is now a 96×96 squared-notebook page with a ballpoint-pen sketch of the item its recipe produces: `/assets/icons/loot/scroll_<outputItemId>.png`, unique per scroll. The four shared parchment icons are deleted. `scripts/gen-notebook-blueprints.py` derives each sketch from the output item's `iconImage` and is deterministic/idempotent; `scripts/add-recipe-icons.py` only rewrites `iconImage` paths. `scripts/recut-item-icons.py` no longer contains the old scroll-atlas block (it must not recreate the fantasy icons if `import/atlas_recipe_scrolls.png` reappears).
- **Sketches and paper.** `client/assets/icons/sketches/<itemId>.png` (96×96 transparent ink sketches for all 392 recipe outputs) and `client/assets/craft/notebook_paper.png` (256×256 tileable squared paper). Rarity/tag styles: `uncommon` blue pen, `rare` blue pen + tape, `epic` red-brown pen + coffee ring, `blueprint`/`faction:*` graphite-blue pen + staples.
- **Expanded blueprint UI.** `buildOutputPanel` in `client/js/screens/craft.js` uses `outputSketchIcon` (`.craft-output-sketch`, 72×72) via `spriteIcon` with fallback to the normal item icon. `.craft-output` in `client/css/style.css` is now a notebook sheet: paper tile, red margin line, dark ink text colors, class chip color overrides. Expanding any recipe shows the produced item as a sketch on that sheet.
- **Docs and tests:** contract in `art_extraction/55-notebook-blueprint-pages.md`; doc 34 is marked superseded. `tests/v074-notebook-blueprints.test.ts` pins 392 sketches, 278 unique scroll pages, 96×96/256×256 sizes and the CSS/JS hooks; `tests/client-screens.test.js` and `tests/client-golden.test.js` expect the sketch source in the expanded output. Current icons: 422 equipment, 327 loot 96×96 (including the 278 scroll pages), 10 loot 32×32.


## v0.75 weapon upgrade attachment schematic (2026-12-15)

- **Upgrades tab is a schematic, not a flat row list.** `renderUpgrades` in `client/js/screens/craft.js` shows `.upgrade-weapon-list` (one `.upgrade-weapon-pick` per upgradable weapon, first selected by default, click switches) and the selected weapon's `.upgrade-schematic`: a 96×96 weapon icon on the left and `.upgrade-slots` on the right. Firearms show three slots, melee only the accuracy slot the server returns.
- **Slot visuals.** `UPGRADE_SLOTS` maps `accuracy` → `muzzle`, `range` → `scope`, `magazine` → `magazine`. The final art (v0.76) is nine 96×96 variants `client/assets/icons/upgrades/<part>_<1..3>.png`, cut from the 3×3 atlas 56; the single-icon placeholders and the old `scripts/gen-upgrade-attachments.py` are gone. Every `.upgrade-slot` shows the icon for `quality = min(3, level + 1)`, stat title, `ui.craft.upgrade.slot.*` attachment name, `ui.craft.upgrade.quality`, level pips, current→next summary, cost and upgrade/max control.
- **CSS/i18n.** `.upgrade-schematic`, `.upgrade-slots`, `.upgrade-slot`, `.upgrade-pip`, `.upgrade-weapon-pick` live in `client/css/style.css`; ≤1100 px stacks the schematic. New keys `ui.craft.upgrade.schematic` and `ui.craft.upgrade.slot.{accuracy,range,magazine}` in both dictionaries; the hint now tells the player to pick a weapon. Contract: `art_extraction/56-upgrade-attachments.md`.
- **Tests:** `tests/v075-upgrade-schematic.test.ts` (three 96×96 PNGs + CSS/JS hooks) and `tests/client-screens.test.js` (three slots and icons, slot part labels, weapon switching, `upgradeItem` call). Counts: 186 test files / 1809 tests, 5525 i18n keys.


## v0.76 upgrade quality art and combat decals (2026-12-15)

- **Upgrade quality icons.** `import/upgrade_attachments_atlas.png` (3×3 2048×2048) is cut into `client/assets/icons/upgrades/{magazine,scope,muzzle}_{1,2,3}.png` (96×96). `craft.js` maps `UPGRADE_SLOTS[stat].part` and selects `quality = min(3, option.level + 1)`: level 0 shows quality I, level 1 quality II, a maxed level 2/3 slot quality III. `.upgrade-slot-quality` prints `ui.craft.upgrade.quality`; the old single `magazine.png/scope.png/muzzle.png` and `scripts/gen-upgrade-attachments.py` were deleted. Atlas contract/cut command/prompt: `art_extraction/56-upgrade-attachments.md`.
- **Combat decals.** `import/combat_decals_atlas.png` (4×4, 12 used panels) is cut into `client/assets/fx/decals/*.png` (12 × 64×64). `IMPACT_DECALS` / `decalFor(kind)` in `client/js/battle/weapon-effects.js` maps bullet/sniper → `bullet_hole`, shotgun → `shrapnel_scatter`, gauss → `crack_web`, laser → `burn_scorch`, plasma → `acid_splat`, flare → `scorch_mark`, rocket → `explosion_crater`, grenade → `slag_pile`, melee → `blood_splatter`. `appendImpactMark` in `hex-render.js` appends `<image class="fx-decal">` with a per-decal scale (bullet hole 1.05×, crater 2×); the old procedural marks remain only as the fallback for kinds without a decal. `oil_spill`, `footprint_mud` and `spore_dust` are runtime art waiting for future status/ability consumers. Doc: `art_extraction/52-combat-decals-and-vfx.md` has the status/mapping note.
- **Tests:** `tests/v076-combat-decals.test.ts` pins the 12 files, sizes and mapping hooks; `tests/client-battle-effects.test.js` expects `explosion_crater` / `bullet_hole` SVG `<image>` elements; `tests/v075-upgrade-schematic.test.ts` now pins nine upgrade icons, no old single icons, and the quality label. Counts: 187 test files / 1811 tests, 5526 i18n keys.


## v0.77 graceful shutdown with open websockets (2026-12-15)

- **Bug.** `tw> stop` printed «Остановка сервера...» and then hung; Ctrl+C produced exit 130 and the launcher's generic «Сервер завершился с ошибкой» message. There was no stack trace because the server did not crash. The player channel (`server/ws/player.ts`) had no close handling at all, so an open `/ws/player` kept Fastify's HTTP server alive. Battle/lobby only had `onClose`, which runs after the server stops, so they could hang the same way.
- **Fix.** Every websocket plugin (`player`, `battle`, `lobby`) now registers `preClose`: it removes its `upgrade` listener and `terminate()`s its sockets before Fastify closes the server. `onClose` remains only for `wss.close()`. `fastifyOptions()` sets `forceCloseConnections: true` for keep-alive HTTP sockets.
- **Regression test:** `tests/v077-server-shutdown.test.ts` starts Fastify with the real player plugin, registers an account/character, opens a real `/ws/player`, and asserts `app.close()` resolves within 3 s. Counts: 188 test files / 1812 tests, 5526 i18n keys.


## v0.78 melee damage upgrade instead of accuracy (2026-12-15)

- **Why.** Boosting "accuracy" on a knife or club made no sense. Melee weapons (`weaponCategory: 'melee'`) now have one upgrade slot, `damage` (sharpening / reinforcement / trauma spikes), with `damagePerLevel: 10` percent per level in `battle.json itemCondition.upgrades` (schema `damagePerLevel`). Each level multiplies both damage bounds in `effectiveWeapon` (`server/game/items/condition.ts`).
- **DB/API.** New `upgrade_damage` column on `inventory` and `bank_items` (schema + explicit `openDb()` ALTERs; `InventoryRow`/`BankRow`/condition/serialization carry `upgradeDamage`/`damage`). `upgradeOptionsFor` returns only `{ stat: 'damage', maxLevel: 3, perLevel: 10, unit: 'percent' }` for melee; `POST /api/inventory/upgrade` accepts `damage` only for melee and rejects `accuracy` on melee / `damage` on firearms. `setItemUpgrade` supports `damage`. Legacy melee `upgrade_accuracy` rows are converted to `upgrade_damage` on boot by `migrateLegacyMeleeUpgrades` (`server/game/items/migrate-upgrades.ts`, called from `server/index.ts`).
- **Client/UI.** `UPGRADE_SLOTS.damage = { part: 'melee', partKey: 'ui.craft.upgrade.slot.damage' }`, order starts with `damage`; slot icons `/assets/icons/upgrades/melee_<quality>.png` (fallback to equipped item icon), quality = `min(3, level + 1)`. i18n `ui.inventory.upgrade.damage` (Урон/Damage) and `ui.craft.upgrade.slot.damage` (Заточка и шипы/Sharpening and spikes). Inventory detail prints `Урон +N%` via `damagePerLevel`.
- **Art.** `client/assets/icons/upgrades/melee_1..3.png` (96×96) are temporary procedural icons from `scripts/gen-melee-upgrade-art.py`: sharpened blade / notched spine + plate / heavy spikes + brass guard. Replace with a generated atlas later if desired; doc 56 updated.
- **Tests:** `tests/v078-melee-damage-upgrade.test.ts` (damage option, effective damage growth, rejection matrix, migration in inventory + bank), client melee slot test in `tests/client-screens.test.js`, `tests/v075` now checks `melee_1..3` too. Counts: 189 test files / 1816 tests, 5528 i18n keys.


## v0.79 battle viewport fit and decal layer (2026-12-15)

- **Impact decals under tokens.** Art 52 decals used to be appended to `.battle-fx-layer`, an SVG overlay above the map, so a bullet hole/crater image covered the targeted participant. `hex-render` now keeps `impactDecals` (max 80) and renders them into `.battle-decal-layer`, a `<g>` appended to `.battle-map-svg` after the hex/terrain layers but before obstacles, crates, forage and participant tokens. `draw()` rebuilds the SVG, so the marks are re-appended from the data array. Procedural fallback marks stay in the fx overlay only for kinds without a decal.
- **Viewport-fit battle board.** `battle.css` now makes `body:has(.battle-screen)`/`.screen`/`#screen-root`/`.battle-screen`/`.battle-layout` fill `100dvh` with `overflow: hidden`; `.battle-map-shell` is a flex column, `.battle-map-wrap` is the flexing horizontal scroller, and `.battle-map-view`/`.battle-map-svg` are sized by height with `width: auto !important` (overriding the natural pixel inline sizes `hex-render` writes for wide maps). The field therefore scales to the window height, keeps horizontal scroll for wide maps, and the command bar never needs a page vertical scroll. `.battle-floating-layer` is forced to 100% so damage labels follow the scaled view.
- **Compact commands.** Under `max-height: 1180px` the four `.battle-group`s sit in one row (`flex: 1 1 0`, buttons wrap inside a group) instead of four stacked rows; at ≤1100 px they pair 2×2. Quickbar and command padding stay compact.
- **Hover must not rebuild the board.** The `onHexHover(null)` branch in `battle-map.js` used to call `redraw()`, so leaving the field for the quickbar or moving between adjacent hexes rebuilt the scaled map and made the viewport jump. It now only calls `clearGatherCursor()` and clears `hintEl`; `setHover()` updates outlines in place. Do not put a full redraw on hover paths.
- Tests: `tests/v079-battle-layout.test.js` pins the viewport/scaling, one-row rules and the no-redraw-on-hover contract; `tests/client-battle-effects.test.js` pins `.battle-decal-layer` and its DOM position before `.participant`. Counts: 190 test files / 1819 tests, 5528 i18n keys.


## v0.80 hover layout stability and animated monster walk (2026-12-15)

- **Why the board still jumped on hover.** `.battle-hint:empty { display: none }` in `style.css` collapsed the hint line whenever a hover hint was cleared (leaving the field) or appeared (hovering a hex). Because the map is height-fitted to the remaining viewport, every hint toggle resized the map and shifted the whole board under the cursor. `battle.css` now reserves one fixed `1.3em` line for `.battle-hint` (and `:empty`) inside the battle screen with `nowrap` + ellipsis; the hover handler also ignores the `mouseout` that fires when moving straight to a neighbouring hex (`relatedTarget.dataset.hex`), so the hint/gather cursor no longer flickers between hexes. Do not restore a collapsing hint line in the battle layout.
- **Animated monster walk.** Animated mobs (`mobAnimation`) were started at `movePath[0]` but only humanoid NPCs had a path tween, so the token sat on its old hex while the walk clip played in place and snapped to the destination on the next unrelated redraw. `hex-render` now calls `animateMobPath()` for them from the post-append section alongside `triggerMobClip('walk', …)`; the clip trigger moved after `svg.append(g)` so the first walk frame is written to the attached node.
- Tests: `tests/v079-battle-layout.test.js`, `tests/client-mob-sprites.test.js` (animated mob tween). Counts: 190 test files / 1823 tests, 5528 i18n keys.


## v0.81 stable battle error line and outlaw scope (2026-12-15)

- **Rejected clicks resized the board.** `.battle-error` was hidden/shown inside `.battle-actions`, so clicking an empty hex without AP or a reload that returned an error (and the next `clearError()`) changed the action panel height, rescaling the viewport-fitted map and visibly jumping the whole wide board (including its horizontal scroll position). `battle.css` now reserves one fixed `1.3em` line for `.battle-error` in the battle screen; the `hidden` state only sets `visibility: hidden` while the element still occupies its line. Any new always-present status line in battle actions needs the same treatment, or the map will rescale whenever it toggles.
- **Outlaw marks no longer fire for ordinary human-tagged mobs.** `defeatedPeople()` in `server/game/entities/outlaw.ts` used `tags.includes('human')`, so killing bandits/cultists/marauders (including defending the stalker in `solo_stalker_ambush`) marked the character outlaw and posted a dark `player_kill` chronicle row. People now means enemy players, location actors (`actor_`), simulated players (`agent_`), garrisons (`garrison_`) and faction/guild patrols (`*_patrol`). Defending an ally from bandits is not murder; the chronicle no longer spams player_kill for regular bandit fights.
- Tests: `tests/v072-hostile-city-outlaw.test.ts` (actor marks, bandit does not; sync integration uses an actor), `tests/v079-battle-layout.test.js` (reserved error line). Counts: 190 test files / 1825 tests, 5528 i18n keys.


## v0.82 dismantling anywhere (2026-12-15)

- `POST /api/inventory/dismantle` no longer requires a workshop/crafting location; it works from any location, and `GET /api/inventory` reports `workshop.canDismantle: true` everywhere. `workshop.available` stays city-only for repair/upgrade. The client dismantle button is now disabled only by `canDismantle` (item rules: equipped/bound/last backpack/resource/recipe/partial ammo are still rejected server-side). The leftover `ui.inventory.error.not_in_workshop` key is unused but kept for dictionary compatibility.
- Tests: `tests/v082-dismantle-anywhere.test.ts` (road dismantle succeeds, equipped/resource still rejected). Counts: 191 test files / 1827 tests, 5528 i18n keys.


## v0.83 persistent decals do not replay the impact animation (2026-12-15)

- `appendDecalMark()` tags persistent ground decals with `fx-impact`, and `.fx-impact { animation: impact-in 180ms ease-out }` replayed on every `draw()` because the map SVG is rebuilt on each redraw (clicking hexes, mode changes). That made every blood splatter/bullet hole fade in together. `battle.css` now sets `.battle-decal-layer .fx-impact { animation: none; }`; transient impact marks outside the decal layer still use the fade-in.
- Tests: `tests/v076-combat-decals.test.ts` pins the no-animation rule. Counts: 191 test files / 1827 tests, 5528 i18n keys.


## v0.84 rat missions are elimination and no field shake on hits (2026-12-15)

- **`clear_warehouse`, `start_medic_shift` and `rusty_factory_shift`** had `objective: survive`, so their descriptions promised clearing rats/bandits but passing end-turn won the mission without a shot. Their `objective` block is removed (default `eliminate`); only the genuine defence missions `caravan_escort` and `caravan_long_road` keep `survive`.
- **Survive round counting:** `checkBattleEnd` evaluated `survive` on every caller, including the player's `endTurn` before the enemy phase; and `missionObjectiveMet` used `round >= rounds` after the increment, so a 3-round defence ended after 2 skipped turns. `checkBattleEnd` now takes `endOfEnemyTurn` and only awards survive victory from the runEnemyTurn call after mobs act; `missionObjectiveMet` uses `round > rounds` as a safety check. Each required enemy turn must actually happen.
- **Screen jump on skipped turn:** incoming hits called `cameraKick(2)` from `playEffects`, translating the whole `.battle-map-wrap` by ±5 px for 0.24 s. With the wide scrolled field that read as the screen jumping when enemies attacked during a skipped turn. Removed `cameraKick(2)`; `impactFlash()` plus hex/damage feedback stay. `cameraKick(1)` on the player's own shot remains.
- Tests: `tests/v054-mission-waves.test.ts` (survive rounds, rat missions stay active after skipped turns), `tests/v066-stealth-missions.test.ts` (caravan survive / rat eliminate stealth), `tests/v079-battle-layout.test.js` (no `cameraKick(2)`). Counts: 191 test files / 1830 tests, 5528 i18n keys.


## v0.85 no screen jumps in battle and survive missions require a full clear (2026-12-15)

- **Battle layout stability.** The battle board is height-fitted by flex, so any in-flow block that changes height rescales the map. Fixed all remaining sources: `.battle-banner` and `.battle-plan` are absolute overlays (no longer squeeze the map on GM events/victory or when queuing tactical chips); `.battle-error` is an absolute overlay above the action panel so rejected clicks never resize the board and long errors wrap fully; `.battle-map-wrap` uses `overflow-x: scroll` so the horizontal scrollbar never appears/disappears on wave growth; `.battle-btn-cost` has a fixed 26 px slot and buttons are `white-space: nowrap`, tactical keeps its icon/badge by updating `.battle-btn-label` instead of `textContent`; `loadWeaponBurst()`/`loadAbilities()` are awaited before the first WS state so cost badges and quickbar slots do not redraw later. All camera shake (`cameraKick`, `data-shake`, CSS shake keyframes) was removed; only `impactFlash()` and hex/damage feedback remain. Wave spawns use `centerOn(hex, 'smooth')`.
- **Survive missions are no longer round timers.** Passing enemy turns never completes `caravan_escort`/`caravan_long_road`: `checkBattleEnd` has no `survive` auto-victory and no round-hold branch, so every wave spawns and must be cleared like an elimination mission. `missionObjectiveMet` only handles `assassinate`; `advanceMissionAfterVictory` treats only `assassinate` as early-ending (survive walks all rooms). `runEnemyTurn` no longer increments the round or logs `round_start` after the battle ends (effect/cooldown ticks still run). Mission objective text (RU/EN) now says outlast every wave and wipe out the enemies.
- Tests: `tests/v054-mission-waves.test.ts` (survive cannot be passed by turns; full 3-wave clear; no post-victory `round_start`), `tests/v079-battle-layout.test.js` (overlays, stable buttons/async loads, no camera kick). Counts: 191 test files / 1833 tests.


## v0.86 market / enlistment-office UX and combined blueprint price (2026-12-15)

- **Shop redesign (EVE-like).** `client/js/screens/shop.js` has a sticky wallet bar, search by name, sort (`default/name/price_asc/price_desc/stock`), department chips with counts, a separate `Контракты` tab (full-catalog item select + order search, `qty × price` total, server error codes, two-step cancel confirmation with refund), quantity inputs on stackable buy rows and sell rows, visible lock reasons in rows, and lot lists rendered as full-width rows under `.shop-row`. Empty departments are kept in the DOM with `hidden` for the legacy all-view but skipped in filtered views. API: `POST /api/shop/:id/sell` accepts `qty` (loops single-unit sales and returns total `price`); `serializeItem` adds `basePrice`; `buyItem` now accepts a player lot even when the shop never stocked the item (no `shop.stock` entry and no `shop_state` row).
- **Enlistment office (WoW-vendor-like).** `client/js/screens/missions.js` has a sticky wallet (army tags + operation tokens + rank), tabs `Операции / Склад / Чертежи`, mission filters all/available/locked, localized kit/reward items with icons and names (server enriches `kit` and `rewards.items` with `nameKey/icon/iconImage`), visible lock reasons, and inline messages. Store/blueprint rows show icons, prices, reasons, busy guards and live balances. Missing error keys `inventory_full`/`needs_backpack` added. Blueprint purchases are ONE combined transaction charging BOTH army tags and operation tokens (`POST /api/missions/blueprints/buy { offerId }` has no `currency`; `buyOfficeBlueprint(db, gameData, offerId)`); UI/API price line and button show both costs. `GET /api/missions` also returns `money`.
- **Faction blueprint browser.** `faction.js` has search, tier filter and “available only” toggle, weapon icon/stats from the API, explicit balance lines (`Жетоны: N (у вас M)`, `Репутация: N (у вас M)`) and visible lock reason text; buy uses the response `character` for `onCharacterUpdated`. `serializeBlueprints` adds weapon stats/icon. `main.js` passes `onCharacterUpdated` into `renderShop` and `renderMissions`.
- Tests: `tests/v065-content.test.ts` (both-currency purchase), `tests/v034-market.test.ts` (lot-only item purchase, multi-unit sell via API), `tests/client-missions.test.js` (localized rewards/kit/lock reason/wallet). Counts: 191 test files / 1836 tests, 5576 i18n keys.


## v0.87 compact craft/bank/contracts/faction windows (2026-12-15)

- **Compact-window invariant.** Trade-like screens stay in a bounded window (`max-width: 1180px`; inner lists scroll at `52-58vh`) and never stretch the page: `.shop-content`, `.mission-missions-tab`/`.mission-store`/`.mission-blueprints`, `.faction-blueprints-list`, `.compact-window` (craft training, contracts). Secondary detail goes into `title` tooltips and small icons instead of tall rows.
- **Craft training.** `renderTraining` has search, `all/unknown/known` filter chips and a compact row grid (`30px 1fr auto auto auto`); each row carries a full title tooltip (name/description/output/level/price/status). `craft-training-list` still owns the single-column tab.
- **Bank.** Search input, type filter select (`all/weapon/armor/consumable/ammo/backpack/misc`), cell title tooltips with qty/condition/stats, a visible equipped-item deposit reason, and compact bank layout; inventory cell canvas remains 92px (do not override `.inv-grid`).
- **Contracts.** Search, status tabs with counters (`Все/Активные/Доступные/Кулдаун`), visible lock reason `.contract-reason`, tooltips for description/rewards, busy guard, two-step abandon confirmation (`ui.contract.button.abandon_confirm`), compact card CSS and `.compact-window` scroll.
- **Faction leave.** Leaving a faction needs a second click (`ui.faction.leave_confirm`); the membership test clicks twice.
- Tests: `tests/client-v087-compact-windows.test.js` (contract tabs/search/visible reason/two-step abandon), existing client-screens/bank/training and faction tests. Counts: 192 test files / 1838 tests, 5597 i18n keys.


## v0.88 graded crafting materials, wood resin/coal and scaled recipes (2026-12-15)

- **New materials:** `leather_medium` (48), `leather_heavy` (240), `steel_ingot` (32), `heavy_alloy` (160), `resin` (12), `coal` (12), all `misc` with `resource` + `crafting` tags and runtime 96×96 icons in `client/assets/icons/loot/` generated by `scripts/gen-wasteland-material-icons.py`. `scripts/migrate-crafting-grades.py` is the one-shot migration of items/recipes/training/quests/i18n (idempotent: exits when `steel_ingot` exists); rerun `scripts/gen-notebook-blueprints.py` after adding recipe outputs.
- **Recipes (402 total, 95 training offers):** `craft_resin` (wood 2 → resin 1), `craft_coal` (wood 2 → coal 1), `craft_leather` (rat_pelt 1 + resin 1 → leather 1), `craft_leather_medium` (level 7: leather 4 + resin 1), `craft_leather_heavy` (level 15: leather_medium 5 + resin 1), `craft_steel_ingot` (level 7: scrap_metal 4), `craft_heavy_alloy` (level 15: steel_ingot 5); plus explosive recipes `craft_grenade_f1`, `craft_smoke_grenade`, `craft_flashbang`, `craft_molotov` using coal. All 7 ammo recipes consume coal. `workshop_basics` grants `craft_resin`/`craft_coal`; new offers are in `training.json`.
- **Gear migration:** every armor/weapon/backpack recipe maps `scrap_metal` → band metal (`scrap_metal` ≤6, `steel_ingot` 7–14, `heavy_alloy` 15+) and `leather` → band leather (`leather`, `leather_medium`, `leather_heavy`). Armor keeps `thread` and gains the band leather (rope replaced by leather); thread counts scale 2→up to 10, metal counts 2→up to 14, armor leather 2→up to 16; weapons add 1/2/3 leather and scale metal 2→10; backpacks scale leather/thread. Input lists are merged and capped at 6. New recipes have sketches in `client/assets/icons/sketches/`; scrolls stay 278 (new recipes are training/instant, not scrolls).
- **Drops (`server/game/battle/resources.ts`):** base five rolls stay and keep pity/death; when the metal roll hits `scrap_metal` it is replaced by `metalGradeFor(level, danger, rng)` with a level/danger quality spread (band weights + danger shift). Animal-like mobs also roll a hide drop of their band via `leatherGradeFor` (chance ~0.35 + level*0.01 + danger*0.02, qty 1–3). `ALL_RESOURCE_ITEM_IDS` drives death resource loss; interludes already use the `resource` tag. `dismantle.ts` knows the new materials (wood salvages resin+coal). `agents.ts` producer seed stock includes leather/resin/coal.
- Tests: counts updated (items 746, recipes ≤402, training 95, sketches 402, scrolls 278), `v05-resources` grade/spread cases, recipe input expectations in `stage-c6c`, `v023`, `v05-new-game`, `v05-ammo-rounds`, `stage-c6a`. Full suite: 192 files / 1840 tests, 5629 i18n keys.


## v0.89 city prosperity, home city and contribution (2026-12-15)

- **Module/DB:** `server/game/world/city-prosperity.ts`; tables `character_home_city`, `city_prosperity`, `character_city_contribution`, `character_city_history`, `city_history` (in `schema.sql`; child/economy table lists updated). `CITY_PERIOD_MS = 15 min` (same as shop restock). City baseline is derived from the existing strategic emulation (`faction_strategy.supplies/morale` and `location_strategy.unrest`), so it now drives `city_prosperity`/`crime` as well as shop shelves. A lazy tick moves prosperity/crime toward that baseline and records `city_history`.
- **Home city:** `POST /api/city/home { locationId }` requires standing in a city and storing one favourite city per character. Home city gives 1.5× contribution and **+10% resource sell price** in `sellItem` (still capped by the anti-arbitrage buy price).
- **Positive contribution:** selling in a city (`recordCitySale` from `sellItem`) and quest/contract claims (`recordCityCivicContribution`, with `world/npcs` passed into `claimQuest`/`claimContract`) add contribution points to total/history and raise prosperity (home bonus applies). Responses include `city` contribution data; shop/quests/contracts UI show numeric `+N вклада · благосостояние X%`; location screen shows prosperity/crime meters, 7-day contribution SVG graph, totals, unlocked goods and next threshold.
- **Crime:** `POST /api/city/:id/patrol` starts a scaled bandit battle (`context.crimeCityId`); victory calls `recordCityCrimeDefense` (lower crime, lower `location_strategy.unrest`, raise prosperity/contribution). Attacking a corsair actor in a city sets the same context; faction actor/patrol battles already carry `factionVictimId`.
- **Negative actions:** patrol/faction-member kills in a won battle (`factionVictimId`, excluding garrison) call `recordCityHostileAction` against the victim faction's cities; capturing a garrison (`applyGarrisonVictory`) calls `recordCityResourceLoss` against the previous controller's cities (extra hit when the target is a city); buying out all resource/consumable NPC stock calls `recordCityShopDepletion` (-7 prosperity, +5 crime, once per city per period). Old `location_strategy`/`faction_strategy` values therefore have real consequences.
- **Prosperity-gated stock:** `applyCityProsperityStock` adds `resin/coal` at 55%, `steel_ingot/leather_medium` at 70%, `heavy_alloy/leather_heavy` at 85% to city shops as extra `shop_state` rows; below threshold NPC stock is zeroed but player-supplied lots/playerStock survive. `buyItem` accepts stocked state rows even when the item is not in `data/shops.json`; `restockIfNeeded` refreshes timestamps of extra rows. Base stock quantities/prices stay untouched, so pinned shop tests remain valid.
- **Daily report:** `GET /api/city/report` returns and acknowledges `takeCityDailyReport` once per city per game day (home city or latest-contribution city): `ui.city.report.valued` / `ui.city.report.idle` + unlocked goods + next unlock; the location screen shows it as a dismissible `.city-report-overlay`.
- Tests: `tests/v089-city-prosperity.test.ts` (home API, sale price/contribution/history, baseline emulation, quest/contract hooks, patrol victory, hostile/mine loss, shop depletion, unlock thresholds/buy, daily report). Counts: 193 test files / 1850 tests, 5665 i18n keys.


## v0.91 city action art strip, helper robots and compact trade fixes (2026-12-16)

- **City card in the rail.** `client/js/screens/city-panel.js` owns the city prosperity card; `nearby-panel.js` appends it directly after `.nearby-panel` in `.right-rail-nearby`. `location.js` no longer appends `.city-panel` or patrol into `.location-actions`. `nearbySignature` includes `loc.city` so the 10s poll updates it. The city screen keeps no vertical page scroll at 1280–1920 widths (empty `.location-action-message`/`.inline-error` are `display:none`).
- **Action strip under the scene.** `.location-stage` wraps `.location-scene` and `.scene-command-strip`; the strip attaches with `margin-top:-1px`, `gap:0`, buttons are `.scene-command-btn` art tiles (48×48 icons, 40×40 below `max-height:720px`). `placeAction()` in `location.js` moves action buttons into the strip; without a scene they fall back into the old `.location-actions` grid. `.battle`/scene untouched.
- **Qwen city icon atlas.** Runtime sprites live in `client/assets/icons/ui/city/` (16 static `<key>.png` + 64 hover `<key>_0..3.png`, 96×96 RGBA). Keys: shop, bank, workshop, missions, arena, contracts, rest, hospital, dungeon, expedition, caravan, garrison, teleport, prosperity, patrol_crime, city_robot. `scripts/extract-city-actions.py` rebuilds them from `import/city_actions_static_4x4.png` and `import/city_actions_hover_8x8.png` by projection runs (the hover rows are vertically compressed, fixed 256px cells drift). Static `city_robot.png` is copied from hover frame 0 because the static source cell carries a Qwen watermark; hover robot frames 2–3 have the low-saturation watermark blob masked under the feet.
- **Hover playback.** `client/js/city-icons.js` exports `CITY_ICON_KEYS`, `CITY_ICON_ALIASES` (old `service_*`/`action_travel` names), `resolveCityIconKey`, `cityIconUrl`, `cityIconFrameUrl`, `preloadCityIconFrames` and `bindCityIconHover`. Hover/focus plays frames 0–3 once at 110 ms each and returns to static; disabled and `prefers-reduced-motion` skip it. `location.js` `makeButton` resolves city keys and adds `city-action-icon`; explicit keys used for garrison (`garrison`) and expeditions (`expedition`). Profession buttons keep profession icons.
- **City helper robots.** `robot_helper` lives in Zarya; `robot_helper_pepel`, `robot_helper_rusty_key`, `robot_helper_soviet_base` were added with `role: "robot"` and aliased `npc.robot_helper_*` name keys. `GET /api/npc/:id` returns `city` (prosperity view) and `cityLocation { id, nameKey, isCurrent }` for robot NPCs in cities. The robot dialog appends the shared city card (`headerIcon: 'city_robot'`); home/patrol work from the dialog and close it before opening a battle.
- **Compact trade fixes.** `.shop-import[hidden], .shop-city[hidden] { display:none !important }`; `.mission-blueprint-row` wraps price under the body; `body .mission-tab/contract-tab/craft-training-filter/mission-filter-btn/shop-dept-btn` beat `ui-textures.css`; `.shop-wallet.panel`, `.mission-wallet.panel`, `.city-report-box.panel` use flat borders; shop notices moved outside the sticky wallet; `scrollTop` preserved around list re-renders in shop/contracts/faction/craft/bank/missions; store order form syncs initially; missing i18n keys `ui.mission.blueprints.bought`, `ui.npc.button.close` added; city report modal only opens in the city screen with dialog role, Escape and scroll.
- **Tests.** `tests/v090-city-robot.test.ts` (robot in every city, NPC API city payload), `tests/v091-city-action-art.test.ts` (80 sprites 96×96 RGBA, wiring), `tests/client-city-rail.test.js`, `tests/client-city-icons.test.js`; counts 197 files / 1869 tests, i18n 5670 keys.


## v0.92 network security, local admin console and battle access (2026-12-16)

- **Locality helpers.** `server/auth/locality.ts`: `isLoopbackAddress`, `isLoopbackHost`, `isLocalRequest` (uses `req.ip`, so trustProxy is respected; falls back to `socket.remoteAddress` for WS upgrades).
- **Fail-closed zero-account mode.** While `accounts` is empty, `authHook` only allows localhost requests (`403 local_only` otherwise) and `resolveUpgrade` in `server/auth/ws-auth.ts` rejects non-loopback sockets. Non-loopback binds log a warning until the first account exists.
- **Bootstrap and registration.** The first account can be created only from localhost or the console (`local_bootstrap_required` for remote). After that, `server.registration` (`"open"` default, or `"closed"`) controls web registration; closed answers `403 registration_closed`, console creation always works. Registration is rate-limited per IP (`20` attempts / 15 min in `server/auth/rate-limit.ts`; `resetLoginRateLimits` clears both maps).
- **Console account admin.** `server/admin/console.ts`: `account list|create|passwd|kick|ban|unban` (logic in exported `runAccountCommand` for tests). `setAccountPassword`/`setAccountBanned` invalidate sessions; `clearAccountSessions` kicks. `accounts.banned` is in `schema.sql` and migrated in `openDb()`; `verifyCredentials` returns `'banned'` (login `403 banned`) and `getSession` refuses banned accounts.
- **LAN launchers.** `start-game.sh --lan` and `scripts/start-game.ps1 -Lan` set `HOST=0.0.0.0` when `HOST` is unset. `data/config/server.conf` keeps the safe `127.0.0.1` default and documents `registration`. `docs/server-config.md` describes the model.
- **Test API guard.** `testingApiAllowed(host)` in `server/api/testing.ts` enables `/api/testing/*` only on a loopback host or with explicit `MCP_TEST_API_ALLOW_REMOTE=1`; `server/index.ts` logs an error and skips registration otherwise.
- **Battle participant access.** `server/game/battle/access.ts` `isBattleParticipant(state, characterId)`. In account mode, non-participants get `403 forbidden_battle` on `GET /api/battle/:id`, `/highlight`, `/action`, `/actions`, `/abandon`, and the battle websocket closes with `4003` before sending state. `/join` is still the intended way to become a participant.
- **Client/i18n.** `client/js/screens/auth.js` knows `local_bootstrap_required`, `registration_closed`, `banned`; keys exist in RU/EN (`ui.auth.error.*`).
- **Tests.** `tests/v092-network-security.test.ts` covers locality, legacy isolation, bootstrap/closed/rate-limit registration, console account commands, ban/password/kick, battle REST+WS participant gates and the testing API guard. Counts: 198 files / 1880 tests, 5673 i18n keys.


## v0.93 illustrated relief world map (2026-12-16)

- **Art sources.** Qwen 4x4 atlases downloaded to `import/map_terrain_atlas_4x4.png` (16 terrain stamps) and `import/map_locations_atlas_4x4.png` (16 location icons), 2048x2048 RGBA. `scripts/cut-map-art.py` clears the watermark band in the bottom-right cell of each sheet and cuts `client/assets/map/terrain/<name>.png` / `client/assets/map/locations/<key>.png` (192x192 RGBA) with `sprite_tools.py cut-grid --canvas 192 --figure-h 184 --align center --despill-fringe`. Prompts and lists are in `art_extraction/57-world-map-relief-art.md`.
- **Relief overlay.** `scripts/gen-map-relief.py` writes `client/assets/textures/map/relief_shade.png` (512x512 seamless FFT hill-shade); the map stretches it over the field with `mix-blend-mode: soft-light`.
- **Client module.** `client/js/map-art.js` owns `TERRAIN_STAMPS`, `LOCATION_ICONS`, `BIOME_BLOBS` / `biomeAtPoint`, `locationArtKey` / `locationIconUrl` (fixed overrides for zarya/soviet_base/pepel/rusty_key/caravan_stop/pine_guard/hunter_camp/pine_forest/sunken_city; faction city fallback; hash-picked mine/ruin/waste variants) and `buildTerrainDecor` (9x9 grid, deterministic mulberry32; per-cell feature clusters built by `grove`/`mountainRange`/`hills`/`outcrop`/`pond`/`duneField`/`ashGrove`, biome features drawn from shuffled bags so mountains and every grove type appear; plus small fillers. Every placed stamp clears locations by 13 world units and road segments by 2.4, stays inside bounds; about 385 stamps, 99% clustered; optionally takes a custom biome function).
- **Map screen.** `client/js/screens/map.js` keeps the 144 `.map-cell` nodes and 4 biome patterns in the DOM for metadata/tests but hides `.map-cells` (`opacity: 0`); visible biomes are a `dirt` base plus three masked layers (`#map-biome-mask-{grass,ash,desert}`, blur 17) using `BIOME_BLOBS`. Relief, `g.map-terrain` stamps (drawn before roads), curved road `<path>` elements with `.map-road-casing`, and location markers follow. Markers are 68px `.map-location` buttons with `.map-location-art`, an optional `.map-location-flag`, and a label pill 13px below; old `.map-location-thumb` and `.map-location-type` are gone. Roads and the route preview share `curveControl`/`curveSegment` (deterministic bow by edge hash). Cluster threshold 56px, declutter 76px, max-zoom fan radius 38px+.
- **Styling.** `.map-location` width/height is 68px in both rules (the late v0.6 block used to reset it to 36px). Biome masks, territory wash (blurred) and hill-shade are CSS/SVG only; no server or data changes.
- **Tests.** `tests/v093-map-art.test.js` pins the 32 runtime sprites (192x192 RGBA), relief overlay, icon mapping over real `data/world.json`, biome points, deterministic stamp clearance and dense clustering (mountains, pine forests, dead trees, >90% of stamps have a neighbour within 16 units); `tests/client-map.test.js` checks art icons, biome layers/masks, relief and curved road path. Counts: 199 files / 1886 tests, 5673 i18n keys.


## v0.94 compact quests/contracts UI and helper robot guide (2026-12-16)

- **Quest log & contract board are compact full-bleed windows.** `body:has(.quests-screen) #screen-root` and `body:has(.contracts-screen) #screen-root` drop the outer `.panel` padding/texture/border, the right rail is hidden, and `.quests-screen`/`.contracts-screen` are capped at 1180px. `.quests-list` and `.contract-list.compact-window` are auto-fill grids (min 440px) inside a bounded scroll area; buttons use flat 1px borders instead of `.btn` textures. Do not restore the old padded `.panel` wrapper or wide single-column cards.
- **Art and tooltips:** quest cards use `client/assets/icons/ui/guide/quest_{prologue,story,profession,faction,side}.png` (`.quest-card-art`), NPC giver portraits (`.quest-giver-portrait`), objective type icons (`.quest-objective-icon`: npc portrait / map / mob sprite / item icon / faction flag) and reward chips with item icons (`.quest-reward-chip`, `.quest-rewards-body` is screen-reader-only text). Contracts classify into `repair | caravan | kill | deliver` (`client/js/screens/contracts.js` `contractCategory`), show `contract_{repair,caravan,kill,cargo}.png` plus the actual repair-target sprite (`.contract-repair-art`), reward chips, kind/status badges and icon tags, without the `.panel` class on cards. Both screens put full text/descriptions in native `title` tooltips (handled by `installThemedTooltips`). Server serializers enrich reward items with `nameKey`/`icon`/`iconImage`, quest fetch objectives with `targetIconImage`, and contracts with `kind`/`targetNameKey`.
- **Helper robot is the guide, not a city-card duplicate.** `client/js/screens/helper.js` exports `buildHelperPanel`/`openHelperModal` with two tabs: `mechanics` (8 cards: combat, survival, city, craft, inventory, travel, quests, factions; content in `ui.helper.mech.*`, 5 points each) and `hotkeys` (groups global / battle / tactical; `HELPER_HOTKEY_GROUPS`, row keys beginning with `@` resolve through `helperKeyLabel`). The city robot NPC dialog (`location.js`, role `robot`) renders `buildHelperPanel()` in a `.helper-dialog` instead of `buildCityPanel`; the city rail card keeps the city prosperity panel and adds an icon-only `.city-helper-btn` (city_robot icon, tooltip `ui.helper.open_tooltip`) that calls `openHelperModal()`. Hotkey reference must stay truthful to `hotkeys.js` and `battle-map.js` (M map, I inventory, W/A/D/X hold aim, E double-press end turn 2.5 s, R reload, 1–6 quick slots, tactical U/Backspace/Delete, Ctrl+LMB ground shot, LMB drag pan, wheel horizontal scroll).
- **v0.94 art:** `import/helper_guide_atlas_4x4.png` (Qwen 4×4, 16 icons) cut by `scripts/cut-helper-art.py` (clears the last cell watermark band at y>=356, `cut-grid --despill-fringe`) into 16 96×96 RGBA icons in `client/assets/icons/ui/guide/`; `import/helper_robot_illustration.png` cleaned via `clean_watermark.py` (box 0.74,0.85,0.995,0.995) → `client/assets/helper/helper_robot.png` 640×640; head crops → `guide/helper_robot.png` 96×96 RGBA and `client/assets/npcs/robot_helper.png` 128×128. Doc: `art_extraction/58-helper-guide-and-quest-art.md`.
- **i18n/state:** new keys `ui.helper.*`, `ui.quest.kind_hint.*`, `ui.contract.kind*`, `ui.quests.subtitle`, `ui.contracts.subtitle` in both dictionaries (5777 keys each). Tests: `tests/v094-guide-compact.test.ts` (art files, reward/objective enrichment) and `tests/client-v094-compact-ui.test.js` (compact DOM/art/tooltips, helper tabs/modal, city rail button); `tests/v091-city-action-art.test.ts` expects `buildHelperPanel` in `location.js` and `city_robot` in `city-panel.js`. Counts: 201 files / 1897 tests.


## v0.95 compact location observation, role trade and raider/mass encounters (2026-12-16)

- **Compact nearby panel:** `client/js/screens/nearby-panel.js` polls every `NEARBY_REFRESH_MS = 3_000` (was 10 s) and keeps a signature with `role/trade/archetype` so role changes repaint. Rows in `client/css/style.css` (v0.95 block) are one dense line: 20px faction badge, `.nearby-line` (dot, `.nearby-name-text`, optional tags, `.nearby-role`, level meta), 18px profession slot, compact 22px icon action buttons (`.nearby-trade`, `.actor-attack`). The old 32px/2-line row rules stay for earlier CSS contract tests; the appended v0.95 rules override sizes. `MAX_COLLAPSED` remains 12.
- **Roles/opportunities:** `server/game/world/nearby-roles.ts` maps actors (`corsair` archetype → `corsair`, profession `trader` → `trader`, profession `scavenger` → `miner`) and agents (`killer` → `raider`, `miner` → `miner`, `producer` or profession `trader` → `trader`). `GET /api/location/:id` serializes `role` and `trade` on actors/agents. The panel shows `.nearby-role.role-*` badges with hint tooltips and a `.nearby-opportunities` summary strip: fight count (raiders/corsairs), trader count (ammo/medicine), miner count (resources at good price). Trade buttons appear when `trade` is true or role is trader/miner (advanced generic agents keep trade).
- **Trade endpoints:** `server/game/world/nearby-trade.ts` owns ammo/medicine/resource classification, actor stock in `meta` (`actor_trade_stock:<actorId>:<15-min window>`; trader 4 offers `medkit/bandage/ammo_light/ammo_medium` at 1.5×, miner 4 resources at 0.8× base), `playerResourceSellItems` and `sellResourceToMiner` (player sells any `resource` stack at 0.65× base, better than the shop counter). `server/api/actor.ts` adds `GET /api/actors/:id/trade`, `POST /trade/buy`, `POST /trade/sell`. `server/api/agents.ts` keeps `/api/agents/:id/trade` and `/trade/buy` but selects `agentOffersForMode` in `agents.ts`: trader agents sell ammo/non-food medicine at 2× (real stock, lazy `ensureAgentTraderStock`), miner agents sell resources at 0.8× and accept player resource sales via new `POST /api/agents/:id/trade/sell`; advanced non-role agents keep generic offers. `seedAgentStock` gives producers bandage+ammo_light and miners scrap/wood/polymer/sulfur. Client api helpers: `sellAgentTrade`, `getActorTrade`, `buyActorTrade`, `sellActorTrade`; the modal is `openNearbyTrade` (role mode subtitle, offers, miner sell list).
- **Raider frequency doubled:** `server/game/items/load-status.ts` centralizes inventory load (`getCharacterLoadStatus`, same capacity/backpack/food/gear math as inventory screen; `overweight = apPenalty > 0`). `server/game/world/encounter-modifiers.ts` returns `raiderMultiplier: 2` when `isCharacterOutlaw(character)` or `overweight` (both still 2, reasons list both), caps via `multiplyRaiderChance`. `rollAgentAmbush`, `rollActorAmbush` and `rollRoadEncounter` accept an optional trailing `chanceMultiplier = 1` (old call signatures unchanged) and cap chance at 0.95. `server/api/world.ts` passes it for actor/agent/road rolls.
- **Mass fights:** `server/game/world/mass-fight.ts` defines `territoryMassFightChance` (0.18 on non-city territory controlled by a hostile faction or when the character is outlaw; 0 for city/safe/forced), `banditMonsterMassFightChance` (0.22 + danger×0.002 capped 0.4) and `buildTerritoryMassFightMobs` (3–4 `${controller}_patrol` mobs scaled to the location's upper level band, `patrolLevel`). Travel rolls owner mass fights before normal encounters and passes `massFightChance` into `rollEncounter`, which escalates to a larger mixed pack (`massFight: true`, count boosted +2/×1.6, mixed chance at least 0.65, capped by `maxPackSize`). Both set `battle.context.massFight = { kind: 'territory_owners' | 'bandits_monsters', ... }`, append a `battle.log.mass_fight` system line, and return top-level `massFight` info. `BattleContextSchema` gained optional `massFight`. `tests/stage7.test.ts` expects the cycling roll to produce a bandit/monster mass fight.
- **i18n/tests:** added `battle.log.mass_fight*`, `ui.location.players.role.*`, `ui.location.role_hint.*`, `ui.location.players.opportunity.*`, `ui.location.players.trade_mode.*`, `trade_sell_*`, `trade_no_resources`, `trade_empty` (5799 keys each). New tests: `tests/v095-nearby-encounters.test.ts` (roles, location fields, multipliers, mass fights including owner travel integration, agent/actor trader+miner trades) and `tests/client-v095-nearby-panel.test.js` (compact rows/roles/opportunities, trade modals buy/sell for actors/agents). Totals: 203 files / 1910 tests.


## v0.96 PvP round timer and server leaderboard (2026-12-17)

- **PvP 60-second round timer (PvP only):** `server/game/battle/pvp-timer.ts` defines `PVP_ROUND_SECONDS = 60`, `isPvpBattle` (player-controlled participants on both sides; solo/coop are untimed), `stampPvpDeadline` (keeps the deadline stable inside one round, resets it on round change, removes it from non-PvP/finished states), `isPvpDeadlineDue`. `BattleStateSchema` gained optional `roundDeadlineAt`. `processBattleAction` stamps the deadline before persisting; `join`/`leave` capture the prior round/deadline and re-stamp (enemy join sets `context.mode = 'pvp'`, a later ally join preserves `pvp`). `expirePvpRound` in `service.ts` appends `battle.log.pvp_timeout` and drives every remaining living player turn through the normal `processBattleAction({type:'endTurn'})` loop, so enemy phase, round increment, battle-end sync and stats run unchanged. `server/ws/battle.ts` schedules one `setTimeout` per PvP battle (`schedulePvpTimer`, `runPvpTimeout`, unref'd, cleared in `closeBattleRoom`/`preClose`), handles WS `{type:'timeout'}` and rejects actions after the deadline with `round_timeout`; `server/api/battle.ts` adds `POST /api/battle/:id/timeout`, lazily expires on `GET /api/battle/active` / `GET /api/battle/:id`, rejects late `/action` and `/actions` with 409 `round_timeout` + current state, and reschedules timers after join/leave/action/actions. Client `battle-map.js` renders `.battle-pvp-timer` overlay (top-right of map shell, pointer-events none) with 200 ms countdown, low-time warning class, WS timeout request at zero with REST `postBattleTimeout` fallback; `battle.css` owns the compact badge style. i18n: `battle.log.pvp_timeout`, `battle.error.round_timeout`, `ui.battle.pvp_timer_*`.
- **Server leaderboard:** `player_stats` table in `schema.sql` + `server/db/player-stats-repo.ts` (`getPlayerStats`, `recordBattleStats` upsert) stores kills, deaths, pvp_kills, pvp_deaths, battles_won, battles_lost. `syncAfterBattle` calls `recordParticipantBattleStats` for every player participant (host, allies, enemy-side PvP players): kills = defeated opposing participants (mobs/players) when not fled; pvpKills = defeated opposing players; deaths = participant hp<=0; pvpDeaths on death; win/loss by side and battle status. `server/game/world/leaderboard.ts` builds entries from all characters: experience = cumulative level-table XP + current xp; killRate = kills/deaths (deaths 0 -> kills); economy wealth = money + inventory item base value + bank item base value; returns `{sort,total,entries[:100],me}` with rank/points and full breakdowns. `GET /api/leaderboard?sort=experience|kills|economy` (`server/api/leaderboard.ts`, registered in `index.ts`) works without a character; when the server has zero characters it falls back to `buildBotEntries` from persistent AI world agents (`isBot`, `nameKey`, archetype role: killer→raider, miner→miner, producer→trader; bot kills derived from archetype/level/aggression, economy includes agent stock value). Client `client/js/screens/leaderboard.js` + route `'leaderboard'` + `#leaderboard-toggle` topbar button (also visible in legacy mode once a character exists) render a compact full-bleed window (no outer panel, hidden rail), sort tabs, bot note/badges, dense rows with portrait/avatar, rank, points and detail tooltips; `client/js/api.js` has `getLeaderboard`.
- **Art:** `import/leaderboard_icons_atlas_4x4.png` (Qwen 4×4) cut by `scripts/cut-leaderboard-art.py` into 16 96×96 RGBA PNGs in `client/assets/icons/ui/leaderboard/` (`trophy`, `experience`, `kills`, `economy`, `timer`, `pvp`, `crown`, `chart`, `shield`, `hourglass`, `chest`, `banner`, `target`, `resources`, `gauntlet`, `compass`). Doc: `art_extraction/59-leaderboard-timer-art.md`.
- **i18n/tests:** added `battle.log.pvp_timeout`, `battle.error.round_timeout`, `ui.battle.pvp_timer_*`, `ui.topbar.leaderboard`, `ui.leaderboard.*` (5829 keys each). Tests: `tests/v096-pvp-timer-leaderboard.test.ts` (PvP detection/deadline/expiry/API timeout, stats sync, three sort modes/ranks/me, bot fallback, 16 art icons) and `tests/client-v096-leaderboard.test.js` (screen sorting/bot fallback/tooltips/CSS + timer UI hooks). Totals: 205 files / 1923 tests.


## v0.97 compact navigation, faction/lobby, unified shop and perks tab (2026-12-17)

- **Top navigation:** `client/index.html` `#game-nav` has `data-nav="faction"` and `data-nav="lobby"` buttons next to quests (icons `nav_faction.png` / `nav_lobby.png` via `.game-nav-icon[data-icon]`). `main.js` `navGroupForScreen`/`navigateFromNav` route them; lobby still refuses to open while `getActiveBattle()` is not 404. The character sheet no longer renders `.char-controls` faction/perks/lobby buttons.
- **Perks tab:** `CHARACTER_TABS` is `overview`, `equipment`, `perks`; `character.js` lazily mounts `renderPerks(panel, { embedded: true })` when the tab is selected. Embedded perks omit the screen header, show `.perks-toolbar` with `perks_header.png` art + points, branch tabs use 32×32 branch art from `client/assets/icons/ui/compact/` and `title` tooltips (`ui.perk.branch_hint.*`). The standalone `perks` route was removed from `main.js`; `renderPerks` still supports direct/standalone rendering for tests. Branch switching keeps all `.perk-*` hooks.
- **Right rail stays:** `main.js` `RAIL_HIDDEN` still excludes every in-game screen. CSS restores the right rail for quests, contracts, leaderboard, faction, lobby and shop (it is hidden only below 1280px by the existing media query) and uses the standard rail-reserved `.screen` layout (`margin-right: 340px` etc.) instead of leaving a 340px dead gap or a `max-width:1180` box squeezed beside a hidden rail. Craft remains the intentionally full-bleed exception.
- **Faction/lobby compact windows:** `faction.js` renders only membership/reputation cards, guild contacts and a compact `.faction-shop-hint` pointing blueprint purchases to the shop — the duplicate blueprint browser was removed from this screen (front-token blueprints are purchased only in the shop «Фракционные» department). `lobby.js` has header art/subtitle (`ui.lobby.subtitle`, tooltip `ui.lobby.hint.*`), no duplicate back button, and a `+` glyph on the create button instead of repeating the lobby icon. Lobby i18n typos (`uiRef.lobby.*`) fixed to `ui.lobby.*`.
- **Unified shop (3 departments, one table):** `shop.js` preloads shop/character/inventory/faction/missions in parallel on reload so department switching is instant with no loading jump. Top-level `.shop-dept-btn` tabs: `regular` (only `itemFaction(entry) === null` rows; faction-tagged shop stock is excluded), `faction` (only the local base city's faction-tagged shop stock + that faction's front-token blueprints from `getFactionState()` via `buyFactionBlueprint`; `localFactionInfo()` matches `shop.locationId` to `baseLocationId`, so `soviet_base` shows Soviet, `pepel` USA, `rusty_key` Europe, `caravan_stop` China, neutral `zarya` shows no faction goods/blueprints with `ui.shop.faction.no_base`), `office` (`getMissions()` store offers via `missionStoreBuy` and rotating office blueprints via `missionBlueprintBuy`, both currencies, expiry, lock reasons). All three departments use the same `.shop-table`/`.shop-row` six-column grid (icon, item+meta, price, stock, requirements, action) via `buildShopTable`/`buildOfferRow`; group titles are `.shop-group-title`, secondary text lives in row `title` tooltips. Duplicate department headers, duplicate hints, repeated money in the office panel and the shop's old city-prosperity strip were removed (the right-rail city card is the single source). `.shop-content` has a fixed bounded height (56vh/620px) and `.shop-notices`/`.shop-hint` reserve one line, preventing layout jumps. `missions.js` now only owns operations/run progress; its Store/Blueprints tabs were removed (legacy CSS class names remain for shop rows and old CSS assertions).
- **Art:** Qwen 4×4 atlas `import/ui_compact_icons_atlas_4x4.png` (2048², panel 16 reserved/watermark) cut by `scripts/cut-compact-ui-art.py` with `sprite_tools.py cut-grid --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill-fringe` into 15 RGBA PNGs in `client/assets/icons/ui/compact/` (`shop_regular`, `shop_faction`, `shop_office`, `faction_header`, `lobby_header`, `perks_header`, `branch_combat/survival/social/military/psi`, `wallet`, `office_store`, `office_blueprint`, `faction_tokens`). Contract: `art_extraction/60-compact-ui-icons.md`.
- **Faction blueprints are city- and membership-gated:** `server/api/faction.ts` `serializeBlueprints()`/`POST /api/faction/blueprints/buy` require membership in the offer's own faction (`not_member` otherwise) after the existing `not_at_base` check; the shop shows only the city's faction offers/stock (split across the four base cities). Faction blueprint purchase tests set membership explicitly (`tests/v032-faction-blueprints.test.ts`).
- **i18n:** +28 keys (5859 RU/EN): `ui.nav.faction/lobby`, `ui.character.tab.perks`, `ui.shop.dept.*`, `ui.shop.loading`, `ui.shop.faction.stock_title`, `ui.shop.faction.no_base`, `ui.lobby.subtitle/hint.*`, `ui.perk.branch_hint.*`, `ui.perks.points_hint`, `ui.faction.blueprints_in_shop`, `ui.faction.blueprints.error.not_member`, `ui.mission.blueprints.price_short`; mission store/office hints mention the city shop.
- **Shop polish:** on ≥1366px `.shop-table` uses balanced CSS columns (`columns: 2`; header/group/category titles `column-span: all`, rows `break-inside: avoid`) to avoid row-height gaps; faction blueprints are split by horizontal-line category headings (`light`, `medium`, `heavy`, `sniper`, data has all four) and sorted inside each category by required character level (`requiredLevel`, then name); row badges show `Ур. N · Тир T`; faction rows show the notebook scroll icon (`offer.iconImage`, not `weaponIconImage`) and `requirementsMet` gives green `.met` / red `.unmet` on the reputation cell independently of token lock. `/api/faction` blueprints and `/api/missions` office blueprints serialize `type`, `requiredLevel`, `requirements`/`output`, and `materials` (`{ itemId, qty, nameKey }` from the recipe inputs); blueprint tooltips show weapon/armor stats, level, category and materials instead of price/reputation/tier. `ui.faction.blueprints.title` is «Фракционные чертежи» / «Faction blueprints»; `ui.faction.blueprints.materials` is «Материалы» / «Materials».
- **Tests:** `tests/client-v097-compact-ui.test.js` pins nav/art/CSS/rail visibility/faction hint/lobby/embedded perks/unified shop table purchases, city-faction blueprint filtering, tier sort, reputation colors and scroll icons; `tests/client-screens.test.js` updated for the removed `.char-controls`, new tab and regular-vs-faction department split. Full suite 207 files / 1936 tests green.


## v0.98 Integral lab and shop cleanup (2026-12-17)

- **Lab catalog:** `data/lab-blueprints.json` + `server/schemas/lab-blueprints.ts` + `server/game/entities/lab-blueprints.ts` + `server/api/lab.ts` (`GET /api/lab`, `POST /api/lab/blueprints/buy`). It covers all 13 energy/plasma/Gauss weapons; each offer is a one-use scroll (`type: "recipe"`, tag `lab`), a recipe with the weapon gate, a tier, `priceMoney` (army tags, half weapon price rounded to 50), `guildId` (interest circle: `diy_guild` for energy/plasma, `free_stalkers` for Gauss) and `reputation` (`tier * 5`). The shop preloads `getLabState()` and renders a fourth department `lab` ("Научная лаборатория «Интеграл»") grouped by `.shop-blueprint-category` into energy/plasma/gauss sections, sorted by required level; price is shown in army tags and requirements show the circle reputation (green `.met` / red `.unmet`); tooltips show stats, level, weapon category, circle reputation and materials (no repeated price). `scripts/setup-lab-blueprints.py` creates the missing 8 recipes, all 13 scroll items, i18n, prices/guild gates and cleanup; run `gen-notebook-blueprints.py` after it.
- **Only source:** all 13 weapons were removed from `data/shops.json` stock, `craft_plasma_pistol`/`craft_gauss_magnum` removed from `training.json`, `plasma_pistol` removed from `spore_titan` loot, lab scrolls excluded from `officeBlueprintPool` (and stale lab rows are deleted by `ensureOfficeBlueprints`) and from `rollRecipeDrops` (tag `lab`). Full catalog counts after this: 756 items, 410 recipes, 288 recipe scrolls (410 sketches), 93 training offers, 5909 i18n keys RU/EN.
- **Loader invariants:** `crossValidate()` rejects a lab offer with a non-scroll/mismatched recipe/unknown guild/weapon not in the energy/Gauss family/missing coverage of any lab weapon, rejects lab weapons in shop stock and lab recipes in training, and now rejects any foreign-faction weapon/throwable in a territorial faction base shop (or faction-tagged goods in neutral Zarya).
- **Shop layout fix:** `.shop-table` on ≥1366px uses CSS columns instead of a row grid so variable-height rows cannot leave blank half-rows between entries in "Фракционные"/lab lists. The layout still spans both columns for header/group/category titles.
- **Faction shops audit:** `luger_p08` and `cgm1` (Carl Gustaf M1) are tagged `faction:europe` and exist only in `rusty_key_shop` (Europe); every base shop's 38 own-faction weapons match its owner and no foreign-faction weapons are present. The invariant is now enforced by the loader and `tests/v065-content.test.ts`.
- **Tests:** `tests/v098-lab-blueprints.test.ts` (13 offers, scroll/recipe/guild/gate pairing, cleanup invariants, office stale row cleanup, GET/POST purchase gates and result), `tests/client-v097-compact-ui.test.js` (lab department headings/tooltips/price/rep/buy + CSS columns), plus updated counts in `v028/v029/v074/v06-armor-sets/stage-c5/stage-c6c/v03-craft-jobs/v026-workshop`. Full suite: 208 files / 1942 tests green.


## v0.99 combat classes (2026-12-17)

- **Damage types:** `server/game/battle/damage-types.ts` defines `physical`/`energy`/`radiation`; `weaponDamageComponents()` maps plasma-tagged guns to 50/50 physical+energy, energy category to energy, Gauss/ballistic to physical. `applyAction` and mob attacks now call `resolveTypedDamage()` which applies separate defenses per component. `resolveTypedDamage` keeps the exact old physical formula/RNG order for a single physical component.
- **Armor DR/ER/RR:** armor `armor` remains physical DR; data adds per-zone `energyArmor` and explicit `radiationProtection` (populated by `scripts/setup-combat-classes.py`: light ER ×1.15, medium ×1.0, heavy ×0.7, psi ×1.35; radiation scaled by class). `start.ts` sums `equipment.energyArmorValue` and `Participant.radiationResist`; mob `energyResistFlat`/`radiationResist` derive from family tags and level (robot=energy, spore humanoid/undead=radiation; rust_hulk/spore mutants stay physical). `MobAttackSchema.damageType` optional; robots hit energy, spore humanoid/undead hit radiation. `item-stats.js` appends ER/RR to armor cards.
- **Shotguns:** weapon `pellets` (schema default 1; all 14 shotguns set to 8). Shotgun branch in engine fires one shell with N independent pellet hit rolls and per-pellet armor/penetration/zone checks, splits total damage into pellets, applies close-range bonus (`<= closeRangeHexes`) vs far penalty (otherwise, config `shotgun`: close 2 hexes ×1.25 / far ×0.6), spills `floor(pellets/4)` pellets to up to 2 enemies adjacent to the primary target with an accuracy penalty, and uses `LIMB_BREAK_CHANCE × limbBreakMult(2)` per pellet for instant limb breaks. Ammo/charges are spent per shell, not per pellet. `combatStatsText` shows `×N дробин`. Tests: `tests/v099-combat-classes.test.ts`.
- **Gauss:** all Gauss guns now use unique `rail` ammo (`ammo_rail`, 2mm EC; shops stock it; `craft_ammo_rail` teaches at level 9 for 180). Uncharged Gauss shots (no `aim` effect) deal `gauss.unchargedDamageMult` (0.5); an aimed shot consumes the existing `aim` effect and deals full damage. No charge field needed; `item-stats` shows the hint. All five Gauss weapons have doubled damage: `gauss_scout` 44–64, `gauss_rifle` 60–84, `gauss_marksman` 76–108, `gauss_magnum` 92–132, `gauss_annihilator` 110–160.
- **Energy families:** tags `laser` (energy_pistol/rifle/marksman) and `plasma` (plasma_pistol/carbine/repeater/cannon/fusion_lance). `energyFamilies`: laser overheat 4/forced 6/penalty 8 and `armorPierce: 0.25` (25% of target ER ignored); plasma 3/5/10, no pierce (plasma split hits DR+ER). Old `specialWeapons.energy*` values remain as default fallback; the existing plasma overheat test keeps 10 at 3 shots.
- **Machine guns:** all weapons with `mg`/`machine_gun` use per-shot recoil penalty 8 instead of generic burst 5 and apply a `suppressed` debuff (`hitPenalty: 10`, 1 round) on hit. Rocket launchers keep rocket blast/heavy penalties and do not suppress. Config top-level `machineGun`, exposed in `battle_config.ts`. Client effect label `battle.effect.suppressed`.
- **AP consistency:** `scripts/setup-combat-classes.py` normalizes every weapon's `apCost`/`reloadAp` fields to `battle.json` category costs, so the displayed values now match the engine. All 212 weapons checked by `tests/v099-combat-classes.test.ts`; `v05-*` expectations still pass.
- **Counts:** items 757 (`ammo_rail`), recipes 411 (`craft_ammo_rail`), training 94, scrolls 288, sketches 411, i18n 5922 RU/EN. Tests: 211 files / 1975 tests green; `scripts/setup-combat-classes.py` is idempotent.
- **Audit fixes (same day):** shotgun miss/crit/cone/defense regressions, typed-damage RNG/min-floor/radiation fixes, `radiation_immunity` in battle and 100 RR cap, MG tags, `gauss_uncharged` log, energy overheat lasting into the next turn and forced-reload round preservation, energy armor display scaling; office blueprint prices from the output tier and mission blueprint weapon/armor fields; faction/lab scrolls excluded from `rollRecipeDrops`; dismantle uses vendor value (no craft→dismantle profit); miner buyback and AI standing orders capped by `minimumShopBuyPrice`; `takeFromLot` keeps remainders; offers are not marked sold when a cheaper lot fills the purchase; partial ammo/equipment instance metadata preserved through orders and lots (`shop_lots.meta_json`, `addItemInstance`, migration in `openDb`). Tests: `tests/v099-audit-fixes.test.ts`; full suite 211 files / 1975 tests green.
- **Follow-up decisions (same day):** `POST /api/lab/blueprints/buy` (and the catalog `canBuy` reason) requires the character to stand in a city (`not_in_city`; `ui.lab.error.not_in_city`); all faction quest weapon rewards are level-appropriate faction pistols (`soviet_iron` → `pm_pistol`, `soviet_banner` → `pya`, `usa_dominance` → `sw_model10`, `europe_hunt` → `ppk`, `europe_lab` → `cz75`, `china_hunt` → `type64_pistol`, `china_dragon` → `qsz92`; `usa_supply` already gave `m1911a1`); Gauss damage is doubled (see above); shotguns keep the close-range bonus out to 2 hexes; armor quality scales `radiationProtection` (`QUALITY_ARMOR_MULT`) in battle `radiationResist`, `getRadiationProtection` and `effectiveItemForDisplay`, and `item-stats.js` marks radiation buffs/debuffs; MG suppression strength, laser/plasma heat model, physical explosions with molotov burns and no old-save `ammo_heavy` migration stay as designed.

## v1.00 interest-circle membership and contract gating (2026-12-18)

- **Any character can join circles.** Interest circles/guilds (`traders_guild`, `free_stalkers`, `assassins_guild`, `diy_guild`) now have real membership stored separately from the single territorial faction in `character_guild_memberships (character_id, guild_id, joined_at)` (`schema.sql`; table created automatically for old DBs; added to `CHILD_TABLES` in `character-repo.ts`). A character may join any number of circles, with or without a territorial faction, from any location; faction membership is untouched.
- **Fee and API.** `GUILD_JOIN_COST = 15` in `server/data/factions.ts`, re-exported from `server/game/entities/faction.ts`. `POST /api/faction/join { factionId }` now accepts a guild id: rejects a repeated membership with `guild_already_member`, rejects `character.money < 15` with `not_enough_money`, then atomically inserts the membership and subtracts 15 army tags (`characters.money`). The reply carries `character`, `factions`, `membership`, `guildMemberships`, `guildJoinCost`, `reputationMax`. `GET /api/faction` returns `guildMemberships` and `guildJoinCost`; guild entries in `factions` carry `member: boolean` (`getFactionStates`). Territorial `/api/faction/join` and `/api/faction/leave` behavior is unchanged.
- **Circle contracts.** `server/game/economy/contracts.ts` `reputationGate()` checks membership first for any contract whose `factionId` is a guild (`isGuildMember`); without it the contract is locked with reason `guild_member` and `acceptContract` returns `{ ok: false, error: 'guild_member' }`. `claimContract` rechecks the same gate. Reputation gates (`guild_rank`) remain after membership; territorial/profession/repair contracts are unaffected.
- **Client:** `client/js/screens/faction.js` renders guild cards with the joining fee (`ui.faction.guild_join_cost`), a `Записаться` button (`ui.faction.guild_join`) and a joined badge (`ui.faction.guild_member`); joining calls `joinFaction(guildId)` and updates `factions`/`guildMemberships` without changing the territorial faction panel. `contracts.js` renders the new `ui.contract.reason.guild_member` lock text automatically. i18n keys `ui.faction.error.guild_already_member`, `ui.faction.error.not_enough_money`, `ui.faction.guild_join`, `ui.faction.guild_join_cost`, `ui.faction.guild_member`, `ui.contract.reason.guild_member`, `ui.contract.error.guild_member` exist in RU/EN; `ui.faction.subtitle` mentions the 15-tag circle join; 5929 keys total.
- **Tests:** `tests/v100-guild-membership.test.ts` (separate membership, fee/insufficient funds/repeat join, multiple circles plus territorial faction, contract lock/unlock/claim recheck, faction contracts unaffected, character delete cleanup), updated `tests/v06-profession-contracts.test.ts` and `tests/client-faction.test.js`. Full suite 212 files / 1981 tests green; both `tsc`, `validate-data`, `validate-i18n`, Biome green (pre-existing `EVENT_ICONS` warning only).

## v1.01 circle contract ladder and regional world layout (2026-12-18)

- **Merged yesterday's fixes.** `origin/master` commit `a274366` is in the working history: hostile-city guards and territory-owner mass fights set `battle.context.factionVictimId`, so won patrol fights pay front tokens, contract progress, heat and city-prosperity damage; DIY circle contracts no longer carry a blanket engineer requirement. The journal conflict on `docs/journal/2026-12-18.md` was resolved by keeping both the upstream entries and the v1.00/v1.01 entries.
- **Circle contract ladder.** `data/contracts.json`: every circle has basic contracts with `minFactionReputation: 0` and no `professionId` (traders `guild_trade_pepel_supply`, free stalkers `guild_stalker_pine_scouts`, assassins `guild_assassin_soviet`/`usa`, DIY `guild_diy_turret_circuit`/`robot_servo`). Advanced contracts require `minFactionReputation: 25`, `minProfessionRank: 1` and a circle-specific profession: traders `guild_trade_rusty_ammo` → `trader`; free stalkers `guild_stalker_lost_caravan` → `stalker`; assassins `guild_assassin_europe`/`china` → `mercenary`; DIY `guild_diy_caravan_axle`/`truck_plating` → `engineer`. Advanced contracts pay `+8` guild reputation; basic contracts keep their original amounts.
- **Soft reputation cap:** `GUILD_REPUTATION_SOFT_CAP = 25`, `GUILD_REPUTATION_SLOW_GAIN = 1` in `server/game/economy/contracts.ts`. In `claimContract`, below 25 guild reputation basic circle contracts pay their full listed reward; at 25+ they pay only 1 point (very long grind). Profession-gated advanced contracts always pay their full reward. The effective amount is returned in `rewards.reputations`. Membership is still checked before reputation and profession gates (`guild_member`).
- **World layout (61 existing locations reused, no new locations/art needed):**
  - All five cities (neutral `zarya`, capitals `soviet_base`, `pepel`, `rusty_key`, `caravan_stop`) have `levelRange [1, 3]`; this is now enforced by `crossValidate()` in `server/schemas/loader.ts`. Capitals stay in the four corners `(±165, ±165)`, `zarya` at `(0, 0)`.
  - Neutral center: `zarya`, `ash_road`, `old_crossing`, `waste_edge`, `ash_fields` (teleport pad 3 hops from `zarya`, `[1,3]`) and the nine New-Moscow-style mines (`haunted_mine_west`…`ancient_mine`, `mine_entrance`→`deep_mine`→`coal_pit`).
  - Faction trees: Soviet NW (`soviet_base`, landing `quiet_domes` 1 hop, 3-6 belt `pine_guard`/`pine_forest`/`billy_bounce_mine`/`old_lake_mine`, branches `deadly_yohoho`…`svarog_mine` 7-12, high zone `dead_facility` [12,22]); USA NE (`pepel`, landing `bone_yard_outpost` 2 hops, 3-6 belt `bone_yard`/`south_road`/`hunter_camp`, branches `unknown_mine`…`al_maut_mine` 7-12, high zone `obsidian_quarry` [12,22]); Europe SE (`rusty_key`, landing `dead_forest` 1 hop, 3-6 belt `institute_9`/`rusty_factory`, branches `old_hospital` + `deadly_warehouse`…`toxic_caves_mine` 7-12, high zone `sunken_city` [12,22]); China SW (`caravan_stop`, landing `rotten_hollow` 1 hop, 3-6 belt `old_desert_mine`/`deadly_witch_mine`, branches `prospector`…`castle_mine` 7-12, high zone `hell_gate` [12,25]). The four high zones keep the old chain (`dead_facility`→`obsidian_quarry`→`sunken_city`→`hell_gate`) and deep branch mines reach level 12 (`svarog_mine`, `al_maut_mine`, `toxic_caves_mine`, `castle_mine`), keeping v0.52 farm coverage at every level 11-25 and v0.12 max level 25.
  - Teleport validator: pad end must be 1-3 hops from `world.startLocationId`, landing end 1-3 hops from the faction capital, and the landing must have `levelRange [3, 6]`; the old 3-5 ring and neutral-hub 3-12 ring were removed. Eight routes stay in `data/teleports.json` (out/back per faction).
  - Sectors: `data/sectors.json` now has 6 sectors (`central`, `neutral`, 4 faction sectors; `frontier` removed). High zones belong to their faction sector. `data/missions.json` battlefields for Soviet/China offices moved to their regional locations so every mission stays 1-2 hops from its office (`v066`).
  - Every regional tree and the global road graph are acyclic (61 nodes, 60 edges): each faction sector is an internal tree attached through its high zone to the old high-level chain, and neutral corners attach to Soviet through `ash_road`→`pine_guard`. `caravan_stop` (China capital) is now `type: "city"` with the full city service set (hospital/rest/heal, arena, bank, workshop, shop, profession change, missions) while keeping its `crafting`/`bank`/`missionOffice` flags and special map icon/hotspots. Tested in `tests/v100-world-layout.test.ts` (tree/cycle check) and updated `stage-c3`, `v026-workshop`, `stage-c6a`.
- **Expected warnings:** `validate-data` now prints 16 non-fatal `levelRange` warnings (the old 10 plus spawn entries that sit slightly outside the new 1-3/3-6/12-22 ranges: `pine_forest`, `quiet_domes`, `rotten_hollow`, `ash_fields` cave_bat/marauder, `south_road`, `caravan_stop`, `dead_facility`); they are warnings, not errors, and the spawn tables stay untouched for v0.4 content tests.
- **Tests:** new `tests/v100-world-layout.test.ts` (city ranges/edges, pad/landing rings, per-faction near/mid/high zones, graph connectivity), `tests/v100-guild-membership.test.ts` (membership, 15-tag fee, contract ladder, soft cap 25, membership cleanup); updated `v06-profession-contracts`, `stage-c3`, `v051-sectors`, `v052-farm-coverage`, `v038-teleports`, `v072-hostile-city-outlaw`, `stage-c1a`, `v046-strategy`, `client-faction`. Full suite 213 files / 1988 tests green; both `tsc`, `validate-data`, `validate-i18n` (5930 keys), Biome (pre-existing `EVENT_ICONS` warning only).

## v1.02 X4-style standing progression and quest reward errors (2026-12-18)

- **Why.** A level-6 character could reach visible standing 100 with Europe in one evening because territorial reputation gains were raw linear additions (quests alone gave 85+ points). In X4 Foundations faction standing uses a logarithmic −30..+30 relation scale (`rep = 10 × log10(relation × 1000)` above ±5; Friend at +10, Ally at +20, max +30 is a 50-100 hour goal), so early points come quickly and the upper band costs exponentially more actions.
- **Model / cap 40.** `server/game/entities/standing.ts` is the pure rules module. Positive standing is capped at **40** because nothing in the data unlocks above 40; it maps onto X4 +0..+30 with `x4 = display × 0.75` (our 40 = X4 +30, 20 = X4 +15, 10 = X4 +7.5). `character_reputation` gained `progress REAL NOT NULL DEFAULT 0` (schema + explicit `openDb()` migration). Up to 10 raw points the visible value is linear; above 10 it follows the X4 logarithmic curve with `RELATION_AT_SOFT_CAP = 10^0.75/1000` and `STANDING_RELATION_POINTS = 6250`. Raw thresholds: visible 10/15/20/25/30/35/40 need 10/58/172/444/1086/2610/6225 raw points (max is a 50-100 hour goal; the level-6 Europe quest chain of 85 raw points gives visible 17). Negative standings stay linear down to −100. `setReputation()` sets exact visible standing + progress (tests/seeds); `addReputation()` adds positive delta to progress and derives the visible number.
- **Data thresholds remapped for cap 40.** Faction blueprint offers now use `REP_GATE = {3:0, 4:10, 5:20, 6:25, 7:30, 8:40}` in `data/faction-blueprints.json` and `scripts/add-faction-blueprints.py`; all 13 Integral lab blueprints already require 10-40. Every weapon `factionRep` in `data/items.json` (172 rows, previously up to 85) was scaled proportionally into 1-40; `scripts/add-real-launchers.py` TIERS reps updated to 2/5/5/9/16/24/31/38. `server/schemas/lab-blueprints.ts` reputation max is 40. Shop faction discount uses `rep × (0.15 / 40)` so +40 = −15%, −100 = +15% (clamped); faction support chance uses `REPUTATION_MAX` (40). Guild/circle reputation stays linear under the same cap 40 (the contract soft cap 25 / +1 and profession advanced contracts remain).
- **Losses / migration.** Negative deltas apply directly to visible standing (high standing is fragile); floor −100 / ceiling 40. The `openDb()` migration treats old linear `value` as raw progress and recalculates through the new curve, so an old Europe 100 save becomes visible 17 (tested in `tests/v101-standing.test.ts`).
- **Quest turn-in bug.** `client/js/screens/quests.js` `KNOWN_ERRORS` lacked `inventory_full` and `needs_backpack`, so a completed quest rejected because the backpack was full showed the generic data error (and looked like it could not be turned in). Added both codes and RU/EN keys `ui.quest.error.inventory_full` / `ui.quest.error.needs_backpack` for the journal and NPC dialog; a regression test verifies quests still turn in at standing cap 40.
- **UI/tests:** faction card reputation has tooltip `ui.faction.reputation_hint` (RU/EN). `tests/v101-standing.test.ts` covers cap-40 curve shape, compressed gains, level-6 quest chain (17 < cap), direct losses/caps, linear guilds, old-save migration and claiming a quest at rep 40; `client-quests-screen` covers the new error keys; `v05-factions`, `v05-faction-membership`, `v05-test-seed`, `v06-profession-contracts`, `v061-interludes`, `v06-shop-offers` updated for cap 40 / `setReputation`. Counts: 214 test files / 1995 tests, 5933 i18n keys.

## v1.03–v1.06 current contracts (2026-12-18)

- **World agents (v1.06):** `AGENT_COUNT = 250` in `server/game/world/agents.ts` (94 producers, 78 miners, 78 killers; the first 16 slots keep the old cast order). `agent.0.name`..`agent.249.name` exist in both RU and EN i18n. `ensureAgents` seeds an empty DB and tops up legacy saves to 250 by unused name slot without touching existing agents. `ensureAgentTick` passes a per-tick `AGENT_FEED_LIMITS` budget (move 4, sale 3, kill 3, levelup 2, order 2, respawn 3, wipe 2) so 250 bots cannot flood the 500-row `world_feed`; direct calls outside the tick log normally. Agents are always whole: background `simulateFight`/killer skirmishes are abstract (no HP loss or death), `reviveAgentFull` restores full HP, `agentToMob` always starts from `agent.hpMax`, and `pruneAgentMarket(db, now)` deletes agent-only orders (refunding escrow to agent wealth) and bot-sold lots (`seller_id = -1`) older than `AGENT_MARKET_TTL_MS = 6h` without touching player rows. Benchmark harness: `npm run sim:agents` (`AGENT_BENCH_COUNTS` defaults `250,500`).
- **Faction skins (v1.04/v1.04fix):** 12 player armor directories `client/assets/player_{soviet,usa,europe,china}_{light,medium,heavy}/` (35 files each: 30 frames 5×6 + 5 `player_crouch_*`). Faction skins belong to faction patrols/NPCs (`buildMobParticipant` sets `factionId`/`armorClass` by level), never to player participants; `buildPlayerParticipant` must not copy `characters.faction_id`, and `hex-render` always draws `kind === 'player'` with the normal `player_<gender>_<armorClass>` sheet. `agentToMob` uses `agent.hpMax`.
- **High-level mob abilities (v1.05):** every mob with level >= 9 has telegraphed `abilities` (generated by `scripts/add-mob-abilities.py`); every `boss_candidate` at level >= 9 has a `phase > 0` ability. `loader.ts` validates RU/EN keys for mob abilities too. Hex burn abilities (Inferno) create a persistent burning `state.areas` with the ability radius/duration, so entering later also burns.
- **Combat/economy (v1.03, v0.99):** balance sprint scripts (`scripts/balance-sprint.py`, `npm run sim:balance`) and trade perk multiplier caps (buy ≥ ×0.5, sell ≤ ×1.5); five new high-level mobs (levels 11/13/17/21/24, animated mob files); action rate limits (`server/auth/action-rate-limit.ts`) for shop/craft/inventory/trade/battle actions; LAN lobby `lobby:start` launches a shared co-op/PvP battle for 1–5 players. Combat classes v0.99 rules: typed physical/energy/radiation damage and separate DR/ER/RR, shotgun pellets/cone/limb breaks, Gauss uncharged aim penalty and `ammo_rail`, laser/plasma heat families, MG suppression/recoil, AP fields normalized to `battle.json`.
- **Standing (v1.02):** X4-like logarithmic faction standing capped at 40 (`STANDING_SOFT_CAP = 10`, `STANDING_RELATION_POINTS = 6250`, `character_reputation.progress` migration); negative hits apply directly; circles/guilds stay linear and capped at 40. Blueprint/weapon `factionRep` gates were remapped to 0–40.
- **World layout (v1.01):** all 5 cities `[1,3]`; 61 locations / 60 acyclic edges with a per-faction 3–6 → 7–12 → 12–22+ tree; 6 sectors; `caravan_stop` is a full `type: "city"`; teleport validator requires pad 1–3 hops from start, landing 1–3 hops from capital and landing `[3,6]`. Circle contracts: basic ones open after membership, advanced need profession + rep 25, and basic circle contracts pay only +1 above rep 25 (`GUILD_REPUTATION_SOFT_CAP = 25`).
- **Tests (v1.06):** 219 files / 2024 tests green; `validate-i18n` 6190 keys RU/EN; inline `npm run lint` only has the old `EVENT_ICONS` warning.

## v1.20-v1.21 LAN invite and hand-in quest consumption (2026-12-19)

- **LAN invite (v1.20):** `GET /api/lobby/network` returns `{ lanEnabled, port, urls }` with non-loopback IPv4 URLs of the host; `LobbyView.inviteCode` is the first 8 id characters and `lobby:join` resolves an exact id or a unique 4+ character prefix (`resolveLobbyRef`). The lobby screen shows the short code, invite link `/?lobby=<id>` and copy buttons, plus the "invite link or code" join field; a `?lobby=` deep link opens the lobby after login/character selection and auto-joins once. When the server is loopback-only the room warns to launch with `start-game.cmd -Lan` / `./start-game.sh -lan`.
- **Hand-in fetch quests consume items (v1.21):** `QuestObjectiveSchema.consume` (optional boolean) marks fetch objectives whose required items are removed on turn-in (`claimQuest`: `consumeItem` before the reward capacity check; any failed reward fit aborts via `ClaimAbort` and rolls back). Consume is set on `medkit_for_vera`, `metal_for_forge`, `medkit_supply`, `strange_spores`, `soviet_iron`, `usa_supply`, `europe_medicine`, `china_steel`, `facility_core`, both `quarry_supply` objectives and `radio_deal`. The four craft tutorials (`workshop_basics`, `workshop_weapon`, `workshop_armor`, `workshop_backpack`) leave `consume` unset, so the crafted gear stays with the player; `tests/v121-quest-consume.test.ts` pins both groups and the rollback.
- **Nearby right-click party invite (v1.22):** only real LAN player rows (`.nearby-row.actor-lan-row`) open `.nearby-context-menu` with `ui.location.players.invite_party`; AI/NPC/self rows never do. `POST /api/lobby/invite` requires the sender in an open room and an online target (`/ws/player`), pushes `lobby:invite` (`lobbyId`, `inviteCode`, `fromName`, `hostName`, `mode`, `playersCount`) and errors with `not_in_lobby`/`invalid_target`/`target_offline`/`target_in_lobby`/`full`/`lobby_closed`. On the lobby screen the invite is sent directly; elsewhere the client opens the lobby, auto-creates a 5-player coop room and invites after `lobby:created`. The target gets `.lobby-invite-overlay`; Accept opens the lobby with `inviteId` (existing auto-join); Accept is blocked during battle. `player-events.js` has `onLobbyInvite`; `ws/player.ts` has `isCharacterConnected()` and the `lobby:invite` message. Tests: `tests/v122-party-invite.test.ts`, `tests/client-nearby-invite.test.js`, `tests/client-lan-invite.test.js`.
- **Player trade via right-click (v1.23, live window v1.24):** the nearby context menu has `ui.location.players.trade_offer`. `POST /api/trade/open` creates a shared `PlayerTradeSession` (`server/game/world/player-trade.ts`) and opens `.trade-shared-card` for both players: `.trade-other-section` (other side's items + money + ready badge) on top, `.trade-my-section` (own selectable inventory + money) below. Every change posts `/api/trade/:id/selection`, which validates the selection and broadcasts `trade:update { session }` to both over `/ws/player`; any change clears both `ready` flags. Each side confirms with `/api/trade/:id/confirm`; when both are ready `executeTradeSession` atomically swaps items (preserving quality/durability/upgrades/rounds) and nets money, then sends `trade:result accepted`; `/api/trade/:id/decline` cancels for both. `already_trading`, equipped rows, last backpack, empty offers, battle participants, offline targets and duplicate/oversized selections are rejected. Client: `client/js/screens/player-trade.js` (`openTradeCompose`, `openTradeWindow`, `closeTradeWindow`, `showTradeToast`, `tradeErrorText`), `player-events.js` `onTradeUpdate`. Tests: `tests/v123-player-trade.test.ts`, `tests/client-player-trade.test.js`, updated `tests/client-nearby-invite.test.js`; i18n `ui.trade.*` RU/EN.

## v1.72 roles, city siege, international launchers, chance interludes (2026-12-22)

- **Bot roles:** `world_agents.role` (`trader | veteran | guard | civilian | patrol`, `openDb()` migration). `seededAgentRole()`: 10 producers are faction `trader`, the first three killers (`KILLER_BLOCK_START = 50`) are faction `veteran`, every other bot is a `civilian` with `factionId = null`. That is 13 faction citizens out of `AGENT_COUNT = 125` (~10%). `seededAgentFaction()` lets zarya citizens borrow a faction from the faction-city ring so the minority stays exact. `canAgentAttackAgent()` forbids `civilian` vs `civilian`: neutral residents never fight each other, only faction bots and the player.
- **Ambush level rule:** `rollAgentAmbush(..., characterLevel)` compares the **leader** level with the player. A leader at or above the player strikes alone; a weaker leader needs a pack of at least two (`agentAmbushPackSize`). `/api/travel` passes `character.level`; omitting it keeps the old behaviour for tests. Since v1.81 the same rule covers **location actors**: `rollActorAmbush(..., characterLevel)` drops a weaker ambusher that has no same-faction mate in the location, and `actorAmbushGroup()` takes the first mate without the helper coin flip, so a weak lone NPC (e.g. a neutral «Рысь» ur. 4) can no longer jump a stronger player.
- **64 faction patrols:** `ensureFactionPatrols()` seeds 4 factions × 4 groups × 4 bots (189 bots total), group 0 in the capital, group 1 one hop away. Names are `agent.patrol_N.name` reused from `agent.N.name`. `agentBattlePack()` treats a `patrol` leader as a whole group; patrol bots are hostile to the player by faction reputation, like killers.
- **City siege:** `siege_runs` + `server/db/siege-repo.ts`; `BattleContext.siegeRunId/siegeRoom/siegeRooms`. `server/game/world/siege.ts` builds a room: `garrison → citizens+patrol → level-22 captain in the last room`, `siegeRoomCount()` at least two rooms. `POST /api/location/:id/garrison/attack` starts a city siege (safe zone no longer rejects it), `POST .../garrison/next` starts the next room. `sync.ts` advances rooms and settles the capture only in the final room; defeat fails the run. `service.ts` feeds `siegeMobsForState()` into the engine and sync.
- **Safe zones:** every city is a safe zone (`isSafeZoneLocation`), but the siege route, the siege join and the faction strategy keep working. `safeZoneLocationIds()` stays sector-only so strategy can still besiege capitals; never merge the two.
- **LAN siege:** `/api/location/:id` returns `activeBattles[].kind = 'siege'` with `{runId, room, rooms}`, and `/api/battle/:id/join` accepts either side of a siege despite the safe zone. The location screen labels a siege with `ui.siege.button` and `ui.siege.room`.
- **Siege UI:** the attack button moves to the end of the action strip; a city siege opens `askSiegeConfirmation()` (modal `ui.siege.confirm_*`) while a road garrison keeps the old one-click fight. An active run shows a “next wave” button (`ui.siege.room`). `nextSiegeRoom()` lives in `api.js`.
- **International launchers:** `rpg_inter` (tier 2) and `javelin_inter` (tier 7) are neutral copies of `rpg7`/`javelin` (same stats/price/icon art, no `faction:` tag, `factionRep: 0`), built by `scripts/add-international-launchers.py` with workshop recipes, one-use blueprints `recipe_rpg_inter`/`recipe_javelin_inter` (never training — v1.51) and arbitrage-safe inputs. `pickLauncherForLevel()` prefers `international` when no faction is given. Agent launcher carriers roll deterministically by id (~18%, patrol 35%) from level 8.
- **Ranges:** grenades (frag/smoke/flash) 4 hexes, molotov 3 (already burns its hex for 2 rounds at 3 damage), knives and the barrier untouched; launchers grow with tier 7/8/8/9/9/10/11/12.
- **Explosions hurt everyone:** NPC grenades/molotovs/rockets damage every participant in the blast, the same as the player's. `blastHitsAllies()` keeps the AI from aiming at a hex where a teammate stands (both the first and the spread second target). Do not reintroduce a team filter in the engine.
- **Telegraphs stay friendly-safe** by design: a long aimed wind-up lets allies step out, and support nanites follow the caster's biometric tag. The engine comment in `runEnemyTurn` explains it; do not “fix” it into friendly fire.
- **Chance interludes:** `InterludeEffectSchema.chance` + `chanceEffects` (recursive, explicit TS type). The roll happens once per answer and is hidden from the player. Live uses: `smuggler.buy` 20% bandit fight, `mine_collapse.dig` 50% corsair fight. `applyInterludeChoice` takes an optional `rng`.

## v1.25-v1.40 contract summary (2026-12-19)

- **Missions (v1.35-v1.38):** `data/missions.json` has 86 missions (20 authored + 66 generated `level_01_1..level_22_3`, 3 per level 1–22 via idempotent `scripts/add-level-missions.mjs`). Generated missions use `randomized: true`; `missionRoomMobIds` (`server/game/battle/mission-random.ts`) rolls per-run roster/count deterministically from `runId|room|level`. Overleveled characters repeat lower-band missions; `missionScaleDelta`/`scaleMobForMission` (`mission-scale.ts`) raise mobs to character level (cap 22). Completion sets a 2-hour per-character-per-mission cooldown (`MISSION_COOLDOWN_MS`, `getMissionCooldownUntil`), exposed as `cooldownUntil` and rendered live in `missions.js`.
- **Co-op (v1.30-v1.31):** LAN player token animations are tracked per participant id; when the host leaves, `abandonBattle` hands `hostCharacterId` to a living ally so `/abandon` keeps the battle and `/leave` rejects the new host; client uses `isLocalHost`.
- **Combat (v1.32-v1.33):** sniper accuracy holds full accuracy until `plateauAt × effectiveRange` then falls to `spread/100`; `distance.sniper.pointBlank = 1.0`. Energy/ammo audit: re-selecting the same ammo is a no-op; weapon switch clears overheat and resets `energyShots`.
- **HP consistency (v1.34):** city/location refresh uses enriched `GET /api/character` so effective HP/AP/breakdown from gear/sets/food is not overwritten by raw mutation replies.
- **Unique gear (v1.39):** `isUniqueItem`; `addItem` splits unique `qty > 1`; `grantLoot` grants each copy separately with per-copy capacity; `canFitEntries` counts each unique copy; `splitUniqueStacks` boot migration repairs `inventory`/`bank_items`.
- **Soulbound + effective stats (v1.40):** `inventory.bound_to` / `bank_items.bound_to` (schema + `openDb` migration; currently equipped rows bind on boot). `equipItem` sets owner on equip/swap; `unequipItem` keeps it; bank deposit/withdraw preserves it. `isItemBound` (`server/game/items/bound.ts`) blocks the transfer paths only — trade (`bound`), shop sale and dismantle; UI hides bound rows from trade/sell and shows «Принадлежит: {name}» in inventory detail/tooltips/paper doll/bank. Effective stats: `computeEffectiveStatTotals` + `getCharacterStatsView` combine base + gear + armor set + food; used by `equipItem`/`canEquip`, shop `canBuy`/`buyItem` and client shop requirement display, perk requirements (`effectiveStats`), character sheet, battle participant, load status and inventory carry weight. Example: base AGI 4 + full Fox set (+1) meets PM pistol AGI 5.
- **Verification snapshot:** both `tsc` clean; `validate-data` and `validate-i18n` (6657 keys RU/EN) valid; full suite 237 files / 2128 tests with 2 pre-existing unrelated failures (`tests/v096-launcher.test.ts` CRLF, `tests/client-v096-leaderboard.test.js` numeric locale separator); 2126 passed.

