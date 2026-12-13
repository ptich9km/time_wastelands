// @vitest-environment jsdom
// v0.61: the interlude card. Pins what the player sees: the illustration slot,
// the answer buttons with their cost hints, a locked answer with the reason,
// and the result report after the server answers.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getDictionary: vi.fn(),
    chooseInterlude: vi.fn(),
    declineInterlude: vi.fn(),
  };
});

import * as api from '../client/js/api.js';
import { setLang } from '../client/js/i18n.js';
import { showInterlude } from '../client/js/screens/interlude.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data', 'i18n', 'ru.json'), 'utf8'));

const OFFER = {
  id: 7,
  templateId: 'robbers',
  titleKey: 'interlude.robbers.title',
  bodyKey: 'interlude.robbers.body',
  artId: 'robbers',
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 600000).toISOString(),
  expiresInMs: 600000,
  choices: [
    {
      id: 'pay',
      labelKey: 'interlude.robbers.pay.label',
      hintKey: 'interlude.robbers.pay.hint',
      available: true,
      reason: null,
    },
    {
      id: 'refuse',
      labelKey: 'interlude.robbers.refuse.label',
      hintKey: 'interlude.robbers.refuse.hint',
      available: true,
      reason: null,
    },
    {
      id: 'name_faction',
      labelKey: 'interlude.robbers.name_faction.label',
      hintKey: 'interlude.robbers.name_faction.hint',
      available: false,
      reason: 'reputation',
    },
  ],
};

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  api.getDictionary.mockResolvedValue(RU);
  document.body.innerHTML = '';
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('v0.61 interlude card', () => {
  it('renders the art slot, the text and one button per answer', () => {
    showInterlude(OFFER);
    const overlay = document.querySelector('.interlude-overlay');
    expect(overlay).toBeTruthy();
    expect(overlay.dataset.interludeId).toBe('7');
    expect(document.querySelector('.interlude-art img')?.getAttribute('src')).toBe(
      '/assets/interludes/robbers.png',
    );
    expect(document.querySelector('.interlude-title')?.textContent).toBe(
      RU['interlude.robbers.title'],
    );
    expect(document.querySelector('.interlude-text')?.textContent).toBe(
      RU['interlude.robbers.body'],
    );
    expect(document.querySelectorAll('.interlude-choice')).toHaveLength(3);
  });

  it('disables a locked answer and appends the server reason', () => {
    showInterlude(OFFER);
    const locked = document.querySelector('[data-choice-id="name_faction"]');
    expect(locked.disabled).toBe(true);
    expect(locked.textContent).toContain(RU['ui.interlude.reason.reputation']);
  });

  it('posts the choice and shows the result report', async () => {
    api.chooseInterlude.mockResolvedValue({
      status: 200,
      data: {
        ok: true,
        resultKey: 'interlude.robbers.pay.result',
        report: {
          money: 0,
          reputation: [],
          items: [],
          itemsSkipped: [],
          resourcesLost: 4,
          poiGranted: false,
          locationLost: false,
        },
        battleId: null,
        battleError: null,
        character: { money: 0 },
      },
    });
    const onCharacter = vi.fn();
    showInterlude(OFFER, { onCharacter });
    document.querySelector('[data-choice-id="pay"]').click();
    await settle();

    expect(api.chooseInterlude).toHaveBeenCalledWith(7, 'pay', 'ru');
    expect(onCharacter).toHaveBeenCalledWith({ money: 0 });
    expect(document.querySelector('.interlude-text')?.textContent).toBe(
      RU['interlude.robbers.pay.result'],
    );
    const report = document.querySelector('.interlude-report')?.textContent ?? '';
    expect(report).toContain(RU['ui.interlude.reward.resources'].replace('{value}', '4'));
    expect(document.querySelector('.interlude-continue')).toBeTruthy();
  });

  it('opens the battle after a fight answer', async () => {
    api.chooseInterlude.mockResolvedValue({
      status: 200,
      data: {
        ok: true,
        resultKey: 'interlude.robbers.refuse.result',
        report: {
          money: 0,
          reputation: [],
          items: [],
          itemsSkipped: [],
          resourcesLost: 0,
          poiGranted: false,
          locationLost: false,
        },
        battleId: 'battle-1',
        battleError: null,
        character: null,
      },
    });
    const onBattle = vi.fn();
    showInterlude(OFFER, { onBattle });
    document.querySelector('[data-choice-id="refuse"]').click();
    await settle();
    expect(document.querySelector('.interlude-battle')).toBeTruthy();
    document.querySelector('.interlude-continue').click();
    expect(onBattle).toHaveBeenCalledWith('battle-1');
    expect(document.querySelector('.interlude-overlay')).toBeNull();
  });

  it('declines the card and closes the overlay', async () => {
    api.declineInterlude.mockResolvedValue({ status: 200, data: { ok: true } });
    const onClosed = vi.fn();
    showInterlude(OFFER, { onClosed });
    document.querySelector('.interlude-close').click();
    await settle();
    expect(api.declineInterlude).toHaveBeenCalledWith(7);
    expect(onClosed).toHaveBeenCalled();
    expect(document.querySelector('.interlude-overlay')).toBeNull();
  });

  it('keeps the card open when the answer fails', async () => {
    api.chooseInterlude.mockResolvedValue({ status: 409, data: { error: 'battle_already_active' } });
    showInterlude(OFFER);
    document.querySelector('[data-choice-id="pay"]').click();
    await settle();
    expect(document.querySelector('.interlude-overlay')).toBeTruthy();
    expect(document.querySelector('[data-choice-id="pay"]').classList.contains('is-error')).toBe(true);
  });
});
