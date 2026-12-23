import type { FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { countAccounts } from '../../auth/accounts';
import { activeCharacterId } from '../../db/context';
import { getSettings, isPassValid, consumePass } from './store';

declare module 'fastify' {
  interface FastifyRequest {
    parentalPassToken?: string | null;
  }
}

const GATED_PATTERNS: RegExp[] = [
  /^\/api\/travel$/,
  /^\/api\/battle\/start$/,
  /^\/api\/battle\/[^/]+\/join$/,
  /^\/api\/location\/[^/]+\/garrison\/attack$/,
  /^\/api\/location\/[^/]+\/garrison\/next$/,
  /^\/api\/actors\/[^/]+\/attack$/,
  /^\/api\/agents\/[^/]+\/attack$/,
  /^\/api\/faction\/attack$/,
  /^\/api\/caravans\/[^/]+\/attack$/,
  /^\/api\/activities\/[^/]+\/join$/,
  // Dungeon battle starts are `/enter` (legacy `/start` kept for old callers).
  /^\/api\/dungeon\/(enter|start|move|next|exit|retreat)$/,
  /^\/api\/missions\/(accept|next|exit)$/,
  // `/next` opens the next expedition battle room, same gate as `/start`.
  /^\/api\/expeditions\/(start|next)$/,
  /^\/api\/pois\/[^/]+\/search$/,
  /^\/api\/teleport$/,
];

function isGatedRoute(method: string, url: string): boolean {
  const path = url.split('?')[0];
  if (method !== 'POST' && method !== 'GET') return false;
  return GATED_PATTERNS.some((re) => re.test(path));
}

export function installParentalControlGuard(app: FastifyInstance): void {
  app.addHook('onRequest', async (req, reply) => {
    req.parentalPassToken = null;
    const path = req.url.split('?')[0];
    if (!path.startsWith('/api/')) return;
    if (!isGatedRoute(req.method, req.url)) return;

    const db = app.db as Database.Database;
    const legacy = countAccounts(db) === 0;
    let accountId: number | null = null;
    let characterId: number | null = null;
    if (legacy) {
      characterId = activeCharacterId(db) || null;
    } else {
      const typedReq = req as { account?: { id: number }; characterId?: number | null };
      accountId = typedReq.account?.id ?? null;
      characterId = typedReq.characterId ?? activeCharacterId(db) ?? null;
    }

    let enabled = false;
    if (legacy) {
      if (characterId) {
        const ch = db.prepare('SELECT parental_control, difficulty_level FROM characters WHERE id = ?').get(characterId) as
          | { parental_control: number; difficulty_level: string | null }
          | undefined;
        enabled = ch?.parental_control === 1;
      }
    } else {
      if (accountId) {
        const settings = getSettings(db, accountId, characterId);
        enabled = settings.enabled;
      }
    }

    if (!enabled) return;

    const pass = (req.headers['x-parental-pass'] as string | undefined) ?? null;
    if (!pass) {
      await reply.status(403).send({ error: 'parental_control_required' });
      return;
    }
    const aid = accountId ?? 0;
    const cid = characterId ?? 0;
    if (!isPassValid(db, aid, cid, pass)) {
      await reply.status(403).send({ error: 'parental_control_required' });
      return;
    }
    req.parentalPassToken = pass;
  });

  app.addHook('onSend', async (req, reply, payload) => {
    const pass = req.parentalPassToken;
    if (!pass) return payload;
    const statusCode = reply.statusCode;
    if (statusCode >= 400) return payload;
    try {
      consumePass(app.db as Database.Database, pass);
    } catch {
      // ignore
    }
    return payload;
  });
}