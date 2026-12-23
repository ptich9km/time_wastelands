// @vitest-environment jsdom

// v1.74: the parental-control settings moved to the account screen behind a
// PIN. The character sheet has no settings affordance; the character-select
// gear opens a PIN modal whose verification is server-side, and the settings
// screen reuses the verified PIN for its protected saves.

import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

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

import { renderParentalControl } from '../client/js/screens/parental-control/index.js';
import { openParentalPinGate } from '../client/js/screens/parental-control/pin-modal.js';

/** @param {number} status @param {any} body */
function jsonResponse(status, body) {
  return {
    ok: status < 400,
    status,
    clone() { return jsonResponse(status, body); },
    json: async () => body,
  };
}

async function flush(times = 6) {
  for (let i = 0; i < times; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** @param {HTMLElement | undefined | null} root @param {string} selector */
function q(root, selector) {
  return /** @type {HTMLInputElement | HTMLButtonElement | null} */ (root?.querySelector(selector) ?? null);
}

describe('v1.74 parental settings behind a PIN', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    fetchMock.mockReset();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('opens the settings without a prompt when no PIN is set', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { pinSet: false }));
    const result = await openParentalPinGate();
    expect(result).toBe('');
    expect(document.querySelector('.pc-pin-overlay')).toBeNull();
  });

  it('rejects a wrong PIN, accepts the right one and returns it', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { pinSet: true }))
      .mockResolvedValueOnce(jsonResponse(400, { error: 'pc_pin_invalid' }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));

    let resolved;
    const promise = openParentalPinGate().then((pin) => { resolved = pin; return pin; });
    await flush();

    const overlay = /** @type {HTMLElement} */ (document.querySelector('.pc-pin-overlay'));
    expect(overlay).toBeTruthy();
    const input = q(overlay, '.pc-pin-input');
    input.value = '0000';
    q(overlay, '[data-pin-go]')?.click();
    await flush();
    expect(overlay.querySelector('.pc-pin-error')?.textContent).toContain('ui.pc.pin.wrong');
    expect(resolved).toBeUndefined();

    input.value = '1357';
    q(overlay, '[data-pin-go]')?.click();
    expect(await promise).toBe('1357');
    expect(document.querySelector('.pc-pin-overlay')).toBeNull();
  });

  it('closes on cancel and resolves null', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { pinSet: true }));
    const promise = openParentalPinGate();
    await flush();
    const overlay = /** @type {HTMLElement} */ (document.querySelector('.pc-pin-overlay'));
    q(overlay, '[data-pin-cancel]')?.click();
    expect(await promise).toBeNull();
    expect(document.querySelector('.pc-pin-overlay')).toBeNull();
  });

  it('saves the difficulty with the PIN and surfaces pin errors', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { parental_control: 1, difficulty_level: '2_1', pinSet: true }))
      .mockResolvedValueOnce(jsonResponse(400, { error: 'pc_pin_invalid' }))
      .mockResolvedValueOnce(jsonResponse(200, { parental_control: 1, difficulty_level: '4_1' }));

    renderParentalControl(root, { pin: '1357' });
    await flush();

    // pinSet hides the new-PIN row and prefills the PIN from the entry modal.
    const pinRow = /** @type {HTMLElement} */ (root.querySelector('#pc-pin-row'));
    const newPinRow = /** @type {HTMLElement} */ (root.querySelector('#pc-newpin-row'));
    expect(pinRow.hidden).toBe(false);
    expect(newPinRow.hidden).toBe(true);
    const pinInput = /** @type {HTMLInputElement} */ (root.querySelector('#pc-pin-input'));
    expect(pinInput.value).toBe('1357');

    q(root, '#pc-save-btn')?.click();
    await flush();
    expect(root.querySelector('#pc-error')?.textContent).toContain('ui.pc.error.pc_pin_invalid');

    const grade = /** @type {HTMLSelectElement} */ (root.querySelector('#pc-grade-select'));
    grade.value = '4';
    q(root, '#pc-save-btn')?.click();
    await flush();
    expect(root.querySelector('#pc-error')?.hidden).toBe(true);
    expect(root.querySelector('#pc-level-display')?.textContent).toContain('ui.pc.level_value');

    const saves = fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/parental-control/settings'));
    expect(saves).toHaveLength(2);
    expect(JSON.parse(saves[0][1].body)).toEqual({ difficulty: '2_1', pin: '1357' });
    expect(JSON.parse(saves[1][1].body)).toEqual({ difficulty: '4_1', pin: '1357' });
  });

  it('asks for a new PIN when enabling control on an account without one', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { parental_control: 0, difficulty_level: '1_1', pinSet: false }))
      .mockResolvedValueOnce(jsonResponse(200, { parental_control: 1, difficulty_level: '1_1' }));

    renderParentalControl(root, {});
    await flush();
    expect(root.querySelector('#pc-newpin-row')?.hidden).toBe(false);

    const newPin = /** @type {HTMLInputElement} */ (root.querySelector('#pc-newpin-input'));
    newPin.value = '2468';
    q(root, '#pc-toggle-btn')?.click();
    await flush();

    const saves = fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/parental-control/settings'));
    expect(JSON.parse(saves[0][1].body)).toEqual({ enabled: true, newPin: '2468' });
    // After the successful enable the client treats the new PIN as current.
    expect(root.querySelector('#pc-newpin-row')?.hidden).toBe(true);
  });
});
