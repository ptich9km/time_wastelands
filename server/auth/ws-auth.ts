// v0.4: identity for WebSocket upgrades. The battle and lobby sockets bypass
// Fastify routing (they hook `server.on('upgrade')`), so the auth hook and the
// AsyncLocalStorage wrapper never run for them; each plugin resolves the
// session here and binds the character itself.

import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type Database from 'better-sqlite3';
import { SESSION_COOKIE, countAccounts, getSession, parseCookies } from './accounts';
import { isLoopbackAddress } from './locality';
import { listCharacters } from '../db/character-repo';

export interface UpgradeIdentity {
  characterId: number | null;
  accountId: number | null;
}

/**
 * Session + active character for an upgrade request. Null means "refuse the
 * upgrade": accounts exist and the request carries no valid session.
 * With zero accounts the server is in legacy mode and the oldest character wins.
 */
export function resolveUpgrade(
  db: Database.Database | null | undefined,
  req: IncomingMessage,
): UpgradeIdentity | null {
  // The lobby socket works without a database (unit tests build the plugin on
  // a bare Fastify instance); without one there are no accounts to enforce.
  if (!db) return { characterId: null, accountId: null };
  if (countAccounts(db) === 0) {
    // v0.92: zero-account legacy sockets are localhost-only.
    if (!isLoopbackAddress(req.socket?.remoteAddress)) return null;
    const row = db.prepare('SELECT id FROM characters ORDER BY id LIMIT 1').get() as
      | { id: number }
      | undefined;
    return { characterId: row?.id ?? null, accountId: null };
  }
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE] ?? null;
  const session = getSession(db, token);
  if (!session) return null;
  const characters = listCharacters(db, session.account.id);
  let chosen = characters.find((entry) => entry.id === session.characterId);
  if (!chosen && characters.length === 1) chosen = characters[0];
  return { characterId: chosen?.id ?? null, accountId: session.account.id };
}

export function rejectUpgrade(socket: Duplex, status = 401, reason = 'Unauthorized'): void {
  socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}
