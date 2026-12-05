// v0.2-C1b: quest log screen — tabs by status, objective progress,
// take/claim actions. Data comes from GET /api/quests; starting and claiming
// re-render from the server reply.

import { getQuests, startQuest, claimQuest } from '../api.js';
import { t } from '../i18n.js';

const TABS = ['available', 'active', 'completed', 'turned_in'];
const KNOWN_ERRORS = [
  'not_found',
  'already_taken',
  'requirements',
  'not_completed',
  'level',
  'previous',
  'already_completed',
  'faction',
];

// The API groups completed and turned_in together; the log keeps them apart.
export function splitQuestGroups(data) {
  const completed = data?.completed ?? [];
  return {
    available: data?.available ?? [],
    active: data?.active ?? [],
    completed: completed.filter((quest) => quest.status === 'completed'),
    turned_in: completed.filter((quest) => quest.status === 'turned_in'),
  };
}

function allEntries(state) {
  if (!state) return [];
  return [
    ...state.available,
    ...state.active,
    ...state.completed,
    ...state.turned_in,
  ];
}

/** Root of a previousQuests chain, plus the 1-based step and root name. */
export function questChainInfo(quest, allQuests) {
  const byId = new Map(allQuests.map((entry) => [entry.questId, entry]));
  let current = quest;
  let step = 1;
  const seen = new Set();
  while (current?.previousQuests?.length && !seen.has(current.questId)) {
    seen.add(current.questId);
    const previous = byId.get(current.previousQuests[0]);
    if (!previous) break;
    current = previous;
    step += 1;
  }
  return {
    rootId: current?.questId ?? quest.questId,
    rootNameKey: current?.nameKey ?? quest.nameKey,
    step,
    isChain: step > 1,
  };
}

/** First available quest whose prerequisite is the given quest. */
export function nextQuestInChain(questId, state) {
  return allEntries(state).find(
    (entry) =>
      entry.status === 'available' &&
      (entry.previousQuests ?? []).includes(questId),
  ) ?? null;
}

export function questErrorText(code) {
  return KNOWN_ERRORS.includes(code) ? t(`ui.quest.error.${code}`) : t('ui.error.data');
}

// Progress of the first objective; every current quest has exactly one.
export function questProgress(quest) {
  const objective = quest.objectives?.[0];
  if (!objective) return { current: 0, total: 0 };
  const current = Math.min(quest.progress?.[0] ?? 0, objective.count);
  return { current, total: objective.count };
}

function itemLabel(item) {
  const name = t(`item.${item.itemId}.name`);
  const label = name.startsWith('[missing:') ? item.itemId : name;
  return `${label} ×${item.qty}`;
}

export function rewardsText(rewards) {
  if (!rewards) return '';
  const parts = [];
  if (rewards.xp) parts.push(t('ui.quest.reward.xp', { xp: rewards.xp }));
  if (rewards.money) parts.push(t('ui.quest.reward.money', { money: rewards.money }));
  if (rewards.reputation) parts.push(t('ui.quest.reward.reputation', { rep: rewards.reputation }));
  if (Array.isArray(rewards.items) && rewards.items.length > 0) {
    parts.push(
      t('ui.quest.reward.items', {
        items: rewards.items.map(itemLabel).join(', '),
      }),
    );
  }
  return parts.join(' · ');
}

function buildRewards(quest) {
  const rewardsEl = document.createElement('div');
  rewardsEl.className = 'quest-rewards';

  const title = document.createElement('span');
  title.className = 'quest-rewards-title';
  title.textContent = t('ui.quest.reward_title');
  rewardsEl.append(title);

  const text = rewardsText(quest.rewards);
  if (text) {
    const body = document.createElement('span');
    body.className = 'quest-rewards-body';
    body.textContent = text;
    rewardsEl.append(body);
  }
  return rewardsEl;
}

function buildObjectives(quest) {
  const list = document.createElement('div');
  list.className = 'quest-objectives';

  (quest.objectives ?? []).forEach((objective, index) => {
    const current = Math.min(quest.progress?.[index] ?? 0, objective.count);
    const row = document.createElement('div');
    row.className = 'quest-objective';
    if (current >= objective.count) row.classList.add('done');

    const body = document.createElement('div');
    body.className = 'quest-objective-body';
    const text = document.createElement('span');
    text.className = 'quest-objective-text';
    text.textContent = t(objective.descriptionKey);
    body.append(text);

    if (objective.targetNameKey) {
      const target = document.createElement('span');
      target.className = 'quest-objective-target';
      let detail = t('ui.quest.target_name', {
        name: t(objective.targetNameKey),
      });
      if (
        objective.targetLocationNameKey &&
        objective.targetLocationNameKey !== objective.targetNameKey
      ) {
        detail += ` · ${t('ui.quest.target_location', {
          location: t(objective.targetLocationNameKey),
        })}`;
      }
      if (objective.targetHere) detail += ` · ${t('ui.quest.target_here')}`;
      target.textContent = detail;
      body.append(target);
    }

    const progress = document.createElement('span');
    progress.className = 'quest-objective-progress';
    progress.textContent = t('ui.quest.objective_progress', {
      current,
      total: objective.count,
    });

    row.append(body, progress);
    list.append(row);
  });
  return list;
}

function buildCard(quest, handlers, chain = null, isNext = false) {
  const card = document.createElement('div');
  card.className = `quest-card ${quest.status}${isNext ? ' chain-next' : ''}`;
  card.dataset.questId = quest.questId;
  card.tabIndex = -1;

  const head = document.createElement('div');
  head.className = 'quest-card-head';

  const status = document.createElement('span');
  status.className = `quest-status ${quest.status}`;
  status.textContent = t(`ui.quest.status.${quest.status}`);

  const name = document.createElement('h3');
  name.className = 'quest-name';
  name.textContent = t(quest.nameKey);

  const giver = document.createElement('span');
  giver.className = 'quest-giver';
  giver.textContent = `👤 ${t(`npc.${quest.giverNpcId}.name`)}`;

  head.append(status, name);
  if (chain?.isChain) {
    const chainEl = document.createElement('span');
    chainEl.className = 'quest-chain';
    chainEl.textContent = t('ui.quest.chain', {
      name: t(chain.rootNameKey),
      step: chain.step,
    });
    head.append(chainEl);
  }
  head.append(giver);

  const desc = document.createElement('p');
  desc.className = 'quest-desc';
  desc.textContent = t(quest.descriptionKey);

  card.append(head, desc, buildObjectives(quest), buildRewards(quest));

  const actions = document.createElement('div');
  actions.className = 'quest-actions';

  if (quest.status === 'available') {
    if (quest.canStart) {
      const takeBtn = document.createElement('button');
      takeBtn.className = 'btn quest-take';
      takeBtn.textContent = t('ui.quest.take');
      takeBtn.addEventListener('click', () => handlers.onStart(quest.questId, takeBtn));
      actions.append(takeBtn);
    } else {
      const locked = document.createElement('span');
      locked.className = 'quest-locked';
      locked.textContent = `${t('ui.quest.locked')} — ${questErrorText(quest.reason)}`;
      actions.append(locked);
    }
  } else if (quest.status === 'completed') {
    const claimBtn = document.createElement('button');
    claimBtn.className = 'btn quest-claim';
    claimBtn.textContent = t('ui.quest.claim');
    claimBtn.addEventListener('click', () => handlers.onClaim(quest.questId, claimBtn));
    actions.append(claimBtn);
  }

  if (actions.children.length > 0) card.append(actions);
  return card;
}

// options: { onBack(), onCharacter(), onCharacterUpdated(character),
//            focusQuestId } — focusQuestId comes from a quest-tracker click and
// opens the matching tab, highlights the card and scrolls to it once.
export function renderQuests(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'quests-screen';

  const header = document.createElement('div');
  header.className = 'quests-header';
  const title = document.createElement('h2');
  title.className = 'quests-title';
  title.textContent = t('ui.quests.title');

  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const backBtn = document.createElement('button');
  backBtn.className = 'btn btn-secondary';
  backBtn.textContent = t('ui.quest.button.back');
  backBtn.addEventListener('click', () => options.onBack?.());
  const charBtn = document.createElement('button');
  charBtn.className = 'btn btn-secondary';
  charBtn.textContent = t('ui.quest.button.character');
  charBtn.addEventListener('click', () => (options.onCharacter ?? options.onBack)?.());
  buttons.append(backBtn, charBtn);
  header.append(title, buttons);

  const tabsEl = document.createElement('div');
  tabsEl.className = 'quests-tabs';

  const filterEl = document.createElement('div');
  filterEl.className = 'quests-filter';
  filterEl.setAttribute('role', 'group');

  const messageEl = document.createElement('p');
  messageEl.className = 'quests-message';

  const listEl = document.createElement('div');
  listEl.className = 'quests-list';

  wrap.append(header, tabsEl, filterEl, messageEl, listEl);
  root.replaceChildren(wrap);

  let state = null;
  let activeTab = 'available';
  // v0.8: by default the quest log shows only offers the character can take.
  // The filter can also show locked offers or everything.
  let availableFilter = 'can';
  // v0.8: after turning in a chain step, jump to the available tab and pin the
  // next step to the top so the player never has to hunt through the list.
  let nextQuestId = null;
  let focusQuestId = options.focusQuestId ?? null;

  // One-shot focus: select the tab that owns the quest, then highlight and
  // scroll to its card. Later renders (start/claim) must not jump again.
  function applyFocus() {
    if (!focusQuestId) return;
    const targetId = focusQuestId;
    focusQuestId = null;
    const cards = /** @type {HTMLElement[]} */ ([
      ...listEl.querySelectorAll('.quest-card'),
    ]);
    const card = cards.find((node) => node.dataset.questId === targetId);
    if (!card) return;
    card.classList.add('quest-focus');
    card.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    card.focus({ preventScroll: true });
    setTimeout(() => card.classList.remove('quest-focus'), 3200);
  }

  function renderFilters() {
    filterEl.replaceChildren();
    filterEl.hidden = activeTab !== 'available';
    if (filterEl.hidden) return;
    for (const [value, key] of [
      ['can', 'ui.quests.filter.can'],
      ['cannot', 'ui.quests.filter.cannot'],
      ['all', 'ui.quests.filter.all'],
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary quests-filter-btn';
      if (value === availableFilter) btn.classList.add('active');
      btn.textContent = t(key);
      btn.setAttribute('aria-pressed', String(value === availableFilter));
      btn.addEventListener('click', () => {
        availableFilter = value;
        renderFilters();
        renderList();
      });
      filterEl.append(btn);
    }
  }

  function renderTabs() {
    tabsEl.replaceChildren();
    for (const tab of TABS) {
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary quests-tab';
      if (tab === activeTab) btn.classList.add('active');
      const count = state?.[tab]?.length ?? 0;
      btn.textContent = `${t(`ui.quests.tab.${tab}`)} (${count})`;
      btn.addEventListener('click', () => {
        activeTab = tab;
        renderTabs();
        renderList();
      });
      tabsEl.append(btn);
    }
    renderFilters();
  }

  function renderList() {
    listEl.replaceChildren();
    let entries = [...(state?.[activeTab] ?? [])];
    if (activeTab === 'available') {
      if (availableFilter === 'can') {
        entries = entries.filter((quest) => quest.canStart);
      } else if (availableFilter === 'cannot') {
        entries = entries.filter((quest) => !quest.canStart);
      }
    }
    const all = allEntries(state);
    const chainInfo = new Map(
      entries.map((quest) => [quest.questId, questChainInfo(quest, all)]),
    );
    entries.sort((a, b) => {
      if (a.questId === nextQuestId) return -1;
      if (b.questId === nextQuestId) return 1;
      const chainA = chainInfo.get(a.questId);
      const chainB = chainInfo.get(b.questId);
      const root = t(chainA.rootNameKey).localeCompare(t(chainB.rootNameKey));
      if (root !== 0) return root;
      if (chainA.step !== chainB.step) return chainA.step - chainB.step;
      return t(a.nameKey).localeCompare(t(b.nameKey));
    });

    const nextQuest = nextQuestId
      ? all.find((quest) => quest.questId === nextQuestId)
      : null;
    if (nextQuest && activeTab === 'available') {
      const banner = document.createElement('div');
      banner.className = 'quest-chain-banner';
      banner.textContent = t('ui.quest.chain_next', { name: t(nextQuest.nameKey) });
      listEl.append(banner);
    }

    if (entries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'quests-empty';
      empty.textContent = t('ui.quests.empty');
      listEl.append(empty);
      return;
    }
    for (const quest of entries) {
      listEl.append(
        buildCard(
          quest,
          { onStart: start, onClaim: claim },
          chainInfo.get(quest.questId),
          quest.questId === nextQuestId,
        ),
      );
    }
  }

  async function reload() {
    const { status, data } = await getQuests();
    if (status !== 200) {
      messageEl.textContent = t('ui.error.data');
      return false;
    }
    state = splitQuestGroups(data);
    return true;
  }

  async function start(questId, btn) {
    messageEl.textContent = '';
    btn.disabled = true;
    const res = await startQuest(questId);
    if (res.status === 200) {
      state = splitQuestGroups(res.data.quests);
      activeTab = 'active';
      nextQuestId = null;
      renderTabs();
      renderList();
      return;
    }
    btn.disabled = false;
    messageEl.textContent = questErrorText(res.data?.error);
  }

  async function claim(questId, btn) {
    messageEl.textContent = '';
    btn.disabled = true;
    const res = await claimQuest(questId);
    if (res.status === 200) {
      options.onCharacterUpdated?.(res.data.character);
      messageEl.textContent = `${t('ui.quest.claimed')} ${rewardsText(res.data.rewards)}`;
      await reload();
      const next = nextQuestInChain(questId, state);
      nextQuestId = next?.questId ?? null;
      if (next && !next.canStart && availableFilter === 'can') availableFilter = 'all';
      activeTab = next ? 'available' : 'turned_in';
      renderTabs();
      renderList();
      return;
    }
    btn.disabled = false;
    messageEl.textContent = questErrorText(res.data?.error);
  }

  renderTabs();
  (async () => {
    if (await reload()) {
      const focused = focusQuestId
        ? allEntries(state).find((entry) => entry.questId === focusQuestId)
        : null;
      if (focused) {
        if (focused.status === 'available') {
          activeTab = 'available';
          if (!focused.canStart) availableFilter = 'all';
        } else if (focused.status === 'active') {
          activeTab = 'active';
        } else if (focused.status === 'completed') {
          activeTab = 'completed';
        } else if (focused.status === 'turned_in') {
          activeTab = 'turned_in';
        }
      }
      renderTabs();
      renderList();
      applyFocus();
    }
  })();
}
