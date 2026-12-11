// v0.52: Fastify factory options derived from data/config/server.conf.
// Kept in its own module so a test can pin the trustProxy mapping: dropping it
// would silently put every player into one login rate-limit bucket behind a
// reverse proxy, and nothing else would fail.
import type { FastifyServerOptions } from 'fastify';
import type { ServerConfig } from './schemas/server-config';

export function fastifyOptions(config: ServerConfig): FastifyServerOptions {
  return {
    logger: { level: config.server.logLevel },
    trustProxy: config.server.trustProxy,
  };
}
