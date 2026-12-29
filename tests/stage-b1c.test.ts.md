Pins perk data structure and playability of the perk trees.

- data/perks.json is schema-valid: 20+ perks, 5 branches, tiers 1-4, unique ids.
- Rank chains reference a lower-tier perk; previousPerks are acyclic; every main branch has a level-10+ ultimate.
- Every perk has ru/en name/description keys.
- Chain gating is reachable within the 9 cumulative level-up points (combat ultimates need tier 3, survival/social ultimates need both tier-3 branches).

Fixtures: pure data/fs suite, no DB or server. Balance-content contract for the perk catalogue.
