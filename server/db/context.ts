// v0.4: request-scoped character id.
//
// Accounts own up to 6 characters, so every game query must know which row it
// works with. Instead of threading an id through ~50 entity/repo signatures the
// id travels in AsyncLocalStorage: the auth hook resolves it from the session,
// `onRoute` wraps each handler in `runWithCharacter`, and the repos ask
// `activeCharacterId(db)`.
//
// Tests and scripts never open a store, so the fallback resolves to the oldest
// character row — exactly the single-player behaviour the suite was written for.

import { AsyncLocalStorage } from 'node:async_hooks';
import type Database from 'better-sqlite3';

interface RequestContext {
  characterId: number | null;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithCharacter<T>(characterId: number | null, fn: () => T): T {
  return storage.run({ characterId }, fn);
}

/** The character bound to the current request/handler, or null outside one. */
export function contextCharacterId(): number | null {
  return storage.getStore()?.characterId ?? null;
}

/**
 * Character id for repository queries. Inside a request the store decides:
 * a selected character id, or 0 when the account has not picked one (queries
 * then match nothing). Outside a request (tests, scripts, sim) it falls back
 * to the oldest character — the single-player behaviour those callers expect.
 */
export function activeCharacterId(db: Database.Database): number {
  const store = storage.getStore();
  if (store) return store.characterId ?? 0;
  const row = db.prepare('SELECT id FROM characters ORDER BY id LIMIT 1').get() as
    | { id: number }
    | undefined;
  return row?.id ?? 0;
}
