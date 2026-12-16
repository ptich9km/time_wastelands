// v0.90: city prosperity block lives in the right rail, rigidly attached to
// the nearby characters panel. City actions stay out of the main action grid
// so the city screen keeps the scene and commands inside one viewport.

import { patrolCity, setHomeCity } from '../api.js';
import { getLang, t } from '../i18n.js';
import { itemIcon, spriteIcon } from '../icons.js';
import { bindCityIconHover, cityIconUrl, resolveCityIconKey } from '../city-icons.js';
import { openHelperModal } from './helper.js';

/**
 * @typedef {object} CityPanelOptions
 * @property {(battleId: string) => void} [onBattle]
 * @property {string} [headerIcon]
 */

const CITY_ERRORS = new Set([
  'not_found',
  'not_city',
  'not_in_location',
  'no_crime',
  'active_dungeon_run',
  'active_mission_run',
  'battle_already_active',
]);

/**
 * @param {string | undefined} code
 * @returns {string}
 */
function cityErrorText(code) {
  const key = CITY_ERRORS.has(code ?? '') ? code : 'not_found';
  return t(`ui.city.error.${key}`);
}

/**
 * Builds the city status card for the rail. The returned element keeps a
 * stable root so home-city and patrol actions can repaint in place without
 * touching the nearby panel above it.
 * @param {any} loc
 * @param {CityPanelOptions} [options]
 * @returns {HTMLElement}
 */
export function buildCityPanel(loc, options = {}) {
  const root = document.createElement('section');
  root.className = 'city-panel city-rail-panel';
  root.id = 'city-rail-panel';

  let notice = '';
  let noticeIsError = false;
  let busy = false;

  function paint() {
    const city = loc.city;
    root.classList.toggle('is-collapsing', city.prosperity <= 10);
    root.replaceChildren();

    const headEl = document.createElement('div');
    headEl.className = 'city-panel-head';
    const headerKey = resolveCityIconKey(options.headerIcon);
    if (headerKey) {
      const headerIcon = spriteIcon(
        [cityIconUrl(headerKey)],
        '',
        'city-head-icon city-action-icon',
      );
      headEl.append(headerIcon);
    }
    const title = document.createElement('h4');
    title.textContent = t('ui.city.title');
    headEl.append(title);

    const hintIcon = spriteIcon(
      ['/assets/icons/ui/help.png'],
      '?',
      'city-help-icon',
    );
    const hintText = city.homeCity
      ? t('ui.city.hint_home')
      : t('ui.city.hint');
    hintIcon.title = hintText;
    hintIcon.dataset.tooltip = hintText;
    hintIcon.setAttribute('aria-label', hintText);
    headEl.append(hintIcon);


    if (city.homeCity) {
      const badge = document.createElement('span');
      badge.className = 'city-home-badge';
      badge.textContent = t('ui.city.home_badge');
      headEl.append(badge);
    } else if (loc.isCurrent) {
      const homeBtn = document.createElement('button');
      homeBtn.type = 'button';
      homeBtn.className = 'btn btn-secondary city-home-btn';
      homeBtn.disabled = busy;
      homeBtn.append(
        spriteIcon(
          [cityIconUrl('rest')],
          '🏠',
          'city-btn-icon city-action-icon',
        ),
        document.createTextNode(t('ui.city.button.settle')),
      );
      bindCityIconHover(homeBtn, 'rest');
      homeBtn.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        notice = '';
        paint();
        const res = await setHomeCity(loc.id).catch(() => ({
          status: 0,
          data: null,
        }));
        busy = false;
        if (res.status === 200 && res.data) {
          loc.city = res.data.city;
          notice = t('ui.city.home_set', { city: t(loc.nameKey) });
          noticeIsError = false;
        } else {
          notice = cityErrorText(res.data?.error);
          noticeIsError = true;
        }
        paint();
      });
      headEl.append(homeBtn);
    }

    // v0.94: the helper robot is one click away from every city card.
    const helperBtn = document.createElement('button');
    helperBtn.type = 'button';
    helperBtn.className = 'city-helper-btn';
    helperBtn.title = t('ui.helper.open_tooltip');
    helperBtn.setAttribute('aria-label', t('ui.helper.open'));
    helperBtn.append(
      spriteIcon(
        [cityIconUrl('city_robot')],
        '🤖',
        'city-btn-icon city-action-icon',
      ),
    );
    bindCityIconHover(helperBtn, 'city_robot');
    helperBtn.addEventListener('click', () => {
      openHelperModal();
    });
    headEl.append(helperBtn);
    root.append(headEl);

    const meters = document.createElement('div');
    meters.className = 'city-meters';
    for (const meter of [
      {
        key: 'prosperity',
        value: city.prosperity,
        label: 'ui.city.prosperity',
        icon: cityIconUrl('prosperity'),
        fallback: '◈',
      },
      {
        key: 'crime',
        value: city.crime,
        label: 'ui.city.crime',
        icon: cityIconUrl('patrol_crime'),
        fallback: '⚔',
      },
    ]) {
      const row = document.createElement('div');
      row.className = `city-meter city-meter-${meter.key}`;
      const label = document.createElement('span');
      label.className = 'city-meter-label';
      label.append(
        spriteIcon([meter.icon], meter.fallback, 'city-meter-icon'),
        document.createTextNode(t(meter.label)),
      );
      const bar = document.createElement('div');
      bar.className = 'city-meter-bar';
      const fill = document.createElement('i');
      fill.style.width = `${Math.max(0, Math.min(100, Number(meter.value) || 0))}%`;
      bar.append(fill);
      const value = document.createElement('b');
      value.textContent = `${meter.value}%`;
      row.append(label, bar, value);
      if (meter.key === 'prosperity') {
        row.title = t('ui.city.prosperity_tooltip', {
          baseline: city.baseline ?? 50,
        });
      } else if (Number(meter.value) >= 70) {
        row.classList.add('high');
      }
      meters.append(row);
    }
    root.append(meters);

    if (city.prosperity <= 10) {
      const warn = document.createElement('p');
      warn.className = 'city-collapse-warning';
      warn.textContent = t('ui.city.collapsing');
      root.append(warn);
    }

    const contrib = document.createElement('p');
    contrib.className = 'city-contribution-line';
    contrib.textContent = t('ui.city.contribution', {
      points: city.contribution?.points ?? 0,
      sold: city.contribution?.soldValue ?? 0,
      wins: city.contribution?.crimeWins ?? 0,
    });
    root.append(contrib);

    // Seven-period contribution graph.
    const graphWrap = document.createElement('div');
    graphWrap.className = 'city-contribution-graph';
    const graphTitle = document.createElement('span');
    graphTitle.className = 'city-graph-title';
    graphTitle.textContent = t('ui.city.graph_title');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 252 64');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', t('ui.city.graph_title'));
    const history = city.history ?? [];
    const maxPoints = Math.max(
      1,
      ...history.map((/** @type {any} */ h) => Number(h.points) || 0),
    );
    const width = 25;
    const gap = 10;
    history.forEach((/** @type {any} */ point, /** @type {number} */ index) => {
      const value = Number(point.points) || 0;
      const height = Math.max(2, Math.round((value / maxPoints) * 46));
      const x = 4 + index * (width + gap);
      const y = 56 - height;
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', String(x));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', String(width));
      rect.setAttribute('height', String(height));
      rect.setAttribute('rx', '2');
      rect.setAttribute('class', `city-graph-bar${point.current ? ' current' : ''}`);
      const tip = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      tip.textContent = t('ui.city.graph.tooltip', {
        date: new Date(point.date).toLocaleDateString(),
        points: value,
        prosperity: point.prosperity,
        crime: point.crime,
      });
      rect.append(tip);
      svg.append(rect);
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('x', String(x + width / 2));
      label.setAttribute('y', '63');
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('class', 'city-graph-label');
      label.textContent = String(value);
      svg.append(label);
    });
    graphWrap.append(graphTitle, svg);
    root.append(graphWrap);

    const goods = document.createElement('div');
    goods.className = 'city-goods';
    const goodsLabel = document.createElement('span');
    goodsLabel.className = 'city-goods-label';
    goodsLabel.textContent = t('ui.city.goods_label');
    goods.append(goodsLabel);
    const unlocked = city.unlocked ?? [];
    if (unlocked.length === 0) {
      const none = document.createElement('span');
      none.className = 'city-goods-empty';
      none.textContent = t('ui.city.goods_none');
      goods.append(none);
    } else {
      for (const entry of unlocked) {
        const chip = document.createElement('span');
        chip.className = 'city-good-chip';
        chip.append(itemIcon(entry, '📦', 'city-good-icon'));
        chip.append(document.createTextNode(t(entry.nameKey)));
        chip.title = t('ui.city.goods_unlocked_at', { n: entry.minProsperity });
        goods.append(chip);
      }
    }
    root.append(goods);

    if (city.nextUnlock) {
      const next = document.createElement('p');
      next.className = 'city-next-unlock';
      next.textContent = t('ui.city.next_unlock', {
        item: t(city.nextUnlock.nameKey),
        n: city.nextUnlock.minProsperity,
      });
      root.append(next);
    }

    if (notice) {
      const message = document.createElement('p');
      message.className = `city-rail-message${noticeIsError ? ' inline-error' : ''}`;
      message.textContent = notice;
      root.append(message);
    }

    if (loc.isCurrent && options.onBattle && city.canPatrol) {
      const patrolBtn = document.createElement('button');
      patrolBtn.type = 'button';
      patrolBtn.className = 'btn btn-secondary city-patrol-btn';
      patrolBtn.disabled = busy;
      patrolBtn.append(
        spriteIcon(
          [cityIconUrl('patrol_crime')],
          '⚔',
          'city-btn-icon city-action-icon',
        ),
        document.createTextNode(t('ui.city.button.patrol')),
      );
      bindCityIconHover(patrolBtn, 'patrol_crime');
      patrolBtn.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        notice = '';
        paint();
        const res = await patrolCity(loc.id, getLang()).catch(() => ({
          status: 0,
          data: null,
        }));
        busy = false;
        if (res.status === 201 && res.data?.battleId) {
          options.onBattle?.(res.data.battleId);
          return;
        }
        notice = cityErrorText(res.data?.error);
        noticeIsError = true;
        paint();
      });
      root.append(patrolBtn);
    }
  }

  paint();
  return root;
}
