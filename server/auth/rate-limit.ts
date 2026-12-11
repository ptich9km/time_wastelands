// v0.51: in-memory login throttling for the local server.
// Five failed attempts per IP + login pair block further tries for 15 minutes.
// A successful login clears the pair. No external dependency: the game is a
// single-process Fastify server and the state is intentionally not persisted.

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_MAX_FAILURES = 5;

interface Entry {
  failures: number;
  resetAt: number;
}

const attempts = new Map<string, Entry>();

function key(ip: string, login: string): string {
  return `${ip}|${login.trim().toLowerCase()}`;
}

function prune(now: number): void {
  // Keep the map from growing forever on a long-running local server.
  if (attempts.size < 1000) return;
  for (const [entryKey, entry] of attempts) {
    if (entry.resetAt <= now) attempts.delete(entryKey);
  }
}

export function isLoginBlocked(ip: string, login: string, now = Date.now()): boolean {
  const entryKey = key(ip, login);
  const entry = attempts.get(entryKey);
  if (!entry) return false;
  if (entry.resetAt <= now) {
    attempts.delete(entryKey);
    return false;
  }
  return entry.failures >= LOGIN_MAX_FAILURES;
}

export function recordLoginFailure(ip: string, login: string, now = Date.now()): void {
  prune(now);
  const entryKey = key(ip, login);
  const entry = attempts.get(entryKey);
  if (!entry || entry.resetAt <= now) {
    attempts.set(entryKey, { failures: 1, resetAt: now + LOGIN_WINDOW_MS });
    return;
  }
  entry.failures += 1;
}

export function clearLoginFailures(ip: string, login: string): void {
  attempts.delete(key(ip, login));
}

/** Test hook: isolated test servers share one process. */
export function resetLoginRateLimits(): void {
  attempts.clear();
}
