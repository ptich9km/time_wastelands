# dodge-back.test.ts — companion

Server-side battle suite pinning v0.2-A3: a shot in the back disables the
target's dodge (agility contribution).

- `hitChance` pure math: back angle forces `dodgeTarget 0` and drops the
  agility ratio; front and side keep normal dodge; back still applies the
  running-position penalty and the `leg_broken` injury penalty (injury is not
  dodge).
- Through `applyAction`: a back hit lands on an agile target even at point
  blank; a front shot on the same target can miss on a high roll; a back hit
  logs the disabled-dodge message.

Fixtures: real game data from `data/` (fs) plus real i18n; engine exercised
purely in memory. Gotcha: only the back angle disables dodge — side was
deliberately excluded, do not generalize.
