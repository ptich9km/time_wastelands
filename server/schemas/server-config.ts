// v0.7: server-side tuning file (data/config/server.conf).
//
// `balance` and `spawn` are deep-merged over data/config/battle.json before
// BattleConfigSchema parses it, so every existing balance/spawn knob remains
// the single source of truth and no engine branch needs a parallel setting.
// `load` contains runtime knobs that are not part of the battle formulas.

import { z } from 'zod';

export const ServerLogLevelSchema = z.enum([
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
]);

export const ServerSectionSchema = z
  .object({
    port: z.number().int().min(1).max(65535).default(3000),
    host: z.string().min(1).default('127.0.0.1'),
    logLevel: ServerLogLevelSchema.default('info'),
    // v0.52: mark the session cookie Secure. Keep false for plain HTTP LAN
    // play; enable it as soon as the server is reached over TLS.
    secureCookies: z.boolean().default(false),
    // v0.52: Fastify trustProxy. Enable when a reverse proxy (nginx, Caddy,
    // cloudflared) terminates the connection, otherwise every client shares
    // the proxy IP and the login rate-limit buckets them together. Fastify 5
    // does not accept a hop count here, so this stays a boolean.
    trustProxy: z.boolean().default(false),
    // v0.92: "open" lets every LAN player register after the owner has created
    // the first account; "closed" allows accounts only from the console.
    registration: z.enum(['open', 'closed']).default('open'),
  })
  .default({
    port: 3000,
    host: '127.0.0.1',
    logLevel: 'info',
    secureCookies: false,
    trustProxy: false,
    registration: 'open',
  });

export const LoadSectionSchema = z
  .object({
    // Maximum number of mobs a manual battle may start with. The Arena still
    // forces exactly one rat; this is for GM/test/legacy battles.
    maxMobs: z.number().int().min(1).max(12).default(3),
    arenaCooldownSeconds: z.number().int().min(0).default(30),
    disconnectedSkipSeconds: z.number().int().min(0).default(30),
  })
  .default({ maxMobs: 3, arenaCooldownSeconds: 30, disconnectedSkipSeconds: 30 });

export const ActorsSectionSchema = z
  .object({
    // 0 = use countMin/countMax per location. >0 = total across all locations.
    total: z.number().int().min(0).max(200000).default(0),
    countMin: z.number().int().min(1).max(10000).default(1),
    countMax: z.number().int().min(1).max(10000).default(10),
    // Explicit one-time reseed flag for an existing character cast.
    reseed: z.boolean().default(false),
  })
  .default({ total: 0, countMin: 1, countMax: 10, reseed: false })
  .refine((c) => c.countMin <= c.countMax, 'actors.countMin <= countMax');

export const ServerConfigSchema = z.object({
  version: z.string().default('1.0'),
  server: ServerSectionSchema,
  // Deep partial BattleConfig. Unknown keys are rejected later when the merged
  // battle config is parsed by BattleConfigSchema.
  balance: z.record(z.string(), z.unknown()).default({}),
  // Deep partial BattleConfig.spawn.
  spawn: z.record(z.string(), z.unknown()).default({}),
  load: LoadSectionSchema,
  actors: ActorsSectionSchema,
});

export type ServerConfig = z.infer<typeof ServerConfigSchema>;

export function defaultServerConfig(): ServerConfig {
  return ServerConfigSchema.parse({});
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object'
    && value !== null
    && !Array.isArray(value)
  );
}

/** Recursively overlays `override` onto `base`; arrays are replaced whole. */
export function deepMerge<T extends Record<string, unknown>>(
  base: T,
  override: Record<string, unknown>,
): T {
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    const current = result[key];
    if (isPlainObject(current) && isPlainObject(value)) {
      result[key] = deepMerge(current, value);
    } else {
      result[key] = value;
    }
  }
  return result as T;
}

/** Applies the tuning file's balance/spawn overrides to a raw battle config. */
export function applyServerOverrides(
  battleConfig: Record<string, unknown>,
  config: ServerConfig,
): Record<string, unknown> {
  const withBalance = deepMerge(battleConfig, config.balance);
  const currentSpawn = isPlainObject(withBalance.spawn)
    ? withBalance.spawn
    : {};
  return {
    ...withBalance,
    spawn: deepMerge(currentSpawn, config.spawn),
  };
}
