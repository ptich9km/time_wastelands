// v0.63: expedition board. The server owns the offers, the run and the fights;
// this screen only shows the three generated runs and launches the next battle.

import {
  exitExpedition,
  getExpeditions,
  nextExpeditionRoom,
  startExpedition,
} from '../api.js';
import { getLang, t } from '../i18n.js';

/**
 * @typedef {object} ExpeditionModifierView
 * @property {string} id
 * @property {string} nameKey
 * @property {string} descriptionKey
 */

/**
 * @typedef {object} ExpeditionOffer
 * @property {string} id
 * @property {string} locationId
 * @property {string} locationNameKey
 * @property {string[]} modifierIds
 * @property {ExpeditionModifierView[]} modifiers
 * @property {number} rooms
 * @property {number} rewardMoney
 * @property {number} danger
 */

/**
 * @typedef {object} ExpeditionRun
 * @property {number} id
 * @property {string} locationId
 * @property {string} locationNameKey
 * @property {'active' | 'completed' | 'failed'} status
 * @property {number} rooms
 * @property {number} cleared
 * @property {number} rewardMoney
 * @property {ExpeditionModifierView[]} modifiers
 */

/**
 * @typedef {object} ExpeditionsPayload
 * @property {ExpeditionOffer[]} offers
 * @property {ExpeditionRun | null} run
 * @property {boolean} eligible
 * @property {number} minDanger
 */

/**
 * @typedef {object} ExpeditionsOptions
 * @property {() => void} [onBack]
 * @property {(battleId: string) => void} [onBattle]
 */

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * @param {ExpeditionModifierView[]} modifiers
 * @returns {HTMLElement}
 */
function modifierChips(modifiers) {
  const list = el('div', 'expedition-mods');
  for (const modifier of modifiers) {
    const chip = el('span', 'expedition-mod');
    chip.textContent = t(modifier.nameKey);
    chip.title = t(modifier.descriptionKey);
    list.append(chip);
  }
  return list;
}

/**
 * @param {ExpeditionRun} run
 * @param {(button: HTMLButtonElement) => void} onNext
 * @param {(button: HTMLButtonElement) => void} onExit
 * @param {boolean} busy
 * @returns {HTMLElement}
 */
function runCard(run, onNext, onExit, busy) {
  const card = el('div', 'panel expedition-run');
  card.append(el('h3', 'expedition-title', t(run.locationNameKey)));
  const status = el(
    'p',
    'expedition-status',
    run.status === 'completed'
      ? t('ui.expeditions.completed')
      : run.status === 'failed'
        ? t('ui.expeditions.failed')
        : t('ui.expeditions.progress', { done: run.cleared, total: run.rooms }),
  );
  card.append(status);
  card.append(modifierChips(run.modifiers));
  card.append(
    el('p', 'muted', t('ui.expeditions.reward', { money: run.rewardMoney })),
  );
  if (run.status === 'active' && run.cleared < run.rooms) {
    const next = el('button', 'btn', t('ui.expeditions.next'));
    next.type = 'button';
    next.disabled = busy;
    next.addEventListener('click', () => onNext(next));
    card.append(next);
    const exit = el('button', 'btn btn-secondary', t('ui.expeditions.exit'));
    exit.type = 'button';
    exit.disabled = busy;
    exit.addEventListener('click', () => onExit(exit));
    card.append(exit);
  }
  return card;
}

/**
 * @param {ExpeditionOffer} offer
 * @param {(offer: ExpeditionOffer, button: HTMLButtonElement) => void} onStart
 * @param {boolean} busy
 * @returns {HTMLElement}
 */
function offerRow(offer, onStart, busy) {
  const row = el('div', 'panel expedition-offer');
  const head = el('div', 'expedition-offer-head');
  head.append(el('h3', 'expedition-title', t(offer.locationNameKey)));
  head.append(
    el('span', 'expedition-reward', t('ui.expeditions.reward', { money: offer.rewardMoney })),
  );
  row.append(
    el('p', 'muted', t('ui.expeditions.rooms', { n: offer.rooms, danger: offer.danger })),
  );
  row.append(head);
  row.append(modifierChips(offer.modifiers));
  const start = el('button', 'btn', t('ui.expeditions.start'));
  start.type = 'button';
  start.disabled = busy;
  start.addEventListener('click', () => onStart(offer, start));
  row.append(start);
  return row;
}

/**
 * @param {HTMLElement} root
 * @param {ExpeditionsOptions} [options]
 */
export function renderExpeditions(root, options = {}) {
  root.replaceChildren();
  const wrap = el('div', 'expeditions-screen');
  root.append(wrap);
  const head = el('div', 'expeditions-head');
  head.append(el('h2', 'screen-title', t('ui.expeditions.title')));
  const back = el('button', 'btn btn-secondary', t('ui.expeditions.back'));
  back.type = 'button';
  back.addEventListener('click', () => options.onBack?.());
  head.append(back);
  wrap.append(head);
  wrap.append(el('p', 'muted', t('ui.expeditions.hint')));
  const body = el('div', 'expeditions-body');
  wrap.append(body);
  const message = el('p', 'battle-error');
  wrap.append(message);

  let busy = false;
  /**
   * @param {HTMLButtonElement} button
   * @param {boolean} value
   */
  const setBusy = (button, value) => {
    busy = value;
    button.disabled = value;
  };

  const load = async () => {
    const { status, data } = await getExpeditions();
    body.replaceChildren();
    if (status !== 200 || !data) {
      body.append(el('p', 'muted', t('ui.error.data')));
      return;
    }
    /** @type {ExpeditionsPayload} */
    const payload = data;
    if (payload.run && payload.run.status === 'active') {
      body.append(
        runCard(
          payload.run,
          async (/** @type {HTMLButtonElement} */ button) => {
            setBusy(button, true);
            const result = await nextExpeditionRoom(getLang());
            if (result.status === 201 && result.data?.battle) {
              options.onBattle?.(result.data.battle.id);
              return;
            }
            setBusy(button, false);
            message.textContent = t('ui.error.data');
          },
          async (/** @type {HTMLButtonElement} */ button) => {
            setBusy(button, true);
            await exitExpedition();
            await load();
          },
          busy,
        ),
      );
    } else {
      if (payload.run) {
        body.append(runCard(payload.run, () => {}, () => {}, true));
      }
      if (!payload.eligible || payload.offers.length === 0) {
        body.append(
          el(
            'p',
            'muted',
            t('ui.expeditions.not_here', { danger: payload.minDanger }),
          ),
        );
      } else {
        for (const offer of payload.offers) {
          body.append(
            offerRow(
              offer,
              async (
                /** @type {ExpeditionOffer} */ entry,
                /** @type {HTMLButtonElement} */ button,
              ) => {
                setBusy(button, true);
                const result = await startExpedition(entry.id, getLang());
                if (result.status === 201 && result.data?.battle) {
                  options.onBattle?.(result.data.battle.id);
                  return;
                }
                setBusy(button, false);
                if (result.status === 429 && result.data?.error === 'cooldown') {
                  const until = Date.parse(result.data.cooldownUntil ?? '');
                  const minutes = Number.isFinite(until)
                    ? Math.max(1, Math.ceil((until - Date.now()) / 60000))
                    : 1;
                  message.textContent = t('ui.expeditions.error.cooldown', { minutes });
                } else {
                  message.textContent = t('ui.error.data');
                }
              },
              busy,
            ),
          );
        }
      }
    }
  };

  void load();
}
