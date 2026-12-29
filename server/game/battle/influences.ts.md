# influences.ts

v0.5-fix shared defaults and tick semantics for status influences
(poison/bleed/burn/stun/blind) so the engine, waves and client agree.

- `InfluenceKind`, `INFLUENCE_DEFAULTS` — poison/bleed 2 dmg/round, burn 3,
  stun 1 round, blind −20 hit.
- `InfluenceTick { kind, damage }`.
- `influenceTicks(effects, areaBurn)` — poison and bleed stack additively;
  burn never stacks (max of effect payloads and the area burn).
- `isStunned(effects)` — stun effect, a stun payload (flare) or panic all skip
  the actor's turn.
- `influenceLogTick` keys: `influenceLogKey(kind)` maps to `battle.log.*_tick`
  i18n keys.
- `defaultInfluencePayload(kind, value?)` — payload for a fresh effect.
- `effectNumber(effects, key)` — sum of numeric payload values (re-exported).

Pure helpers over `Effect[]`; the engine applies the ticks at round end.
