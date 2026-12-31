# actions.ts

Zod schemas for battle actions — the client → server action contract, validated
before the engine sees anything.

- `ZoneSchema/Zone` — head | torso | arms | legs (aim zones).
- `ActionSchema/Action` — discriminated union: `move`, `throw`, `fireFlare`
  (hex or participant target; at least one required), `shoot` (requires
  `targetId` or ground-shot `to`; ground shots pay only the shot AP), `setStance`,
  `reload`, `useItem`, `switchWeapon`, `selectAmmo` (reloads the magazine from a
  chosen item's own pool), `useAbility`, `openCrate`, `gather`, `flee`, `endTurn`,
  `aim`.
- `BattlePlanSchema/BattlePlan` — 1..32 actions executed server-side in one
  request; the cap blocks an unbounded hostile loop.
- `ActionError` — union of every user-facing failure code (not_your_turn,
  no_ammo, melee_blocked, ability_cooldown, ...); i18n keys live on the client.
- `ActionResult` — ok: `newState` + `logEntries` plus optional side-channel
  payloads the service layer turns into DB writes: `weaponCategoryHit` (skill
  growth — the engine never touches the DB), `crateLoot`, `forageLoot`.

The engine (`applyAction`) returns this result; `service.ts` persists state,
grants loot and increments skills based on it.

v1.99.7: `movePath` action — an array of 1..32 adjacent hexes applied as one
walk (per-step AP, stops on AP exhaustion). Accepted by the WS action handler
and inside tactical plans automatically via ActionSchema.
