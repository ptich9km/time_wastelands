// v0.3: persistence for learned recipes and real-time craft jobs.

import type Database from 'better-sqlite3';
import type { RecipeOutput } from '../schemas/recipes';
import { activeCharacterId } from './context';

export interface CraftJobRow {
  id: number;
  recipeId: string;
  startedAt: string;
  finishesAt: string;
  output: RecipeOutput;
}

interface JobDbRow {
  id: number;
  recipe_id: string;
  started_at: string;
  finishes_at: string;
  output_json: string;
}

function toJob(row: JobDbRow): CraftJobRow {
  let output: RecipeOutput = { itemId: '', qty: 0 };
  try {
    const parsed = JSON.parse(row.output_json) as Partial<RecipeOutput>;
    if (typeof parsed.itemId === 'string' && typeof parsed.qty === 'number') {
      output = { itemId: parsed.itemId, qty: parsed.qty };
    }
  } catch {
    // A corrupt snapshot cannot be claimed safely; the caller gets an empty
    // output and can decide to ignore it.
  }
  return {
    id: row.id,
    recipeId: row.recipe_id,
    startedAt: row.started_at,
    finishesAt: row.finishes_at,
    output,
  };
}

export function getKnownRecipeIds(db: Database.Database): Set<string> {
  const rows = db
    .prepare('SELECT recipe_id FROM recipes_known WHERE character_id = ?')
    .all(activeCharacterId(db)) as { recipe_id: string }[];
  return new Set(rows.map((row) => row.recipe_id));
}

export function insertKnownRecipe(db: Database.Database, recipeId: string): boolean {
  const res = db.prepare(
    'INSERT OR IGNORE INTO recipes_known (character_id, recipe_id) VALUES (?, ?)',
  ).run(activeCharacterId(db), recipeId);
  return res.changes > 0;
}

export function getActiveCraftJob(db: Database.Database): CraftJobRow | null {
  const row = db
    .prepare(
      `SELECT id, recipe_id, started_at, finishes_at, output_json
       FROM craft_jobs
       WHERE character_id = ? AND claimed_at IS NULL
       ORDER BY id
       LIMIT 1`,
    )
    .get(activeCharacterId(db)) as JobDbRow | undefined;
  return row ? toJob(row) : null;
}

export function insertCraftJob(
  db: Database.Database,
  job: {
    recipeId: string;
    startedAt: string;
    finishesAt: string;
    output: RecipeOutput;
  },
): CraftJobRow {
  const res = db
    .prepare(
      `INSERT INTO craft_jobs
         (character_id, recipe_id, started_at, finishes_at, output_json)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(activeCharacterId(db), job.recipeId, job.startedAt, job.finishesAt, JSON.stringify(job.output));
  const row = db
    .prepare(
      `SELECT id, recipe_id, started_at, finishes_at, output_json
       FROM craft_jobs WHERE id = ?`,
    )
    .get(res.lastInsertRowid) as JobDbRow;
  return toJob(row);
}

export function markCraftJobClaimed(
  db: Database.Database,
  jobId: number,
  claimedAt: string,
): void {
  db.prepare(
    'UPDATE craft_jobs SET claimed_at = ? WHERE id = ? AND claimed_at IS NULL',
  ).run(claimedAt, jobId);
}
