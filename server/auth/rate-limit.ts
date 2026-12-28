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

// v0.92: public registration is throttled per IP (successful and failed
// attempts both count) so a LAN client cannot create endless accounts.
export const REGISTER_WINDOW_MS = 15 * 60 * 1000;
export const REGISTER_MAX_ATTEMPTS = 20;

interface RegisterEntry {
  count: number;
  resetAt: number;
}

const registerAttempts = new Map<string, RegisterEntry>();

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

export function isRegisterBlocked(ip: string, now = Date.now()): boolean {
  const entry = registerAttempts.get(ip);
  if (!entry) return false;
  if (entry.resetAt <= now) {
    registerAttempts.delete(ip);
    return false;
  }
  return entry.count >= REGISTER_MAX_ATTEMPTS;
}

export function recordRegisterAttempt(ip: string, now = Date.now()): void {
  if (registerAttempts.size >= 1000) {
    for (const [entryKey, entry] of registerAttempts) {
      if (entry.resetAt <= now) registerAttempts.delete(entryKey);
    }
  }
  const entry = registerAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    registerAttempts.set(ip, { count: 1, resetAt: now + REGISTER_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

/** Test hook: isolated test servers share one process. */
export function resetLoginRateLimits(): void {
  attempts.clear();
  registerAttempts.clear();
  actionBuckets.clear();
}

// v1.03: lightweight per-session/IP rate limiting for economy and battle
// endpoints. Login was the only throttled surface; LAN clients could spam
// shop/craft/battle POSTs. Limits are generous for normal play (a tactical
// plan is a single request) and only trip on abusive loops.

export interface ActionLimit {
  limit: number;
  windowMs: number;
}

export const ACTION_RATE_LIMITS = {
  battle: { limit: 30, windowMs: 10_000 },
  shop: { limit: 40, windowMs: 10_000 },
  craft: { limit: 30, windowMs: 10_000 },
  inventory: { limit: 40, windowMs: 10_000 },
  trade: { limit: 30, windowMs: 10_000 },
  // v1.90: chat flooding guard — 10 messages per minute per session.
  chat: { limit: 10, windowMs: 60_000 },
} satisfies Record<string, ActionLimit>;

export type ActionScope = keyof typeof ACTION_RATE_LIMITS;

interface ActionEntry {
  count: number;
  resetAt: number;
}

const actionBuckets = new Map<string, ActionEntry>();

export function actionScopeForPath(method: string, path: string): ActionScope | null {
  if (method.toUpperCase() !== 'POST') return null;
  if (path.startsWith('/api/testing/')) return null;
  if (path.startsWith('/api/battle/')) return 'battle';
  if (path.startsWith('/api/shop/')) return 'shop';
  if (path.startsWith('/api/craft')) return 'craft';
  if (path.startsWith('/api/inventory')) return 'inventory';
  if (/^\/api\/(agents|actors)\/[^/]+\/trade/.test(path)) return 'trade';
  if (path === '/api/chat') return 'chat';
  return null;
}

/** Returns true when the request is allowed, false when the bucket is full. */
export function consumeActionRateLimit(
  scope: ActionScope,
  identity: string,
  now = Date.now(),
): boolean {
  const { limit, windowMs } = ACTION_RATE_LIMITS[scope];
  const key = `${scope}|${identity}`;
  if (actionBuckets.size >= 5000) {
    for (const [entryKey, entry] of actionBuckets) {
      if (entry.resetAt <= now) actionBuckets.delete(entryKey);
    }
  }
  const entry = actionBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    actionBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

export function resetActionRateLimits(): void {
  actionBuckets.clear();
}
