# sim-balance.ts

v1.03 balance sprint: weapon matrix on the real battle engine.
`npm run sim:balance` (env `SIM_BALANCE_W`, default 25 fights per
cell). For ~30 representative weapons across light/medium/heavy/
sniper/energy it fights reference mobs and prints winrate, rounds
and expected damage per AP, to expose over/under-powered weapons
per gate band.

Internals:
- `MATRIX` — the weapon id list, one or two per gate band.
- `expectedDamage(weapon)` — (avg damage x burst) / apCost.
- `ammoFor(weapon)` — first matching ammo item id.
- `referenceMob(level)` — nearest non-boss, non-elite mob by level
  (hp as tiebreak).
- `main()` — builds fighters via sim.ts helpers, runs the matrix,
  prints the aligned table.

Imports `makeFighter`/`simulate`/`applyPerkBuild`/sim helpers from
./sim; loads data/ at module load.
