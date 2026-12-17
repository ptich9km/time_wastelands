// v0.96: compact server-wide player leaderboard. Sortable by experience,
// kill rate (K/D) and economy (wealth). Falls back to AI world agents when
// the server has no player characters.

import { getLeaderboard } from '../api.js';
import { t } from '../i18n.js';
import { characterPortrait, spriteIcon } from '../icons.js';

const SORTS = /** @type {const} */ (['experience', 'kills', 'economy']);
const SORT_ICONS = {
  experience: ['/assets/icons/ui/leaderboard/experience.png', '/assets/icons/ui/nav_quests.png'],
  kills: ['/assets/icons/ui/leaderboard/kills.png', '/assets/icons/ui/attack.png'],
  economy: ['/assets/icons/ui/leaderboard/economy.png', '/assets/icons/ui/stat_money.png'],
};
const BOT_ROLE_KEYS = {
  killer: 'ui.location.players.role.raider',
  miner: 'ui.location.players.role.miner',
  producer: 'ui.location.players.role.trader',
};

/**
 * @typedef {object} LeaderboardEntry
 * @property {number} characterId
 * @property {string} name
 * @property {string} [nameKey]
 * @property {boolean} [isBot]
 * @property {string} [archetype]
 * @property {number} level
 * @property {string | null} profession
 * @property {string | null} factionId
 * @property {string} portrait
 * @property {string} gender
 * @property {boolean} hasCustomPortrait
 * @property {number} points
 * @property {{ totalXp: number, xp: number, xpNext: number }} experience
 * @property {{ kills: number, deaths: number, pvpKills: number, pvpDeaths: number, killRate: number, battlesWon: number, battlesLost: number }} kills
 * @property {{ wealth: number, money: number, itemsValue: number, bankValue: number }} economy
 * @property {number} rank
 */

/**
 * @typedef {object} LeaderboardOptions
 * @property {() => void} [onBack]
 * @property {{ sort?: string }} [initialState]
 * @property {(patch: { sort?: string }) => void} [onStateChange]
 */

/** @param {number | string} n */
function numbered(n) {
  return Number(n ?? 0).toLocaleString();
}

/** @param {LeaderboardEntry} entry */
function displayName(entry) {
  return entry.isBot && entry.nameKey ? t(entry.nameKey) : entry.name;
}

/** @param {LeaderboardEntry} entry */
function metaLine(entry) {
  const parts = [t('ui.location.players.meta', { level: entry.level ?? 0 })];
  if (entry.isBot && entry.archetype) {
    const roleKey = BOT_ROLE_KEYS[/** @type {keyof typeof BOT_ROLE_KEYS} */ (entry.archetype)];
    if (roleKey) parts.push(t(roleKey));
  } else if (entry.profession) {
    parts.push(t(`profession.${entry.profession}.name`));
  }
  if (entry.factionId) parts.push(t(`faction.${entry.factionId}.name`));
  return parts.join(' · ');
}

/** @param {LeaderboardEntry} entry @param {'experience'|'kills'|'economy'} sort */
function pointsText(entry, sort) {
  if (sort === 'kills') {
    return t('ui.leaderboard.points.kills', { rate: entry.kills.killRate });
  }
  if (sort === 'economy') {
    return t('ui.leaderboard.points.economy', { n: numbered(entry.economy.wealth) });
  }
  return t('ui.leaderboard.points.experience', { n: numbered(entry.experience.totalXp) });
}

/** @param {LeaderboardEntry} entry */
function detailTooltip(entry) {
  const lines = [
    t('ui.leaderboard.detail.experience', {
      level: entry.level,
      xp: numbered(entry.experience.xp),
      xpNext: numbered(entry.experience.xpNext),
    }),
    t('ui.leaderboard.detail.kills', {
      kills: entry.kills.kills,
      deaths: entry.kills.deaths,
      pvpKills: entry.kills.pvpKills,
      pvpDeaths: entry.kills.pvpDeaths,
    }),
    t('ui.leaderboard.detail.battles', {
      won: entry.kills.battlesWon,
      lost: entry.kills.battlesLost,
    }),
    t('ui.leaderboard.detail.economy', {
      money: numbered(entry.economy.money),
      items: numbered(entry.economy.itemsValue),
      bank: numbered(entry.economy.bankValue),
    }),
  ];
  return lines.join('\n');
}

/**
 * @param {HTMLElement} root
 * @param {LeaderboardOptions} [options]
 */
export function renderLeaderboard(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'leaderboard-screen';

  const head = document.createElement('div');
  head.className = 'leaderboard-head';
  const heading = document.createElement('div');
  heading.className = 'leaderboard-heading';
  const titleArt = spriteIcon(
    ['/assets/icons/ui/leaderboard/trophy.png', '/assets/icons/ui/nav_quests.png'],
    '🏆',
    'leaderboard-title-art',
  );
  titleArt.title = t('ui.leaderboard.title');
  const headingText = document.createElement('div');
  headingText.className = 'leaderboard-heading-text';
  const title = document.createElement('h2');
  title.className = 'leaderboard-title';
  title.textContent = t('ui.leaderboard.title');
  const subtitle = document.createElement('p');
  subtitle.className = 'leaderboard-subtitle';
  subtitle.textContent = t('ui.leaderboard.subtitle');
  headingText.append(title, subtitle);
  heading.append(titleArt, headingText);

  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'btn btn-secondary leaderboard-refresh';
  refreshBtn.textContent = t('ui.leaderboard.refresh');
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'btn btn-secondary leaderboard-back';
  backBtn.textContent = t('ui.leaderboard.back');
  backBtn.addEventListener('click', () => options.onBack?.());
  buttons.append(refreshBtn, backBtn);
  head.append(heading, buttons);

  const toolbar = document.createElement('div');
  toolbar.className = 'leaderboard-toolbar';
  const tabsEl = document.createElement('div');
  tabsEl.className = 'leaderboard-tabs';
  tabsEl.setAttribute('role', 'tablist');
  const countEl = document.createElement('span');
  countEl.className = 'leaderboard-count';
  toolbar.append(tabsEl, countEl);

  const messageEl = document.createElement('p');
  messageEl.className = 'leaderboard-message';
  const meEl = document.createElement('div');
  meEl.className = 'leaderboard-me';
  meEl.hidden = true;
  const list = document.createElement('div');
  list.className = 'leaderboard-list compact-window';

  wrap.append(head, toolbar, messageEl, meEl, list);
  root.replaceChildren(wrap);

  const initialSort =
    typeof options.initialState?.sort === 'string'
      && SORTS.includes(/** @type {any} */ (options.initialState.sort))
      ? /** @type {'experience'|'kills'|'economy'} */ (options.initialState.sort)
      : 'experience';
  let sort = initialSort;
  /** @type {{ sort: string, total: number, entries: LeaderboardEntry[], me: LeaderboardEntry | null } | null} */
  let state = null;
  let busy = false;

  function paintTabs() {
    tabsEl.replaceChildren();
    const labels = {
      experience: 'ui.leaderboard.tab.experience',
      kills: 'ui.leaderboard.tab.kills',
      economy: 'ui.leaderboard.tab.economy',
    };
    for (const key of SORTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'leaderboard-tab btn';
      btn.dataset.sort = key;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(key === sort));
      btn.classList.toggle('active', key === sort);
      btn.title = t(`ui.leaderboard.sort_tip.${key}`);
      btn.append(
        spriteIcon(SORT_ICONS[key], '•', 'leaderboard-tab-icon'),
        document.createTextNode(t(labels[key])),
      );
      btn.addEventListener('click', () => {
        if (busy || sort === key) return;
        sort = key;
        options.onStateChange?.({ sort });
        void load();
      });
      tabsEl.append(btn);
    }
  }

  /** @param {LeaderboardEntry} entry */
  function buildRow(entry) {
    const row = document.createElement('div');
    row.className = `leaderboard-row${entry.isBot ? ' is-bot' : ''}${
      state?.me && entry.characterId === state.me.characterId ? ' is-me' : ''
    }`;
    row.dataset.rank = String(entry.rank);
    row.dataset.characterId = String(entry.characterId);
    row.title = detailTooltip(entry);

    const rank = document.createElement('span');
    rank.className = `leaderboard-rank${entry.rank <= 3 ? ` rank-top rank-${entry.rank}` : ''}`;
    rank.textContent = `#${entry.rank}`;

    const avatarWrap = document.createElement('span');
    avatarWrap.className = 'leaderboard-avatar-wrap';
    if (entry.isBot) {
      avatarWrap.append(
        spriteIcon(
          ['/assets/icons/ui/city/city_robot.png'],
          '🤖',
          'leaderboard-avatar leaderboard-avatar-bot',
        ),
      );
    } else {
      avatarWrap.append(
        characterPortrait(
          {
            id: entry.characterId,
            portrait: entry.portrait,
            gender: entry.gender,
            has_custom_portrait: entry.hasCustomPortrait,
          },
          'leaderboard-avatar',
        ),
      );
    }

    const body = document.createElement('div');
    body.className = 'leaderboard-body';
    const nameLine = document.createElement('div');
    nameLine.className = 'leaderboard-name-line';
    const name = document.createElement('span');
    name.className = 'leaderboard-name';
    name.textContent = displayName(entry);
    nameLine.append(name);
    if (entry.isBot) {
      const botBadge = document.createElement('span');
      botBadge.className = 'leaderboard-bot-badge';
      botBadge.textContent = t('ui.leaderboard.bot_badge');
      nameLine.append(botBadge);
    }
    if (state?.me && entry.characterId === state.me.characterId) {
      const you = document.createElement('span');
      you.className = 'leaderboard-you';
      you.textContent = t('ui.leaderboard.you');
      nameLine.append(you);
    }
    const meta = document.createElement('span');
    meta.className = 'leaderboard-meta';
    meta.textContent = metaLine(entry);
    body.append(nameLine, meta);

    const points = document.createElement('span');
    points.className = 'leaderboard-points';
    points.textContent = pointsText(entry, sort);

    row.append(rank, avatarWrap, body, points);
    return row;
  }

  function render() {
    countEl.textContent = state
      ? t('ui.leaderboard.count', { n: state.total })
      : '';
    meEl.replaceChildren();
    const entries = state?.entries ?? [];
    if (entries.length === 0) {
      list.replaceChildren();
      const empty = document.createElement('p');
      empty.className = 'leaderboard-empty';
      empty.textContent = t('ui.leaderboard.empty');
      list.append(empty);
      meEl.hidden = true;
      return;
    }
    const fragment = document.createDocumentFragment();
    if (entries.every((entry) => entry.isBot)) {
      const note = document.createElement('p');
      note.className = 'leaderboard-bots-note';
      note.textContent = t('ui.leaderboard.bots_only');
      fragment.append(note);
    }
    for (const entry of entries) fragment.append(buildRow(entry));
    list.replaceChildren(fragment);
    const me = state?.me;
    if (me) {
      meEl.hidden = false;
      meEl.textContent = `${t('ui.leaderboard.me', {
        rank: me.rank,
        total: state?.total ?? 0,
      })} · ${pointsText(me, sort)}`;
    } else {
      meEl.hidden = true;
    }
  }

  async function load() {
    if (busy) return;
    busy = true;
    refreshBtn.disabled = true;
    messageEl.textContent = '';
    paintTabs();
    const res = await getLeaderboard(sort).catch(() => ({ status: 0, data: null }));
    busy = false;
    refreshBtn.disabled = false;
    if (res.status !== 200 || !res.data) {
      messageEl.textContent = t('ui.leaderboard.error');
      return;
    }
    state = res.data;
    render();
  }

  refreshBtn.addEventListener('click', () => void load());
  paintTabs();
  void load();
}
