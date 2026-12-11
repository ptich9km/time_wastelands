// v0.7: server tuning layer. Balance and spawn overrides must merge deeply and
// still pass the normal BattleConfigSchema.

import { describe, expect, it } from 'vitest';
import path from 'node:path';
import {
  ServerConfigSchema,
  applyServerOverrides,
  deepMerge,
} from '../server/schemas/server-config';
import { loadGameData, loadServerConfig } from '../server/schemas/loader';
import { clearedSessionCookie, sessionCookie } from '../server/auth/accounts';
import { fastifyOptions } from '../server/http-options';
import { minePack } from '../server/game/battle/mine';
import type { DungeonRoom } from '../server/schemas/dungeons';

const DATA_DIR = path.resolve(__dirname, '..', 'data');

describe('v0.7 server config', () => {
  it('reads safe defaults from data/config/server.conf', () => {
    const config = loadServerConfig(DATA_DIR);
    expect(config.server.port).toBe(3000);
    expect(config.load.maxMobs).toBe(3);
    expect(config.spawn.packMin).toBe(3);
    expect(config.spawn.packMax).toBe(5);
  });

  it('deep-merges nested objects and replaces arrays', () => {
    const merged = deepMerge(
      { a: { x: 1, y: 2 }, list: [1, 2], keep: true },
      { a: { y: 9 }, list: [3] },
    );
    expect(merged).toEqual({ a: { x: 1, y: 9 }, list: [3], keep: true });
  });

  it('applies balance and spawn overrides to a raw battle config', () => {
    const raw = {
      damage: { critChanceBase: 5, critMultiplier: 1.5 },
      spawn: { packMin: 3, packMax: 5, respawnMinMinutes: 10 },
    };
    const config = ServerConfigSchema.parse({
      balance: { damage: { critChanceBase: 42 } },
      spawn: { packMin: 1 },
    });
    const merged = applyServerOverrides(raw, config);
    expect(merged).toMatchObject({
      damage: { critChanceBase: 42, critMultiplier: 1.5 },
      spawn: { packMin: 1, packMax: 5, respawnMinMinutes: 10 },
    });
  });

  it('loads battle data with the tuning file', () => {
    const custom = ServerConfigSchema.parse({
      balance: { damage: { critChanceBase: 17 } },
      spawn: { packSizeByLevel: [{ maxLevel: 99, min: 1, max: 2 }] },
      load: {
        maxMobs: 7,
        arenaCooldownSeconds: 0,
        disconnectedSkipSeconds: 5,
      },
    });
    const data = loadGameData(DATA_DIR, custom);
    expect(data.battleConfig.damage.critChanceBase).toBe(17);
    expect(data.battleConfig.spawn.packSizeByLevel).toEqual([
      { maxLevel: 99, min: 1, max: 2 },
    ]);
    expect(data.battleConfig.spawn.packMin).toBe(3);
    expect(data.battleConfig.spawn.golden?.bonusLoot?.length).toBeGreaterThan(0);
    expect(data.serverConfig.load.maxMobs).toBe(7);
  });

  it('scales mine packs and respects the battlefield cap', () => {
    const room = {
      mobIds: ['pipe_rat', 'cave_bat'],
      packSize: 2,
    } as DungeonRoom;
    expect(minePack(room).length).toBe(2);
    expect(minePack(room, { multiplier: 100, max: 12 }).length).toBe(12);
    expect(minePack(room, { multiplier: 100, max: 16 }).length).toBe(16);
  });
});

describe('v0.52 session cookie and proxy settings', () => {
  it('defaults to plain-HTTP cookies and no proxy trust', () => {
    const config = loadServerConfig(DATA_DIR);
    expect(config.server.secureCookies).toBe(false);
    expect(config.server.trustProxy).toBe(false);
  });

  it('accepts secure cookies and proxy trust from the file', () => {
    const config = ServerConfigSchema.parse({
      server: { secureCookies: true, trustProxy: true },
    });
    expect(config.server.secureCookies).toBe(true);
    expect(config.server.trustProxy).toBe(true);
  });

  it('adds the Secure flag only when asked', () => {
    expect(sessionCookie('abc')).not.toMatch(/Secure/);
    expect(sessionCookie('abc')).toContain('HttpOnly');
    expect(sessionCookie('abc')).toContain('SameSite=Lax');
    expect(sessionCookie('abc', true)).toContain('; Secure');
    expect(clearedSessionCookie()).not.toMatch(/Secure/);
    expect(clearedSessionCookie(true)).toContain('; Secure');
    expect(clearedSessionCookie(true)).toContain('Max-Age=0');
  });

  it('passes trustProxy and log level to Fastify', () => {
    const plain = loadServerConfig(DATA_DIR);
    expect(fastifyOptions(plain)).toMatchObject({
      logger: { level: 'info' },
      trustProxy: false,
    });
    const proxied = ServerConfigSchema.parse({
      server: { trustProxy: true, logLevel: 'warn' },
    });
    expect(fastifyOptions(proxied)).toMatchObject({
      logger: { level: 'warn' },
      trustProxy: true,
    });
  });
});
