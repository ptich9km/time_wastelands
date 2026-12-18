// v1.03: Fastify hook that applies the per-session/IP action rate limits to
// battle, shop, craft, inventory and trade POST routes.

import type { FastifyInstance } from 'fastify';
import { actionScopeForPath, consumeActionRateLimit } from './rate-limit';

function sessionIdentity(req: {
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
}): string {
  const cookie = req.headers.cookie;
  if (typeof cookie === 'string') {
    const match = /(?:^|;\s*)tw_sid=([^;]+)/.exec(cookie);
    if (match) return `sid:${match[1]}`;
  }
  return `ip:${req.ip ?? 'unknown'}`;
}

export function installActionRateLimit(app: FastifyInstance): void {
  app.addHook('onRequest', async (req, reply) => {
    const path = (req.url ?? '').split('?')[0] ?? '';
    const scope = actionScopeForPath(req.method, path);
    if (!scope) return;
    if (!consumeActionRateLimit(scope, sessionIdentity(req))) {
      reply.header('retry-after', '10');
      return reply.status(429).send({ error: 'rate_limited' });
    }
  });
}
