# engine.ts

Stage 5d: the battle action engine — pure and immutable: `structuredClone` in,
new state out, RNG injected, **never touches the DB**. All numbers (AP costs,
config, skills, perks) arrive as arguments; `service.ts` is the only place that
reads skills/perks/config and passes them in. AP costs come from battle.json
`apCosts` copied into `BattleState.apCosts` — no local AP table.

Exports:
- `aimBonusFor(effects)` — flat bonus from aim effects.
- `shootChance(params)` — full hit-chance pipeline for a shot (weapon, distance,
  stance, zone, skills/perks passed in as `weaponSkillBonus` etc.).
- `ESCAPE_ROUNDS = 2`, `inEscapeZone(hex)` — q=0 is the retreat zone; leaving
  costs two round-end turns inside it; `flee` as an action always fails.
- `applyAction(params): ActionResult` — one validated action for the current
  actor (multi-player: `actorId`, defaults to the legacy host). Handles move,
  shoot (targeted + ground), melee, stances, reload/ammo select, items, weapon
  switch, abilities incl. telegraphs (damage/heal ×2; area telegraphs hit every
  opposing-side participant, never the caster's side; NPC explosions DO hit
  their own team), crates, forage, aim, endTurn/round advance. Side effects are
  reported, not performed: `weaponCategoryHit`, `crateLoot`, `forageLoot` are
  side channels the service turns into DB writes.
- `runEnemyTurn(params)` — executes the AI's `decideMobAction` for all mobs,
  rounds/phase transitions, movement trails recorded in `Participant.movePath`
  with one `moveSeq` bump per moving turn (hex-render consumes each path once).
- `battleVictoryXp(params)` — per-dead-enemy XP with elite/golden mults;
  divided by `1 + missionScaleDelta` for overleveled mission repeats.
- `battleHighlight(params)` — reachable/LOS hex sets for the client overlay.

Defeat/loot settlement is NOT here: post-battle HP/XP/loot/ammo lives in
`sync.ts` only.

v1.98: perk hooks in applyAction. The shoot and reload costs subtract the
player's weaponApDiscount for the weapon category (floor 1); useItem healing
multiplies by foodHealMult for foodBuff consumables and medicineHealMult for
everything else, alongside the existing profession healMult and level curve.
The same discount is baked into state.apCosts by buildBattleState — keep the
two in sync.

v1.99.4: player and NPC throws use `hasThrowPath` (any-cover arc, camper
flusher); rockets keep the projectile path check.

v1.99.6: elite kill XP multiplier fallback fixed from 1 to 2 (matching
EliteConfigSchema defaults and applyElite) — elites previously paid double
HP but not double XP.

v1.99.7: `move` and `movePath` share one case: per-step canMoveTo + stance
cost + escape-zone reset. A walk stops when AP runs out (partial ok, min one
step); an unreachable step rejects with no movement. Walks of 2+ hexes publish
`participant.movePath` (start hex first, the mob-route convention) and bump
`moveSeq`; single moves record no route.
