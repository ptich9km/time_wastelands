# perks.js

Diablo 2-style perk tree: one branch shown at a time, prerequisite links drawn as SVG paths, rank chains collapsed into one node, detail pane owns description/requirements/take button.

- `renderPerks(root, options)` — options: `onBack`, `onCharacterUpdated(character)`, `initialState.branch`, `onStateChange({ branch })` for route-state persistence, `embedded` (inside the character sheet; drops the header/back). Loads `getPerks()`: `{ available: PerkRow[], takenIds, perkPoints, military?, psi? }`.

Grouping: perks sharing `chainId` merge into one `PerkGroup` with `base`/`active` rows, `rank/rankCount` (roman numerals I–V) and a computed `status` (available/taken/locked). Layout (`layoutBranchWithLookup`) places nodes in a 4-tier grid; tier ≥ 2 nodes are sorted under the average x of their parents (`previousPerks`), producing a parent-aware tree. `createSvg` adds tier lines and bezier links colored by child status.

Interactions: hover/focus highlights the ancestor path (`highlightPath`) and shows a body-anchored tooltip (flips left near the right edge); click selects and fills the detail pane (requirements text uses military rank names); Take → `takePerk(perkId)` and the whole state re-renders from the response. Errors map through `KNOWN_ERRORS` (`no_points`, `taken`, `requirements`, `not_found`).

Gotchas:
- `military` and `psi` branches show a gate banner: military needs rank progress (missions), psi needs a story quest unlock — both come from state, not from `canTake`.
- Perk icons come from a 4×4 atlas via `perkIconUrl` + per-effect file map; branch backgrounds/acents set via CSS custom properties.
- The tooltip is appended to `document.body` and removed on scroll/tab switch — a stale one is cleaned up at render start.
- Branch tab counts (`available/total`) are recomputed from `buildGroups`, not stored.

v1.99.5: rank badges are plain numbers — `group.rank` is the studied count
(`taken.length`, 0 when nothing is learned), the node badge renders on every
chain as "0/1" or "1/3", and rank dots are numbered 1..N instead of Roman
numerals.

v1.99.5 art pass: `CHAIN_ICONS` maps 68 perk chains to dedicated
`/assets/icons/perks/<chain>.png` icons cut from the three generated atlases
(see art_extraction/64-perk-board-art.md); `perkIconUrl(perk, chainId)` prefers
the chain icon and falls back to the effect-type icon / branch art. All board
call sites pass the group id.
