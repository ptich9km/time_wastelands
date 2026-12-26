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

import { gatedFetch, setParentalPass } from '../client/js/api.js';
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

const NUMBER_SNAKE_CHALLENGE = {
  token: 'challenge-token-2',
  gameType: 'number_snake',
  difficulty: '1_1',
  payload: {
    type: 'number_snake',
    titleKey: 'ui.pc.game.number_snake',
    // Dealt row: every pair is swapped, so five tap-swaps build 1..10.
    tiles: [2, 1, 4, 3, 6, 5, 8, 7, 10, 9],
    prompt: 'ui.pc.prompt.number_snake',
  },
};

const WORD_PICTURE_CHALLENGE = {
  token: 'challenge-token-3',
  gameType: 'word_from_picture',
  difficulty: '1_1',
  payload: {
    type: 'word_from_picture',
    titleKey: 'ui.pc.game.word_from_picture',
    pictureKey: 'house',
    wordLength: 3,
    letters: ['Т', 'О', 'К'], // dealt shuffled; the picture word is КОТ
    prompt: 'ui.pc.prompt.word_from_picture',
  },
};

const PYRAMID_CHALLENGE = {
  token: 'challenge-token-4',
  gameType: 'pyramid',
  difficulty: '1_1',
  payload: {
    type: 'pyramid',
    titleKey: 'ui.pc.game.pyramid',
    rows: [
      [{ left: 2, op: '+', right: 3, result: null }],
      [
        { left: 4, op: '+', right: null, result: 7 },
        { left: null, op: '+', right: 2, result: 6 },
      ],
      [
        { left: 5, op: '-', right: 2, result: null },
        { left: 6, op: '-', right: null, result: 4 },
        { left: null, op: '-', right: 3, result: 3 },
        { left: 9, op: '-', right: 4, result: null },
      ],
    ],
    prompt: 'ui.pc.prompt.pyramid',
  },
};

const CONNECT_CHALLENGE = {
  token: 'challenge-token-5',
  gameType: 'connect_correct',
  difficulty: '1_1',
  payload: {
    type: 'connect_correct',
    titleKey: 'ui.pc.game.connect_correct',
    left: [
      { text: 'КО', pictureKey: 'cat' },
      { text: 'ДО', pictureKey: 'house' },
    ],
    right: ['М', 'Т'], // shuffled: КОТ needs Т, ДОМ needs М
    wordCount: 2,
    prompt: 'ui.pc.prompt.connect_correct',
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
  // v1.80: the gate keeps an earned pass in sessionStorage; never leak it
  // from one test into the next.
  sessionStorage.clear();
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
    // Resources-only reward shows the gift art (art 65).
    const artSrc = reward?.querySelector('.pc-reward-art img')?.getAttribute('src') ?? '';
    expect(artSrc).toContain('/assets/parental/tiles/gift.png');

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

  it('solves the number snake by swapping pairs and submits the sorted row', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, NUMBER_SNAKE_CHALLENGE))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, passToken: 'PASS-3', reward: { resources: [], item: null, overflow: true } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const promise = gatedFetch('/api/faction/attack', { method: 'POST' });
    await flush();

    const board = document.querySelector('.pc-snake-board');
    expect(board, 'number snake board rendered').toBeTruthy();
    expect(board?.querySelectorAll('.pc-snake-cell')).toHaveLength(10);
    // The head/tail markers sit on the first and the last cell.
    expect(board?.querySelector('.pc-snake-head')?.textContent).toBe('2');
    expect(board?.querySelector('.pc-snake-tail')?.textContent).toBe('9');
    // Every cell paints the blank wooden tile art under its digit.
    const firstCell = /** @type {HTMLElement} */ (board?.querySelector('.pc-snake-cell'));
    expect(firstCell?.style.backgroundImage).toContain('/assets/parental/tiles/tile_blank.png');
    // Colors are per render, never per value: re-render must change at least
    // one cell color, so the child reads the glyph instead of a color code.
    const colorsBefore = [...board?.querySelectorAll('.pc-snake-cell') ?? []].map((cell) => (/** @type {HTMLElement} */ (cell)).style.color);
    findButton('2')?.click();
    findButton('1')?.click();
    const colorsAfter = [...document.querySelectorAll('.pc-snake-cell')].map((cell) => (/** @type {HTMLElement} */ (cell)).style.color);
    expect(colorsAfter.some((color, i) => color !== colorsBefore[i]), 'colors change between renders').toBe(true);
    // The palette never ships yellow (unreadable on the parchment tile).
    for (const color of colorsAfter) expect(color.toLowerCase()).not.toMatch(/yellow|#ff0|#ffff/);

    // Finish the swaps and submit: 1..10 ascending.
    for (const [left, right] of [['4', '3'], ['6', '5'], ['8', '7'], ['10', '9']]) {
      findButton(left)?.click();
      findButton(right)?.click();
    }
    findButton('ui.pc.overlay.check')?.click();
    await flush();
    findButton('ui.pc.reward.continue')?.click();

    const res = await promise;
    expect(res.status).toBe(200);
    const answerCalls = fetchMock.mock.calls.filter(([path]) => path === '/api/parental-control/answer');
    expect(answerCalls).toHaveLength(1);
    expect(answerCalls[0][1].body).toBe(JSON.stringify({
      token: 'challenge-token-2',
      answer: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    }));
  });

  it('solves word from picture by dragging letters into the cells', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, WORD_PICTURE_CHALLENGE))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, passToken: 'PASS-4', reward: { resources: [], item: null, overflow: true } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const promise = gatedFetch('/api/faction/attack', { method: 'POST' });
    await flush();

    // The old choose-a-word quiz is gone: cells start empty and the only
    // interactive cards are the word's own letters.
    const slots = [...document.querySelectorAll('.pc-word-slot')];
    expect(slots, 'cells under the picture').toHaveLength(3);
    expect(slots.every((slot) => slot.textContent === '?')).toBe(true);
    const chips = [...document.querySelectorAll('.pc-letter-chip')];
    expect(chips.map((chip) => chip.textContent)).toEqual(['Т', 'О', 'К']);
    // Exactly the word's letters — nothing else is on the table.

    // Tap-to-place: letter chip first, then the target cell.
    const place = (/** @type {string} */ letter, /** @type {number} */ slot) => {
      const chip = /** @type {HTMLButtonElement} */ ([...document.querySelectorAll('.pc-letter-chip')]
        .find((el) => el.textContent === letter));
      chip?.click();
      /** @type {HTMLElement} */ (document.querySelectorAll('.pc-word-slot')[slot]).click();
    };
    place('К', 0);
    place('О', 1);
    place('Т', 2);
    expect(document.querySelectorAll('.pc-word-slot.pc-filled')).toHaveLength(3);

    findButton('ui.pc.overlay.check')?.click();
    await flush();
    findButton('ui.pc.reward.continue')?.click();

    const res = await promise;
    expect(res.status).toBe(200);
    const answerCalls = fetchMock.mock.calls.filter(([path]) => path === '/api/parental-control/answer');
    expect(answerCalls).toHaveLength(1);
    expect(answerCalls[0][1].body).toBe(JSON.stringify({
      token: 'challenge-token-3',
      answer: { word: 'КОТ' },
    }));
  });

  it('solves the pyramid of examples row by row with the keypad', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, PYRAMID_CHALLENGE))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, passToken: 'PASS-5', reward: { resources: [], item: null, overflow: true } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const promise = gatedFetch('/api/faction/attack', { method: 'POST' });
    await flush();

    // Pyramid layout: three rows with 1 / 2 / 4 examples, seven blanks total.
    const rows = [...document.querySelectorAll('.pc-pyramid-row')];
    expect(rows.map((row) => row.querySelectorAll('.pc-pyramid-room').length)).toEqual([1, 2, 4]);
    expect(document.querySelectorAll('.pc-room-answer')).toHaveLength(7);

    // Fill the blanks in order: the keypad auto-advances after every digit.
    for (const digit of ['5', '3', '4', '5', '2', '3', '5']) {
      findButton(digit)?.click();
    }
    findButton('ui.pc.overlay.check')?.click();
    await flush();
    findButton('ui.pc.reward.continue')?.click();

    const res = await promise;
    expect(res.status).toBe(200);
    const answerCalls = fetchMock.mock.calls.filter(([path]) => path === '/api/parental-control/answer');
    expect(answerCalls).toHaveLength(1);
    expect(answerCalls[0][1].body).toBe(JSON.stringify({
      token: 'challenge-token-4',
      answer: [5, 3, 4, 5, 2, 3, 5],
    }));
  });

  it('keeps focus inside a multi-digit blank until the width is typed', async () => {    // 7 + 5 = 12: the answer is two digits wide, so the first digit press
    // must stay in the cell (v1.75 regression: focus used to jump after the
    // first digit and slide the second digit into the next example).
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, {
        token: 'challenge-token-multi',
        gameType: 'pyramid',
        difficulty: '3_1',
        payload: {
          type: 'pyramid',
          titleKey: 'ui.pc.game.pyramid',
          rows: [[{ left: 7, op: '+', right: 5, result: null }]],
          prompt: 'ui.pc.prompt.pyramid',
        },
      }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, passToken: 'PASS-M', reward: { resources: [], item: null, overflow: true } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const promise = gatedFetch('/api/faction/attack', { method: 'POST' });
    await flush();

    const blanks = [...document.querySelectorAll('.pc-room-answer')];
    expect(blanks).toHaveLength(1);

    findButton('1')?.click();
    expect(blanks[0].textContent).toBe('1');
    // Still focused on the only cell, nothing else got the digit.
    expect(blanks[0].classList.contains('pc-focused')).toBe(true);

    findButton('2')?.click();
    expect(blanks[0].textContent).toBe('12');

    findButton('ui.pc.overlay.check')?.click();
    await flush();
    // Empty reward (overflow) shows the consolation star art.
    expect(
      document.querySelector('.pc-reward-card .pc-reward-art img')?.getAttribute('src') ?? '',
    ).toContain('/assets/parental/tiles/star.png');
    findButton('ui.pc.reward.continue')?.click();
    await flush();
    findButton('ui.pc.reward.continue')?.click();

    const res = await promise;
    expect(res.status).toBe(200);
    const answerCalls = fetchMock.mock.calls.filter(([path]) => path === '/api/parental-control/answer');
    expect(answerCalls[0][1].body).toBe(JSON.stringify({
      token: 'challenge-token-multi',
      answer: [12],
    }));
  });

  // v1.80: the reported trap — a mistyped 0 in a one-digit blank could not be
  // changed at all: the full cell swallowed new digits and ⌫ turned "5" into a
  // real "0" instead of clearing. Both repair paths must work.
  it('retypes a pyramid blank that was clicked back into', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, PYRAMID_CHALLENGE))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, passToken: 'PASS-FIX', reward: { resources: [], item: null, overflow: true } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const promise = gatedFetch('/api/faction/attack', { method: 'POST' });
    await flush();

    const blanks = [...document.querySelectorAll('.pc-room-answer')];
    expect(blanks).toHaveLength(7);
    // One wrong keypress in the second blank: 0 instead of 3.
    for (const digit of ['5', '0', '4', '3', '3', '2', '5']) {
      findButton(digit)?.click();
    }
    expect(blanks[1].textContent).toBe('0');

    // Click the mistaken blank and type the right digit — it replaces.
    blanks[1].click();
    findButton('3')?.click();
    expect(blanks[1].textContent).toBe('3');

    findButton('ui.pc.overlay.check')?.click();
    await flush();
    findButton('ui.pc.reward.continue')?.click();

    const res = await promise;
    expect(res.status).toBe(200);
    const answerCalls = fetchMock.mock.calls.filter(([path]) => path === '/api/parental-control/answer');
    expect(answerCalls).toHaveLength(1);
    expect(answerCalls[0][1].body).toBe(JSON.stringify({
      token: 'challenge-token-4',
      answer: [5, 3, 4, 3, 3, 2, 5],
    }));
  });

  it('clears a pyramid blank back to empty with backspace', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, PYRAMID_CHALLENGE))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, passToken: 'PASS-DEL', reward: { resources: [], item: null, overflow: true } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const promise = gatedFetch('/api/faction/attack', { method: 'POST' });
    await flush();

    const blanks = [...document.querySelectorAll('.pc-room-answer')];
    for (const digit of ['5', '0', '4', '3', '3', '2', '5']) {
      findButton(digit)?.click();
    }
    // The keypad keeps focus on the last blank once the board is full, so ⌫
    // deletes the value the player typed last.
    findButton('⌫')?.click();
    expect(blanks[6].textContent).toBe('?');
    findButton('2')?.click();
    expect(blanks[6].textContent).toBe('2');

    // A single wrong digit clears to the question mark, not to a real 0.
    blanks[1].click();
    findButton('⌫')?.click();
    expect(blanks[1].textContent).toBe('?');
    findButton('ui.pc.overlay.check')?.click();
    await flush();
    // An incomplete board must not reach the server.
    expect(
      fetchMock.mock.calls.filter(([path]) => path === '/api/parental-control/answer'),
    ).toHaveLength(0);
    expect(document.querySelector('.pc-error-msg')?.textContent).toBe(
      'ui.pc.overlay.incomplete',
    );

    findButton('3')?.click();
    expect(blanks[1].textContent).toBe('3');
    findButton('ui.pc.overlay.check')?.click();
    await flush();
    findButton('ui.pc.reward.continue')?.click();

    const res = await promise;
    expect(res.status).toBe(200);
    const answerCalls = fetchMock.mock.calls.filter(([path]) => path === '/api/parental-control/answer');
    expect(answerCalls).toHaveLength(1);
    expect(answerCalls[0][1].body).toBe(JSON.stringify({
      token: 'challenge-token-4',
      answer: [5, 3, 4, 3, 3, 2, 2],
    }));
  });

  it('solves connect the right word over picture columns', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, CONNECT_CHALLENGE))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, passToken: 'PASS-6', reward: { resources: [], item: null, overflow: true } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const promise = gatedFetch('/api/faction/attack', { method: 'POST' });
    await flush();

    // Two picture columns: left halves with pictures, bare second halves.
    expect(document.querySelectorAll('.pc-pair-col')).toHaveLength(2);
    const leftCards = [...document.querySelectorAll('.pc-pair-col:first-child .pc-pair-card')];
    expect(leftCards).toHaveLength(2);
    expect(
      leftCards[0].querySelector('.pc-pair-picture img.pc-picture-img')?.getAttribute('src'),
    ).toBe('/assets/parental/words/cat.png');
    expect(leftCards[0].querySelector('.pc-pair-half')?.textContent).toBe('КО');
    const rightCards = [...document.querySelectorAll('.pc-pair-right')];
    expect(rightCards.map((chip) => chip.textContent)).toEqual(['М', 'Т']);

    // Tap the left half, then its second half: КО+Т, ДО+М.
    findButton('КО')?.click();
    findButton('Т')?.click();
    findButton('ДО')?.click();
    findButton('М')?.click();
    findButton('ui.pc.overlay.check')?.click();
    await flush();
    findButton('ui.pc.reward.continue')?.click();

    const res = await promise;
    expect(res.status).toBe(200);
    const answerCalls = fetchMock.mock.calls.filter(([path]) => path === '/api/parental-control/answer');
    expect(answerCalls).toHaveLength(1);
    expect(answerCalls[0][1].body).toBe(JSON.stringify({
      token: 'challenge-token-5',
      answer: [1, 0],
    }));
  });

  it('pairs by pointer drag and swallows the post-drag click for 300ms', async () => {
    // Regression: the old one-shot suppressClick flag stuck after a drag that
    // ended without a drop, silently eating later taps (dead right cards).
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, CONNECT_CHALLENGE))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, passToken: 'PASS-7', reward: { resources: [], item: null, overflow: true } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const promise = gatedFetch('/api/faction/attack', { method: 'POST' });
    await flush();

    const leftCards = [...document.querySelectorAll('.pc-pair-col:first-child .pc-pair-card')];
    const rightCards = [...document.querySelectorAll('.pc-pair-right')];
    // jsdom keeps every rect at zero; give the right column real geometry so
    // nearestCard can resolve a drop target deterministically.
    rightCards.forEach((chip, i) => {
      chip.getBoundingClientRect = () => ({
        left: 180, top: 100 + i * 120, right: 260, bottom: 160 + i * 120,
        width: 80, height: 60, x: 180, y: 100 + i * 120,
        toJSON: () => ({}),
      });
    });
    /** @param {Element} el @param {string} type @param {number} x @param {number} y */
    const pointer = (el, type, x, y) => {
      el.dispatchEvent(new MouseEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true }));
    };

    // Drag КО onto Т (right column, index 1): down → far move → up.
    pointer(leftCards[0], 'pointerdown', 10, 10);
    pointer(leftCards[0], 'pointermove', 200, 250);
    pointer(leftCards[0], 'pointerup', 220, 250);
    await flush();
    expect(leftCards[0].classList.contains('pc-connected'), 'drag pairs КО+Т').toBe(true);

    // A drag that never produces a click (pointercancel) must not poison the
    // later taps: this is exactly how the old one-shot boolean flag stuck.
    pointer(leftCards[1], 'pointerdown', 10, 10);
    pointer(leftCards[1], 'pointermove', 120, 20);
    pointer(leftCards[1], 'pointercancel', 120, 20);
    await new Promise((resolve) => setTimeout(resolve, 350));
    leftCards[1].click();
    expect(leftCards[1].classList.contains('pc-picked'), 'tap works after a cancelled drag').toBe(true);

    // Finish by tapping М: ДО+М, answer [1, 0].
    rightCards[0].click();
    findButton('ui.pc.overlay.check')?.click();
    await flush();
    findButton('ui.pc.reward.continue')?.click();

    const res = await promise;
    expect(res.status).toBe(200);
    const answerCalls = fetchMock.mock.calls.filter(([path]) => path === '/api/parental-control/answer');
    expect(answerCalls[0][1].body).toBe(JSON.stringify({
      token: 'challenge-token-5',
      answer: [1, 0],
    }));
  });

  // v1.80: an earned pass lives in sessionStorage, so reloading the page no
  // longer throws away solved homework, and the client spends it on the next
  // gated action instead of asking for another task.
  it('attaches a stored pass and forgets it once the server spent it', async () => {
    sessionStorage.clear();
    setParentalPass('PASS-STORED');
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const res = await gatedFetch('/api/faction/attack', { method: 'POST' });
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ 'X-Parental-Pass': 'PASS-STORED' });
    expect(sessionStorage.getItem('tw_pc_pass')).toBeNull();
  });

  it('replaces a dead stored pass by solving a new task', async () => {
    sessionStorage.clear();
    setParentalPass('PASS-DEAD');
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, SNAKE_CHALLENGE))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, passToken: 'PASS-NEW', reward: { resources: [], item: null, overflow: false } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const promise = gatedFetch('/api/faction/attack', { method: 'POST' });
    await flush();
    await solveSnake();
    findButton('ui.pc.reward.continue')?.click();
    const res = await promise;

    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ 'X-Parental-Pass': 'PASS-DEAD' });
    const retried = fetchMock.mock.calls[fetchMock.mock.calls.length - 1][1];
    expect(retried.headers).toMatchObject({ 'X-Parental-Pass': 'PASS-NEW' });
    expect(sessionStorage.getItem('tw_pc_pass')).toBeNull();
  });

  // v1.85: the solved task pays experience too, and the reward card has to say so.
  it('shows the earned experience and level-up on the reward card', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(403, { error: 'parental_control_required' }))
      .mockResolvedValueOnce(jsonResponse(200, SNAKE_CHALLENGE))
      .mockResolvedValueOnce(jsonResponse(200, {
        ok: true,
        passToken: 'PASS-XP',
        reward: { resources: [], item: null, overflow: true },
        experience: { xp: 50, levelUp: true, newLevel: 2, moneyConverted: 0 },
      }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, attacked: true }));

    const events = [];
    const listener = (event) => events.push(event.type);
    window.addEventListener('tw:inventory-changed', listener);

    const promise = gatedFetch('/api/faction/attack', { method: 'POST' });
    await flush();
    await solveSnake();
    await flush();

    const line = document.querySelector('.pc-reward-xp');
    expect(line, document.querySelector('.pc-gate-card')?.textContent).toBeTruthy();
    expect(line.textContent).toContain('ui.pc.reward.xp');
    expect(line.textContent).toContain('ui.pc.reward.levelup');
    // The cached character row must be re-read by the open screens.
    expect(events).toContain('tw:inventory-changed');

    findButton('ui.pc.reward.continue')?.click();
    const res = await promise;
    expect(res.status).toBe(200);
    window.removeEventListener('tw:inventory-changed', listener);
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
