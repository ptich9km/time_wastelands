# server/db/craft-repo.ts

Purpose and role: v0.3 persistence for learned recipes (`recipes_known`) and
real-time craft jobs (`craft_jobs`).

## Exports

- `interface CraftJobRow` — id, recipeId, startedAt, finishesAt, output
  (`RecipeOutput` parsed from `output_json`).
- `getKnownRecipeIds(db): Set<string>`.
- `insertKnownRecipe(db, recipeId): boolean` — true when newly inserted
  (INSERT OR IGNORE); callers use it to decide whether to consume a
  one-use recipe scroll.
- `getActiveCraftJob(db): CraftJobRow | null` — the unclaimed job
  (`claimed_at IS NULL`), oldest first.
- `insertCraftJob(db, { recipeId, startedAt, finishesAt, output })` — output
  serialized as JSON so the job outcome is fixed at start.
- `markCraftJobClaimed(db, jobId, claimedAt)` — guarded by
  `claimed_at IS NULL`, so a double claim cannot happen.

## Gotchas

- Corrupt `output_json` degrades to `{ itemId: '', qty: 0 }` — the caller
  gets an unusable output rather than an exception (safe-claim policy).
- All queries are scoped by `activeCharacterId(db)`.
