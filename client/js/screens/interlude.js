// v0.61: interlude card overlay. The world pushes a situation, the player picks
// one of two or three answers, the server resolves it. The card never blocks a
// battle: the server does not offer cards during a fight, and main.js queues a
// late offer until the battle screen is left.

import {
  chooseInterlude,
  declineInterlude,
} from '../api.js';
import { getLang, t } from '../i18n.js';

/**
 * @typedef {object} InterludeOffer
 * @property {number} id
 * @property {string} templateId
 * @property {string} titleKey
 * @property {string} bodyKey
 * @property {string} artId
 * @property {string} createdAt
 * @property {string} expiresAt
 * @property {number} expiresInMs
 * @property {Array<{ id: string, labelKey: string, hintKey: string, available: boolean, reason: string | null }>} choices
 */

/**
 * @typedef {object} InterludeEffects
 * @property {number} money
 * @property {Array<{ factionId: string, amount: number }>} reputation
 * @property {Array<{ itemId: string, qty: number }>} items
 * @property {Array<{ itemId: string, qty: number }>} itemsSkipped
 * @property {number} resourcesLost
 * @property {boolean} poiGranted
 * @property {boolean} locationLost
 * @property {boolean} questStarted
 */

/**
 * @typedef {object} InterludeChoiceResult
 * @property {string} resultKey
 * @property {InterludeEffects} report
 * @property {string | null} battleId
 * @property {string | null} battleError
 * @property {unknown} character
 */

/**
 * @typedef {object} InterludeOptions
 * @property {(character: Record<string, any>) => void} [onCharacter]
 * @property {(battleId: string) => void} [onBattle]
 * @property {() => void} [onClosed]
 */

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * @param {string} className
 * @param {string} text
 * @returns {HTMLButtonElement}
 */
function buttonEl(className, text) {
  const button = document.createElement('button');
  button.className = className;
  button.type = 'button';
  button.textContent = text;
  return button;
}

/**
 * @param {string} itemId
 * @returns {string}
 */
function itemName(itemId) {
  const text = t(`item.${itemId}.name`);
  return text.startsWith('[missing:') ? itemId : text;
}

/**
 * @param {string} factionId
 * @returns {string}
 */
function factionName(factionId) {
  const text = t(`faction.${factionId}.name`);
  return text.startsWith('[missing:') ? factionId : text;
}

/**
 * @param {InterludeEffects} report
 * @returns {string[]}
 */
function reportLines(report) {
  /** @type {string[]} */
  const lines = [];
  if (report.money !== 0) {
    lines.push(
      t('ui.interlude.reward.money', {
        value: report.money > 0 ? `+${report.money}` : `−${Math.abs(report.money)}`,
      }),
    );
  }
  if (report.items.length > 0) {
    lines.push(
      t('ui.interlude.reward.items', {
        list: report.items
          .map((entry) => `${itemName(entry.itemId)} ×${entry.qty}`)
          .join(', '),
      }),
    );
  }
  if (report.resourcesLost > 0) {
    lines.push(t('ui.interlude.reward.resources', { value: report.resourcesLost }));
  }
  for (const entry of report.reputation) {
    lines.push(
      t('ui.interlude.reward.reputation', {
        value: `${factionName(entry.factionId)} ${entry.amount > 0 ? '+' : '−'}${Math.abs(entry.amount)}`,
      }),
    );
  }
  if (report.poiGranted) lines.push(t('ui.interlude.reward.poi'));
  if (report.questStarted) lines.push(t('ui.interlude.reward.quest'));
  if (report.locationLost) lines.push(t('ui.interlude.reward.location_lost'));
  if (report.itemsSkipped.length > 0) lines.push(t('ui.interlude.overflow'));
  return lines;
}

/**
 * @param {HTMLElement} overlay
 * @param {InterludeOffer} offer
 * @param {InterludeOptions} options
 * @param {(pay: InterludeChoiceResult) => void} onResolved
 */
function renderChoices(overlay, offer, options, onResolved) {
  const card = overlay.querySelector('.interlude-card');
  if (!(card instanceof HTMLElement)) return;
  card.replaceChildren();
  card.append(renderArt(offer));

  const body = el('div', 'interlude-body');
  body.append(
    el('h3', 'interlude-title', t(offer.titleKey)),
    el('p', 'interlude-text', t(offer.bodyKey)),
  );

  const list = el('div', 'interlude-choices');
  let busy = false;
  for (const choice of offer.choices) {
    const button = buttonEl('interlude-choice', '');
    button.dataset.choiceId = choice.id;
    const label = el('span', 'interlude-choice-label', t(choice.labelKey));
    const hint = el(
      'span',
      'interlude-choice-hint',
      choice.available || !choice.reason
        ? t(choice.hintKey)
        : `${t(choice.hintKey)} · ${t(`ui.interlude.reason.${choice.reason}`)}`,
    );
    button.append(label, hint);
    if (!choice.available) {
      button.disabled = true;
      button.classList.add('is-locked');
    }
    button.addEventListener('click', async () => {
      if (busy || !choice.available) return;
      busy = true;
      button.classList.add('is-busy');
      const { status, data } = await chooseInterlude(offer.id, choice.id, getLang());
      busy = false;
      button.classList.remove('is-busy');
      if (status !== 200 || !data?.ok) {
        button.classList.add('is-error');
        hint.textContent = t('ui.interlude.error');
        return;
      }
      onResolved({
        resultKey: data.resultKey,
        report: data.report,
        battleId: data.battleId ?? null,
        battleError: data.battleError ?? null,
        character: data.character ?? null,
      });
    });
    list.append(button);
  }
  body.append(list);

  const close = buttonEl('interlude-close', t('ui.interlude.close'));
  close.addEventListener('click', async () => {
    await declineInterlude(offer.id).catch(() => null);
    options.onClosed?.();
    overlay.remove();
  });
  body.append(close);
  card.append(body);
}

/**
 * @param {InterludeOffer} offer
 * @returns {HTMLElement}
 */
function renderArt(offer) {
  const art = el('div', 'interlude-art');
  const image = document.createElement('img');
  image.src = `/assets/interludes/${offer.artId}.png`;
  image.alt = '';
  image.loading = 'eager';
  image.addEventListener('error', () => {
    art.classList.add('is-missing');
    image.remove();
  });
  art.append(image);
  return art;
}

/**
 * Shows one interlude card. Returns the overlay so callers/tests can inspect it.
 * @param {InterludeOffer} offer
 * @param {InterludeOptions} [options]
 * @returns {HTMLElement}
 */
export function showInterlude(offer, options = {}) {
  const overlay = el('div', 'interlude-overlay');
  overlay.dataset.interludeId = String(offer.id);
  const card = el('div', 'interlude-card');
  overlay.append(card);
  document.body.append(overlay);

  /**
   * @param {InterludeChoiceResult} result
   */
  const onResolved = (result) => {
    if (result.character) options.onCharacter?.(result.character);
    card.replaceChildren(renderArt(offer));
    const body = el('div', 'interlude-body');
    body.append(el('h3', 'interlude-title', t('ui.interlude.result_title')));
    body.append(el('p', 'interlude-text', t(result.resultKey)));
    const lines = reportLines(result.report);
    if (lines.length > 0) {
      const list = el('ul', 'interlude-report');
      for (const line of lines) list.append(el('li', '', line));
      body.append(list);
    }
    if (result.battleError) body.append(el('p', 'interlude-warning', t('ui.interlude.error')));
    if (result.battleId) body.append(el('p', 'interlude-battle', t('ui.interlude.battle')));
    const cont = buttonEl('interlude-continue', t('ui.interlude.continue'));
    cont.addEventListener('click', () => {
      overlay.remove();
      if (result.battleId) options.onBattle?.(result.battleId);
      else options.onClosed?.();
    });
    body.append(cont);
    card.append(body);
  };

  renderChoices(overlay, offer, options, onResolved);
  return overlay;
}
