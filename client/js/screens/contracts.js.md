# contracts.js

Repeatable contract board and caravan routes. One screen, one endpoint (`getContracts()`), three actions (`acceptContract`, `claimContract`, `abandonContract`).

- `renderContracts(root, options)` — async; options `onBack`, `onCharacter`, `onCharacterUpdated(character)`.

UI: search box (matches localized name/description/contractId), four tabs with live counts — All / Active / Available / Cooldown. `available` opens by default (v1.26) and shows only contracts that `canAccept` right now; locked ones stay visible under "All" with their reason. Cards carry a category (derived, not stored): `repair` (has `repairTargetId`), `kill`, `caravan` (cargo or a different destination), else `deliver` — driving art, kind badge, and `ui.contract.kind(_hint).<category>` tooltips. Progress bar clamps at 100%; reward chips (money/XP/reputation per faction/item) plus a full-text tooltip; tags for profession+rank, guild, faction, repair info.

Actions: accept/claim via `act()` with a success message, optional city-gain note (`res.data.city.points`) and profession rank-up note; abandon is two-click confirm. Errors map to `ui.contract.error.<code>` (default `not_found`); lock reasons use `ui.contract.reason.<reason>` interpolated with `minLevel`/`minProfessionRank`/`minFactionReputation`.

Gotchas:
- `reputations` (array) supersedes the singular `reputation` shape — both are normalized everywhere rewards render.
- Item names fall back to `item.<itemId>.name` when `nameKey` is absent; cooldown status shows a wall-clock time (no live countdown here).
- Scroll position preserved across re-renders; `contractBusy` serializes actions.
