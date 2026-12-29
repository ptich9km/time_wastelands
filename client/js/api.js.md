# api.js

Single fetch wrapper for the whole REST API: one exported function per endpoint (auth, characters, world/travel, battle actions, inventory, shop, quests, faction, trades, parental control). Returns `{ status, data }` instead of throwing on non-2xx.

Special machinery:
- Parental-control gate: an earned unspent pass lives in `sessionStorage` (`tw_pc_pass`, per-tab). `gatedFetch()` retries once on `403 parental_control_required`: lazily imports the blocking mini-game overlay, then retries with the `X-Parental-Pass` header. The server spends the pass on success, so the local copy is dropped after an OK.
- `peekParentalPass` / `setParentalPass` manage the stored token; storage failures are swallowed (private mode).

Invariants:
- Screens never call `fetch` directly for game endpoints — everything goes through here so the parental gate and character cookie context stay uniform.
- Endpoints mirror `server/api/*`; adding a server route means adding its wrapper here.
