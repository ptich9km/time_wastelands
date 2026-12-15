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
    // `tw> stop` must not hang on open keep-alive connections; a graceful
    // close that waits for a browser tab would end only on Ctrl+C (exit 130).
    // Upgraded WebSocket connections are terminated by each plugin's
    // `preClose` hook before the HTTP server closes.
    forceCloseConnections: true,
  };
}
