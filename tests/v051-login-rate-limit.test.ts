// v0.51: login throttling is per IP + login pair and expires after 15 minutes.

import { beforeEach, describe, expect, it } from 'vitest';
import {
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MS,
  clearLoginFailures,
  isLoginBlocked,
  recordLoginFailure,
  resetLoginRateLimits,
} from '../server/auth/rate-limit';

const T0 = Date.UTC(2026, 0, 1, 0, 0, 0);

beforeEach(() => {
  resetLoginRateLimits();
});

describe('v0.51 login rate limit', () => {
  it('blocks after five failures for one pair only', () => {
    for (let i = 0; i < LOGIN_MAX_FAILURES; i += 1) {
      expect(isLoginBlocked('127.0.0.1', 'player1', T0)).toBe(false);
      recordLoginFailure('127.0.0.1', 'player1', T0);
    }
    expect(isLoginBlocked('127.0.0.1', 'player1', T0)).toBe(true);
    expect(isLoginBlocked('127.0.0.1', 'player2', T0)).toBe(false);
    expect(isLoginBlocked('127.0.0.2', 'player1', T0)).toBe(false);
    // Login keys are case-insensitive.
    expect(isLoginBlocked('127.0.0.1', 'PLAYER1', T0)).toBe(true);
  });

  it('expires the window', () => {
    for (let i = 0; i < LOGIN_MAX_FAILURES; i += 1) {
      recordLoginFailure('127.0.0.1', 'player1', T0);
    }
    expect(isLoginBlocked('127.0.0.1', 'player1', T0 + LOGIN_WINDOW_MS - 1)).toBe(true);
    expect(isLoginBlocked('127.0.0.1', 'player1', T0 + LOGIN_WINDOW_MS)).toBe(false);
    expect(isLoginBlocked('127.0.0.1', 'player1', T0 + LOGIN_WINDOW_MS + 1)).toBe(false);
  });

  it('clears on a successful login', () => {
    for (let i = 0; i < LOGIN_MAX_FAILURES - 1; i += 1) {
      recordLoginFailure('127.0.0.1', 'player1', T0);
    }
    expect(isLoginBlocked('127.0.0.1', 'player1', T0)).toBe(false);
    clearLoginFailures('127.0.0.1', 'player1');
    for (let i = 0; i < LOGIN_MAX_FAILURES; i += 1) {
      recordLoginFailure('127.0.0.1', 'player1', T0);
    }
    expect(isLoginBlocked('127.0.0.1', 'player1', T0)).toBe(true);
  });
});
