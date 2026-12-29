# client/js/screens — index

Companion docs for this directory:

- `achievements.js.md` — achievements screen: group tabs, badge cards, newly-unlocked highlights; embeddable in the character sheet.
- `auth.js.md` — login/registration form; session cookie is server-side, errors mapped to i18n keys.
- `bank.js.md` — city bank: two cell grids (bank/inventory), detail card, one-click and custom-quantity transfers.
- `battle-map.js.md` — battle screen: WS state handling, `detectEffects` diffing, panels, input modes, AP costs from state only.
- `battle-result.js.md` — full-screen victory/defeat/fled overlay; loot stacking, death intro phase, timed return button.
- `character-create.js.md` — creation screen: name/gender/portrait crop, 12-point stat allocation with live preview.
- `character-select.js.md` — character list: play (selects on server), two-click delete, 6-character cap, settings entry.
- `character.js.md` — character sheet: stats with breakdowns, skills, buffs, territory; embedded equipment/perks/achievements tabs.
- `city-panel.js.md` — right-rail city card: prosperity/crime meters, contribution graph, settle and patrol actions.
- `contracts.js.md` — contract board: derived categories (repair/kill/caravan/deliver), tabs with counts, reward chips.
- `craft.js.md` — workbench: branch-first recipe cards, timed jobs with claim, training, upgrades and armor plates.
- `dungeon-result.js.md` — dungeon end screen: completed/failed, rewards resolved via the inventory, catalog-based name.
- `dungeon.js.md` — dungeon run: linear room strip or mine grid with adjacency, next/retreat/exit, active-battle gating.
- `expeditions.js.md` — expedition board: three offers, run progress card, 30-minute live cooldown countdown.
- `faction.js.md` — faction screen: territorial join/leave (confirm), guild circles, per-faction stats merged from two arrays.
- `feed.js.md` — world chronicle: sections for events, faction strategy, AI metrics, bosses, caravans, battles, GM log; 15 s poll.
- `helper.js.md` — helper robot guide: mechanics cards + hotkey groups as static i18n data; modal and embeddable panel.
- `interlude.js.md` — interlude card overlay: choices, server-resolved effects report, decline, battle handoff.
- `inventory.js.md` — inventory grid + instance detail card: filters, dblclick equip, drag-to-slot, repair costs, controller API.
- `item-filters.js.md` — shared category filter bar for inventory/shop; tag-based launcher category, view-only filtering.
- `leaderboard.js.md` — server leaderboard: experience/kill-rate/economy sorts, bot fallback entries, own-rank pin.
- `location.js.md` — location screen: hotspots, NPC quests, dungeons, actions, deterministic decor RNG.
- `lobby.js.md` — LAN lobby: WS-driven room state, create/join/ready, invite codes/links, reconnect drops membership.
- `map.js.md` — world map: road-graph travel, BFS route preview and auto-walk, zoom/pan, markers, blockades, context menu.
- `missions.js.md` — enlistment office: operation list with filters, run room strip, rank progress, shared cooldown ticker.
- `nearby-chat.js.md` — docked local chat in the nearby panel: channels, WS push, bot templates, player-name links.
- `nearby-panel.js.md` — right-rail "players nearby" panel: refresh loop, signature-based no-flicker updates, context menu, reputation-gated trade.
- `onboarding.js.md` — prologue guidance helpers: `wake_up` gating, nav highlight, callout skeleton.
- `perks.js.md` — perk tree: branch tabs, rank chains, SVG prerequisite links, hover path highlight, gates for military/psi.
- `player-trade.js.md` — shared trade window: two-sided offers, server-pushed updates, bound-item exclusions, seq guard.
- `portrait-crop.js.md` — portrait crop dialog: pan/zoom canvas math, 128×128 PNG data URL output.
- `profession.js.md` — profession choice/change modal: effect formatting kinds, level gating, paid change flow.
- `quest-tracker.js.md` — right-rail quest tracker: sort order, generation guard, reuses quests.js taxonomy.
- `quests.js.md` — quest log + shared quest taxonomy: chain info, sorts, lock reasons, branching choices, chain continuation.
- `right-rail.js.md` — shared right rail singleton: three fixed slots (nearby/world/quest), rebuild on orphaning.
- `scene-activity.js.md` — activity vignettes: art panel per kind, seed variant, titleKey-based kind mapping.
- `shop.js.md` — shop market: five buy departments (incl. blueprint sources), sell pricing path, buy orders.
- `travel-encounter.js.md` — road patrol modal: faction icon opens attack confirm, handoff to battle.
- `world-panel.js.md` — right-rail world activities: join solo battles from the rail, boss rows, 15 s refresh.

Subdirectory `parental-control/` has its own `index.md`.
