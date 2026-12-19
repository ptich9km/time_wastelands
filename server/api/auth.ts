// v0.4: authentication — register/login/logout and the request guard that
// resolves the active character for every game route.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Account } from '../auth/accounts';
import {
  SESSION_COOKIE,
  countAccounts,
  createSession,
  deleteSession,
  getSession,
  parseCookies,
  registerAccount,
  sessionCookie,
  setSessionCharacter,
  clearedSessionCookie,
  verifyCredentials,
} from '../auth/accounts';
import {
  clearLoginFailures,
  isLoginBlocked,
  isRegisterBlocked,
  recordLoginFailure,
  recordRegisterAttempt,
} from '../auth/rate-limit';
import { isLocalRequest } from '../auth/locality';
import { listCharacters } from '../db/character-repo';
import { runWithCharacter } from '../db/context';

declare module 'fastify' {
  interface FastifyRequest {
    /** Logged-in account; null in legacy single-player mode. */
    account: Account | null;
    /** Character the request works with; null until one is selected. */
    characterId: number | null;
    /** Session token from the cookie; null in legacy mode. */
    sessionToken: string | null;
  }
}

const PUBLIC_PREFIXES = ['/api/auth/', '/api/i18n/'];

function pathOf(url: string): string {
  return url.split('?')[0] ?? url;
}

function isProtected(path: string): boolean {
  if (path === '/health') return false;
  if (PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix))) return false;
  return path.startsWith('/api/') || path.startsWith('/ws/');
}

function firstCharacterId(db: FastifyInstance['db']): number | null {
  const row = db.prepare('SELECT id FROM characters ORDER BY id LIMIT 1').get() as
    | { id: number }
    | undefined;
  return row?.id ?? null;
}

/**
 * Resolves account + character before every protected route.
 *
 * When the database has no accounts the server runs in legacy mode: the single
 * character (if any) is the active one and no cookie is required. That keeps
 * existing saves and the whole test suite working; the first registered account
 * adopts the orphan characters.
 */
export async function authHook(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  req.account = null;
  req.characterId = null;
  req.sessionToken = null;

  const path = pathOf(req.url);
  if (!isProtected(path)) return;

  if (countAccounts(req.server.db) === 0) {
    // v0.92: zero-account legacy mode is localhost-only. A LAN client must not
    // control the save while the first account has not been created yet.
    if (!isLocalRequest(req)) {
      await reply.status(403).send({ error: 'local_only' });
      return;
    }
    req.characterId = firstCharacterId(req.server.db);
    return;
  }

  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE] ?? null;
  const session = getSession(req.server.db, token);
  if (!session || !token) {
    await reply.status(401).send({ error: 'unauthorized' });
    return;
  }

  req.account = session.account;
  req.sessionToken = token;
  const characters = listCharacters(req.server.db, session.account.id);
  let chosen = characters.find((entry) => entry.id === session.characterId);
  // A single character needs no explicit selection.
  if (!chosen && characters.length === 1) chosen = characters[0];
  // v1.28: persist the implicit single-character choice. LAN presence is keyed
  // by sessions.character_id, so a null value hid solo-character accounts.
  if (chosen && session.characterId !== chosen.id) {
    setSessionCharacter(req.server.db, token, chosen.id);
  }
  req.characterId = chosen?.id ?? null;
}

/**
 * Installs the request-scoped character plumbing: the auth hook resolves the
 * session, and the `onRoute` wrapper binds the resolved id to the handler's
 * AsyncLocalStorage context.
 */
export function installCharacterContext(app: FastifyInstance): void {
  app.addHook('onRoute', (route) => {
    const original = route.handler;
    route.handler = function (request, reply) {
      return runWithCharacter(request.characterId ?? null, () =>
        original.call(this, request, reply),
      );
    };
  });
  app.addHook('onRequest', authHook);
}

function sessionOf(app: FastifyInstance, req: FastifyRequest) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE] ?? null;
  return { token, session: getSession(app.db, token) };
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // v0.52: cookie hardening is opt-in through [server] secureCookies, because
  // plain-HTTP LAN play would lose the session immediately with Secure set.
  // Test servers build Fastify without the decoration, so default to false.
  const secureCookies = app.hasDecorator('serverConfig')
    ? app.serverConfig.server.secureCookies
    : false;
  app.post<{ Body: unknown }>('/api/auth/register', async (req, reply) => {
    if (isRegisterBlocked(req.ip)) {
      return reply.status(429).send({ error: 'too_many_attempts' });
    }
    const accountCount = countAccounts(app.db);
    // v0.92: the first account can only be bootstrapped locally or from the
    // server console, so a remote LAN client cannot claim an orphan save.
    if (accountCount === 0 && !isLocalRequest(req)) {
      return reply.status(403).send({ error: 'local_bootstrap_required' });
    }
    const registration =
      app.hasDecorator('serverConfig') ? app.serverConfig.server.registration : 'open';
    if (accountCount > 0 && registration === 'closed') {
      return reply.status(403).send({ error: 'registration_closed' });
    }
    recordRegisterAttempt(req.ip);
    const body = (req.body ?? {}) as { login?: unknown; password?: unknown };
    const result = registerAccount(app.db, body.login, body.password);
    if (!result.ok) {
      const status = result.error === 'login_taken' ? 409 : 400;
      return reply.status(status).send({ error: result.error });
    }
    const token = createSession(app.db, result.account.id);
    const characters = listCharacters(app.db, result.account.id);
    if (characters.length === 1) setSessionCharacter(app.db, token, characters[0].id);
    reply.header('set-cookie', sessionCookie(token, secureCookies));
    return reply.status(201).send({
      account: { id: result.account.id, login: result.account.login },
      characters,
      activeCharacterId: characters.length === 1 ? characters[0].id : null,
    });
  });

  app.post<{ Body: unknown }>('/api/auth/login', async (req, reply) => {
    const body = (req.body ?? {}) as { login?: unknown; password?: unknown };
    const ip = req.ip;
    const login = typeof body.login === 'string' ? body.login : '';
    if (isLoginBlocked(ip, login)) {
      return reply.status(429).send({ error: 'too_many_attempts' });
    }
    const account = verifyCredentials(app.db, body.login, body.password);
    if (account === 'banned') {
      return reply.status(403).send({ error: 'banned' });
    }
    if (!account) {
      recordLoginFailure(ip, login);
      return reply.status(401).send({ error: 'invalid_credentials' });
    }
    clearLoginFailures(ip, login);
    const token = createSession(app.db, account.id);
    const characters = listCharacters(app.db, account.id);
    if (characters.length === 1) setSessionCharacter(app.db, token, characters[0].id);
    reply.header('set-cookie', sessionCookie(token, secureCookies));
    return {
      account: { id: account.id, login: account.login },
      characters,
      activeCharacterId: characters.length === 1 ? characters[0].id : null,
    };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const { token } = sessionOf(app, req);
    deleteSession(app.db, token);
    reply.header('set-cookie', clearedSessionCookie(secureCookies));
    return { ok: true };
  });

  app.get('/api/auth/me', async (req, reply) => {
    // /api/auth/* is public in the guard, so the session is read here again.
    const { token, session } = sessionOf(app, req);
    if (!session) {
      return reply.status(401).send({ error: 'unauthorized' });
    }
    const characters = listCharacters(app.db, session.account.id);
    let active = characters.find((entry) => entry.id === session.characterId);
    if (!active && characters.length === 1) active = characters[0];
    if (active && token && session.characterId !== active.id) {
      setSessionCharacter(app.db, token, active.id);
    }
    return {
      account: { id: session.account.id, login: session.account.login },
      characters,
      activeCharacterId: active?.id ?? null,
    };
  });

  // Selecting a character lives in characters.ts (POST /api/characters/:id/select).
}
