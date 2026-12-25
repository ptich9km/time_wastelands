// v1.76: character achievements. Compact full-bleed window in the
// leaderboard style: group tabs, badge cards with progress bars and the
// newly-unlocked highlights from the lazy evaluation.

import { getAchievements } from '../api.js';
import { t } from '../i18n.js';
import { spriteIcon } from '../icons.js';

const GROUPS = /** @type {const} */ (['all', 'combat', 'wealth', 'character', 'world', 'quests', 'craft']);

const GROUP_ICONS = {
  combat: ['/assets/icons/ui/achievements/combat.png', '/assets/icons/ui/attack.png'],
  wealth: ['/assets/icons/ui/achievements/wealth.png', '/assets/icons/ui/stat_money.png'],
  character: ['/assets/icons/ui/achievements/character.png', '/assets/icons/ui/leaderboard/crown.png'],
  world: ['/assets/icons/ui/achievements/world.png', '/assets/icons/ui/leaderboard/compass.png'],
  quests: ['/assets/icons/ui/achievements/quests.png', '/assets/icons/ui/nav_quests.png'],
  craft: ['/assets/icons/ui/achievements/craft.png', '/assets/icons/ui/leaderboard/chart.png'],
};

/**
 * @typedef {object} AchievementView
 * @property {string} id
 * @property {string} group
 * @property {number} tier
 * @property {string} metric
 * @property {number} threshold
 * @property {number} rewardMoney
 * @property {string} nameKey
 * @property {string} descKey
 * @property {number} progress
 * @property {boolean} unlocked
 * @property {string | null} unlockedAt
 */

/**
 * @typedef {object} AchievementsData
 * @property {AchievementView[]} achievements
 * @property {number} unlockedCount
 * @property {number} totalCount
 * @property {AchievementView[]} [newlyUnlocked]
 */

/**
 * @typedef {object} AchievementsOptions
 * @property {() => void} [onBack]
 * @property {boolean} [embedded]
 * @property {{ group?: string }} [initialState]
 * @property {(patch: { group?: string }) => void} [onStateChange]
 */

/** @param {number | string} n */
function numbered(n) {
  return Number(n ?? 0).toLocaleString();
}

/** @param {AchievementView} entry */
function cardTooltip(entry) {
  const lines = [
    t(entry.descKey),
    t('ui.achievements.progress', { progress: numbered(entry.progress), threshold: numbered(entry.threshold) }),
    t('ui.achievements.reward', { n: numbered(entry.rewardMoney) }),
    t(`ui.achievements.group_hint.${entry.group}`),
  ];
  if (entry.unlockedAt) lines.push(t('ui.achievements.unlocked_at', { date: entry.unlockedAt.slice(0, 10) }));
  return lines.join('\n');
}

/** @param {AchievementView} entry */
function buildCard(entry) {
  const card = document.createElement('div');
  card.className = `achievement-card tier-${entry.tier}${entry.unlocked ? ' is-unlocked' : ' is-locked'}`;
  card.dataset.achievementId = entry.id;
  card.dataset.group = entry.group;
  card.dataset.tier = String(entry.tier);
  card.title = cardTooltip(entry);

  const art = spriteIcon(
    [...(GROUP_ICONS[/** @type {keyof typeof GROUP_ICONS} */ (entry.group)] ?? [])],
    entry.unlocked ? '🏅' : '🔒',
    'achievement-badge',
  );
  const ring = document.createElement('span');
  ring.className = 'achievement-badge-wrap';
  ring.append(art);

  const body = document.createElement('div');
  body.className = 'achievement-body';
  const head = document.createElement('div');
  head.className = 'achievement-head';
  const name = document.createElement('span');
  name.className = 'achievement-name';
  name.textContent = t(entry.nameKey);
  const tier = document.createElement('span');
  tier.className = 'achievement-tier';
  tier.textContent = t(`ui.achievements.tier.${entry.tier}`);
  head.append(name, tier);

  const desc = document.createElement('p');
  desc.className = 'achievement-desc';
  desc.textContent = t(entry.descKey);

  const barWrap = document.createElement('div');
  barWrap.className = 'achievement-progress';
  const bar = document.createElement('span');
  bar.className = 'achievement-progress-fill';
  const ratio = entry.threshold > 0 ? Math.min(1, entry.progress / entry.threshold) : 1;
  bar.style.width = `${Math.round(ratio * 100)}%`;
  barWrap.append(bar);

  const foot = document.createElement('div');
  foot.className = 'achievement-foot';
  const progressText = document.createElement('span');
  progressText.className = 'achievement-progress-text';
  progressText.textContent = entry.unlocked
    ? t('ui.achievements.progress_done')
    : t('ui.achievements.progress', { progress: numbered(entry.progress), threshold: numbered(entry.threshold) });
  const reward = document.createElement('span');
  reward.className = 'achievement-reward';
  reward.textContent = t('ui.achievements.reward', { n: numbered(entry.rewardMoney) });
  foot.append(progressText, reward);

  body.append(head, desc, barWrap, foot);
  card.append(ring, body);
  return card;
}

/**
 * @param {HTMLElement} root
 * @param {AchievementsOptions} [options]
 */
export function renderAchievements(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = options.embedded
    ? 'achievements-screen achievements-embedded'
    : 'achievements-screen';

  const head = document.createElement('div');
  head.className = 'achievements-head';
  const heading = document.createElement('div');
  heading.className = 'achievements-heading';
  const titleArt = spriteIcon(
    ['/assets/icons/ui/achievements/emblem.png', '/assets/icons/ui/leaderboard/trophy.png'],
    '🏅',
    'achievements-title-art',
  );
  titleArt.title = t('ui.achievements.title');
  const headingText = document.createElement('div');
  headingText.className = 'achievements-heading-text';
  const title = document.createElement('h2');
  title.className = 'achievements-title';
  title.textContent = t('ui.achievements.title');
  const subtitle = document.createElement('p');
  subtitle.className = 'achievements-subtitle';
  subtitle.textContent = t('ui.achievements.subtitle');
  headingText.append(title, subtitle);
  heading.append(titleArt, headingText);

  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'btn btn-secondary achievements-refresh';
  refreshBtn.textContent = t('ui.leaderboard.refresh');
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'btn btn-secondary achievements-back';
  backBtn.textContent = t('ui.leaderboard.back');
  backBtn.addEventListener('click', () => options.onBack?.());

  const toolbar = document.createElement('div');
  toolbar.className = 'achievements-toolbar';
  const tabsEl = document.createElement('div');
  tabsEl.className = 'achievements-tabs';
  tabsEl.setAttribute('role', 'tablist');
  const countEl = document.createElement('span');
  countEl.className = 'achievements-count';
  toolbar.append(tabsEl, countEl);

  const messageEl = document.createElement('p');
  messageEl.className = 'achievements-message';
  const grid = document.createElement('div');
  grid.className = 'achievements-grid compact-window';

  if (options.embedded) {
    // Inside the character sheet the tab header already names the panel, so the
    // big title and the back button are dropped; refresh joins the group tabs.
    buttons.replaceChildren(refreshBtn);
    toolbar.append(buttons);
    wrap.append(toolbar, messageEl, grid);
  } else {
    buttons.append(refreshBtn, backBtn);
    head.append(heading, buttons);
    wrap.append(head, toolbar, messageEl, grid);
  }
  root.replaceChildren(wrap);

  let group =
    typeof options.initialState?.group === 'string' && GROUPS.includes(/** @type {any} */ (options.initialState.group))
      ? /** @type {typeof GROUPS[number]} */ (options.initialState.group)
      : 'all';
  /** @type {AchievementsData | null} */
  let state = null;
  let busy = false;

  function paintTabs() {
    tabsEl.replaceChildren();
    for (const key of GROUPS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'achievements-tab btn';
      btn.dataset.group = key;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(key === group));
      btn.classList.toggle('active', key === group);
      btn.title = t(`ui.achievements.group_hint.${key === 'all' ? 'combat' : key}`);
      if (key !== 'all') {
        btn.append(spriteIcon(GROUP_ICONS[key], '•', 'achievements-tab-icon'));
      }
      btn.append(document.createTextNode(t(`ui.achievements.group.${key}`)));
      btn.addEventListener('click', () => {
        if (busy || group === key) return;
        group = key;
        options.onStateChange?.({ group });
        paintTabs();
        paintList();
      });
      tabsEl.append(btn);
    }
  }

  function paintCount() {
    countEl.textContent = state
      ? t('ui.achievements.count', { unlocked: state.unlockedCount, total: state.totalCount })
      : '';
  }

  function paintList() {
    grid.replaceChildren();
    if (!state) return;
    const visible = state.achievements.filter((entry) => group === 'all' || entry.group === group);
    if (visible.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'achievements-empty';
      empty.textContent = t('ui.achievements.empty');
      grid.append(empty);
      return;
    }
    const freshIds = new Set((state.newlyUnlocked ?? []).map((entry) => entry.id));
    for (const entry of visible) {
      const card = buildCard(entry);
      if (freshIds.has(entry.id)) card.classList.add('just-unlocked');
      grid.append(card);
    }
  }

  function paintMessage() {
    const fresh = state?.newlyUnlocked ?? [];
    messageEl.textContent =
      fresh.length > 0
        ? t('ui.achievements.just_unlocked', {
            names: fresh.map((entry) => t(entry.nameKey)).join(', '),
          })
        : '';
    messageEl.hidden = fresh.length === 0;
  }

  async function load() {
    if (busy) return;
    busy = true;
    refreshBtn.disabled = true;
    messageEl.hidden = true;
    messageEl.classList.remove('is-error');
    try {
      const { status, data } = await getAchievements();
      if (status !== 200 || !data?.achievements) {
        messageEl.textContent = t('ui.achievements.error');
        messageEl.hidden = false;
        messageEl.classList.add('is-error');
        state = null;
      } else {
        state = /** @type {AchievementsData} */ (data);
        paintMessage();
      }
    } catch {
      messageEl.textContent = t('ui.achievements.error');
      messageEl.hidden = false;
      messageEl.classList.add('is-error');
      state = null;
    } finally {
      busy = false;
      refreshBtn.disabled = false;
      paintCount();
      paintList();
    }
  }

  refreshBtn.addEventListener('click', () => void load());
  paintTabs();
  paintCount();
  void load();
}
