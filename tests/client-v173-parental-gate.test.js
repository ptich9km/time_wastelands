// @vitest-environment jsdom

// v1.73: the client-side parental gate — api.gatedFetch opens the blocking
// overlay on 403 parental_control_required, solves the server task and retries
// the original request with the single-use X-Parental-Pass header.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());

vi.stubGlobal('fetch', fetchMock);
vi.mock('../client/js/i18n.js', () => ({
  t: (key, params) => {
    let text = key;
    if (params) {
      for (const [k, v] of Object.entries(params)) text = text.split(`{${k}}`).join(String(v));
    }
    return text;
  },
  getLang: () => 'ru',
}));

import { gatedFetch } from '../client/js/api.js';
import { isParentalGateActive } from '../client/js/screens/parental-control/overlay.js';

/** @param {number} status @param {any} body */
function jsonResponse(status, body) {
  return {
    ok: status < 400,
    status,
    clone() { return jsonResponse(status, body); },
    json: async () => body,
  };
}

const SNAKE_CHALLENGE = {
  token: 'challenge-token-1',
  gameType: 'snake',
  difficulty: '1_1',
  payload: {
    type: 'snake',
    titleKey: 'ui.pc.game.snake',
    start: 1,
    steps: [
      { op: '+', operand: 2, result: 3 },
      { op: '+', operand: 4, result: 7 },
    ],
    tiles: [7, 3],
    prompt: 'ui.pc.prompt.snake',
  },
};

function overlayCard() {
  return /** @type {HTMLElement | null} */ (document.querySelector('.pc-overlay .pc-gate-card'));
}

/** @param {string} text */
function findButton(text) {
  const buttons = [...document.querySelectorAll('.pc-overlay button')];
  return /** @type {HTMLButtonElement | undefined} */ (
    buttons.find((btn) => btn.textContent === text)
  );
}

async function flush(times = 6) {
  for (let i = 0; i < times; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** Clicks the snake tiles in value order and submits the answer. */
async function solveSnake() {
  for (const value of ['3', '7']) {
    const tile = findButton(value);
    expect(tile, `tile ${value} rendered`).toBeTruthy();
    tile?.click();
  }
  findButton('ui.pc.overlay.check')?.click();
  await flush();
}

beforeEach(() => {
  fetchMock.mockReset();
  document.body.replaceChildren();
});

describe('v1.73 client parental gate', () => {
  it('retries a gated request with the pass after the task is solved', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, SNAKE_CHALLENGE))
      .mockResolvedValueOnce(jsonResponse(200, {
        ok: true,
        passToken: 'PASS-1',
        reward: {
          resources: [{ itemId: 'wood', qty: 3, nameKey: 'item.wood.name', iconImage: '/assets/icons/loot/wood.png' }],
          item: null,
          overflow: false,
        },
      }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const promise = gatedFetch('/api/faction/attack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    await flush();
    expect(isParentalGateActive()).toBe(true);
    expect(overlayCard()).toBeTruthy();

    await solveSnake();

    const reward = document.querySelector('.pc-reward-card');
    expect(reward, 'reward screen after a correct answer').toBeTruthy();
    expect(reward?.textContent).toContain('item.wood.name');

    findButton('ui.pc.reward.continue')?.click();
    const res = await promise;

    expect(res.status).toBe(200);
    expect(isParentalGateActive()).toBe(false);
    expect(document.querySelector('.pc-overlay')).toBeNull();

    const calls = fetchMock.mock.calls;
    const retry = calls[calls.length - 1];
    expect(retry[0]).toBe('/api/faction/attack');
    expect(retry[1].headers['X-Parental-Pass']).toBe('PASS-1');
  });

  it('keeps the overlay up after a wrong answer and solves on the second try', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, SNAKE_CHALLENGE))
      .mockResolvedValueOnce(jsonResponse(400, { error: 'wrong_answer' }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, passToken: 'PASS-2', reward: { resources: [], item: null, overflow: true } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const promise = gatedFetch('/api/faction/attack', { method: 'POST' });
    await flush();

    // Wrong submission first (tiles picked in the wrong order).
    findButton('7')?.click();
    findButton('3')?.click();
    findButton('ui.pc.overlay.check')?.click();
    await flush();
    expect(isParentalGateActive()).toBe(true);

    // Undo both tiles, then submit the correct order.
    for (let i = 0; i < 2; i += 1) {
      findButton('⌫')?.click();
    }
    findButton('3')?.click();
    findButton('7')?.click();
    findButton('ui.pc.overlay.check')?.click();
    await flush();
    findButton('ui.pc.reward.continue')?.click();

    const res = await promise;
    expect(res.status).toBe(200);
    const answerCalls = fetchMock.mock.calls.filter(([path]) => path === '/api/parental-control/answer');
    expect(answerCalls).toHaveLength(2);
    expect(answerCalls[0][1].body).toBe(JSON.stringify({ token: 'challenge-token-1', answer: [7, 3] }));
    expect(answerCalls[1][1].body).toBe(JSON.stringify({ token: 'challenge-token-1', answer: [3, 7] }));
  });

  it('does not open the gate for an unrelated 403', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(403, { error: 'unauthorized' }));
    const res = await gatedFetch('/api/faction/attack', { method: 'POST' });
    expect(res.status).toBe(403);
    expect(isParentalGateActive()).toBe(false);
    expect(document.querySelector('.pc-overlay')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('re-issues the original request when the gate turns off mid-challenge', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(400, { error: 'parental_control_disabled' }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));
    const res = await gatedFetch('/api/faction/attack', { method: 'POST' });
    expect(res.status).toBe(200);
    expect(isParentalGateActive()).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
