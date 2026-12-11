// v0.6: right-rail "Мир ржавого предела" panel. Shows scenario-master
// activities; solo battles can be joined directly from the rail.

import { getActivities, joinActivity } from '../api.js';
import { getLang, t } from '../i18n.js';
import { ensureRightRail } from './right-rail.js';

const MAX_ITEMS = 3;

/** @type {ReturnType<typeof setInterval> | null} */
let refreshTimer = null;
let generation = 0;
/** @type {HTMLElement | null} */
let panelEl = null;

/**
 * @typedef {object} WorldActivity
 * @property {string} id
 * @property {string} kind
 * @property {string} scope
 * @property {string} titleKey
 * @property {string} descriptionKey
 * @property {string} locationNameKey
 * @property {string} expiresAt
 */

/**
 * @typedef {object} WorldPanelOptions
 * @property {(battleId: string) => void} [onBattle]
 * @property {() => void} [onOpenFeed]
 */

export function disposeWorldPanel() {
  generation += 1;
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = null;
  panelEl?.remove();
  panelEl = null;
  document.querySelector('.world-panel')?.remove();
}

/**
 * @param {string} iso
 * @returns {string}
 */
function timeLeft(iso) {
  const left = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(left) || left <= 0) return '';
  const minutes = Math.ceil(left / 60_000);
  return t('ui.world.minutes_left', { minutes });
}

/**
 * @param {WorldActivity} activity
 * @returns {string}
 */
function iconFor(activity) {
  if (activity.kind === 'solo_battle') return '👤';
  return '🌍';
}

/**
 * @param {WorldActivity} activity
 * @param {WorldPanelOptions} options
 * @param {HTMLElement} panel
 * @returns {HTMLElement}
 */
function activityRow(activity, options, panel) {
  const row = document.createElement('div');
  row.className = `world-activity ${activity.scope} tone-${
    activity.kind === 'solo_battle' ? 'danger' : 'mystery'
  }`;

  const head = document.createElement('div');
  head.className = 'world-activity-head';
  const title = document.createElement('strong');
  title.textContent = `${iconFor(activity)} ${t(activity.titleKey)}`;
  const left = document.createElement('span');
  left.className = 'world-activity-time';
  left.textContent = timeLeft(activity.expiresAt);
  head.append(title, left);

  const place = document.createElement('p');
  place.className = 'world-activity-location';
  place.textContent = t('ui.world.at_location', {
    location: t(activity.locationNameKey),
  });

  const desc = document.createElement('p');
  desc.className = 'world-activity-desc';
  desc.textContent = t(activity.descriptionKey, {
    location: t(activity.locationNameKey),
  });

  row.append(head, place, desc);

  if (activity.kind === 'solo_battle') {
    const join = document.createElement('button');
    join.type = 'button';
    join.className = 'btn btn-secondary world-activity-join';
    join.textContent = t('ui.world.join');
    join.addEventListener('click', async () => {
      join.disabled = true;
      join.textContent = t('ui.world.joining');
      const { status, data } = await joinActivity(activity.id, getLang()).catch(
        () => ({ status: 0, data: null }),
      );
      if (status === 200 && data?.battle?.id) {
        options.onBattle?.(data.battle.id);
        return;
      }
      join.disabled = false;
      join.textContent = t('ui.world.join');
      const error = document.createElement('p');
      error.className = 'world-activity-error';
      error.textContent = t(
        status === 409 || status === 400
          ? 'ui.world.error.unavailable'
          : 'ui.world.error.join',
      );
      panel.querySelector('.world-activity-error')?.remove();
      panel.append(error);
    });
    row.append(join);
  } else {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'world-activity-link';
    more.textContent = t('ui.world.more');
    more.addEventListener('click', () => options.onOpenFeed?.());
    row.append(more);
  }
  return row;
}

/**
 * @param {HTMLElement} panel
 * @param {WorldPanelOptions} options
 * @returns {Promise<void>}
 */
async function paint(panel, options) {
  const { status, data } = await getActivities().catch(() => ({
    status: 0,
    data: null,
  }));
  if (!panel.isConnected) return;
  const list = panel.querySelector('.world-panel-list');
  if (!list) return;
  list.replaceChildren();
  const activities = status === 200 && Array.isArray(data?.activities)
    ? data.activities.slice(0, MAX_ITEMS)
    : [];
  if (activities.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'world-panel-empty';
    empty.textContent = t('ui.world.empty');
    list.append(empty);
    return;
  }
  for (const activity of activities) {
    list.append(activityRow(activity, options, panel));
  }
  for (const boss of data?.bosses ?? []) {
    const row = document.createElement('div');
    row.className = 'world-activity server tone-danger';
    const head = document.createElement('div');
    head.className = 'world-activity-head';
    const title = document.createElement('strong');
    title.textContent = `☠️ ${t(boss.dungeonNameKey)}`;
    head.append(title);
    const detail = document.createElement('p');
    detail.className = 'world-activity-desc';
    detail.textContent = t('ui.world.boss_active');
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'world-activity-link';
    more.textContent = t('ui.world.more');
    more.addEventListener('click', () => options.onOpenFeed?.());
    row.append(head, detail, more);
    list.append(row);
  }
}

/**
 * @param {WorldPanelOptions} [options]
 * @returns {Promise<void>}
 */
export async function renderWorldPanel(options = {}) {
  const mine = ++generation;
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = null;
  const rail = ensureRightRail();
  const panel = panelEl?.isConnected ? panelEl : document.createElement('section');
  panel.className = 'world-panel';
  panel.replaceChildren();
  const title = document.createElement('p');
  title.className = 'world-panel-title';
  title.textContent = t('ui.world.title');
  const subtitle = document.createElement('p');
  subtitle.className = 'world-panel-subtitle';
  subtitle.textContent = t('ui.world.subtitle');
  const list = document.createElement('div');
  list.className = 'world-panel-list';
  const footer = document.createElement('button');
  footer.type = 'button';
  footer.className = 'world-panel-footer';
  footer.textContent = t('ui.world.open_feed');
  footer.addEventListener('click', () => options.onOpenFeed?.());
  panel.append(title, subtitle, list, footer);
  panelEl = panel;
  if (panel.parentElement !== rail.world) rail.world.replaceChildren(panel);

  await paint(panel, options);
  if (mine !== generation || !panel.isConnected) return;
  refreshTimer = setInterval(() => {
    if (!panel.isConnected) {
      disposeWorldPanel();
      return;
    }
    void paint(panel, options);
  }, 15_000);
}
