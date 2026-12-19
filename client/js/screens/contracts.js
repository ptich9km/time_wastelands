// v0.6-LAN3: repeatable contract board and caravan routes.

import {
  getContracts,
  acceptContract,
  claimContract,
  abandonContract,
} from '../api.js';
import { t } from '../i18n.js';
import { itemIcon, spriteIcon } from '../icons.js';
import { professionIconElement } from '../profession-icons.js';

/**
 * @typedef {object} ContractRewardItem
 * @property {string} itemId
 * @property {number} qty
 * @property {string} [nameKey]
 * @property {string} [icon]
 * @property {string} [iconImage]
 */

/**
 * @typedef {object} ContractRewardReputation
 * @property {number} amount
 * @property {string} factionId
 */

/**
 * @typedef {object} ContractRewards
 * @property {number} [money]
 * @property {number} [xp]
 * @property {ContractRewardReputation} [reputation]
 * @property {ContractRewardReputation[]} [reputations]
 * @property {ContractRewardItem[]} [items]
 */

/**
 * @typedef {object} ContractRow
 * @property {string} contractId
 * @property {string} status
 * @property {string} nameKey
 * @property {string} descriptionKey
 * @property {string} [kind]
 * @property {string} [targetId]
 * @property {string} [targetNameKey]
 * @property {string} [factionId]
 * @property {string} [destinationId]
 * @property {any} [cargo]
 * @property {string} locationNameKey
 * @property {string} locationId
 * @property {number} progress
 * @property {number} qty
 * @property {ContractRewards} rewards
 * @property {boolean} [canAccept]
 * @property {boolean} [canClaim]
 * @property {string} [reason]
 * @property {string} [destinationNameKey]
 * @property {string} [cooldownUntil]
 * @property {string} [professionId]
 * @property {string} [professionRankTitleKey]
 * @property {string} [guildNameKey]
 * @property {string} [repairTargetId]
 * @property {string} [repairFactionId]
 * @property {number} [minLevel]
 * @property {number} [minProfessionRank]
 * @property {number} [minFactionReputation]
 */

/**
 * @typedef {object} ContractsState
 * @property {any} [character]
 * @property {string} [locationId]
 * @property {ContractRow[]} [contracts]
 */

/**
 * @typedef {object} ContractsOptions
 * @property {() => void} [onBack]
 * @property {() => void} [onCharacter]
 * @property {(character: any) => void} [onCharacterUpdated]
 */

/**
 * @param {HTMLElement} root
 * @param {ContractsOptions} [options]
 * @returns {Promise<void>}
 */
export async function renderContracts(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'contracts-screen';
  const head = document.createElement('div');
  head.className = 'location-head contracts-head';
  const heading = document.createElement('div');
  heading.className = 'contracts-heading';
  const titleArt = spriteIcon(
    ['/assets/icons/ui/city/contracts.png'],
    '📋',
    'contracts-title-art',
  );
  titleArt.title = t('ui.contracts.subtitle');
  const headingText = document.createElement('div');
  headingText.className = 'contracts-heading-text';
  const title = document.createElement('h2');
  title.className = 'location-title';
  title.textContent = t('ui.contracts.title');
  const subtitle = document.createElement('p');
  subtitle.className = 'contracts-subtitle';
  subtitle.textContent = t('ui.contracts.subtitle');
  headingText.append(title, subtitle);
  heading.append(titleArt, headingText);
  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const back = document.createElement('button');
  back.className = 'btn btn-secondary';
  back.textContent = t('ui.contracts.button.back');
  back.title = t('ui.contracts.button.back');
  back.addEventListener('click', () => options.onBack?.());
  const char = document.createElement('button');
  char.className = 'btn btn-secondary';
  char.textContent = t('ui.contracts.button.character');
  char.title = t('ui.contracts.button.character');
  char.addEventListener('click', () => options.onCharacter?.());
  buttons.append(back, char);
  head.append(heading, buttons);

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';
  const messageEl = document.createElement('p');
  messageEl.className = 'location-action-message';
  const toolbar = document.createElement('div');
  toolbar.className = 'contract-toolbar';
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'contract-search';
  searchInput.placeholder = t('ui.contract.search');
  searchInput.setAttribute('aria-label', t('ui.contract.search'));
  const tabsEl = document.createElement('div');
  tabsEl.className = 'contract-tabs';
  toolbar.append(searchInput, tabsEl);
  const list = document.createElement('div');
  list.className = 'contract-list compact-window';
  wrap.append(head, errorEl, messageEl, toolbar, list);
  root.replaceChildren(wrap);

  /** @type {ContractsState | null} */
  let state = null;
  // v1.26: open on contracts the character can accept right now; locked
  // contracts stay visible in the "All" tab with their reason.
  let contractTab = 'available';
  let contractSearch = '';
  let contractBusy = false;

  searchInput.addEventListener('input', () => {
    contractSearch = searchInput.value.trim().toLowerCase();
    render();
  });

  async function load() {
    const res = await getContracts();
    if (res.status !== 200) {
      errorEl.textContent = t(`ui.contract.error.${res.data?.error ?? 'no_character'}`);
      return;
    }
    const next = /** @type {ContractsState} */ (res.data);
    state = next;
    if (next.character) options.onCharacterUpdated?.(next.character);
    render();
  }

  /**
   * @param {() => Promise<{ status: number, data: any }>} action
   * @param {string} [successKey]
   */
  async function act(action, successKey) {
    if (contractBusy) return;
    contractBusy = true;
    errorEl.textContent = '';
    messageEl.textContent = '';
    const res = await action().catch(() => ({ status: 0, data: null }));
    contractBusy = false;
    if (res.status !== 200) {
      errorEl.textContent = t(`ui.contract.error.${res.data?.error ?? 'not_found'}`);
      return;
    }
    if (res.data.character) options.onCharacterUpdated?.(res.data.character);
    if (successKey) messageEl.textContent = t(successKey);
    if (res.data?.city?.points > 0) {
      messageEl.textContent += ` · ${t('ui.city.gain_short', {
        points: res.data.city.points,
        prosperity: res.data.city.prosperity,
      })}`;
    }
    const rankUp = res.data?.rewards?.rankUp;
    if (rankUp) {
      messageEl.textContent = `${messageEl.textContent} ${t('ui.contract.rank_up', {
        rank: t(res.data.rewards.professionRankTitleKey ?? 'profession.rank.1'),
      })}`;
    }
    await load();
  }

  /**
   * @param {ContractRow} contract
   * @returns {string}
   */
  function rewardText(contract) {
    const parts = [];
    if (contract.rewards.money) parts.push(t('ui.contract.reward.money', { n: contract.rewards.money }));
    if (contract.rewards.xp) parts.push(t('ui.contract.reward.xp', { n: contract.rewards.xp }));
    const reputations = contract.rewards.reputations
      ?? (contract.rewards.reputation ? [contract.rewards.reputation] : []);
    for (const rep of reputations) {
      parts.push(
        t('ui.contract.reward.reputation', {
          n: rep.amount,
          faction: t(`faction.${rep.factionId}.name`),
        }),
      );
    }
    for (const item of contract.rewards.items ?? []) {
      parts.push(
        t('ui.contract.reward.item', {
          item: t(item.nameKey ?? `item.${item.itemId}.name`),
          n: item.qty,
        }),
      );
    }
    return parts.join(' · ');
  }

  /**
   * @param {ContractRow} entry
   * @returns {string}
   */
  function reasonText(entry) {
    if (!entry.reason) return '';
    const key = `ui.contract.reason.${entry.reason}`;
    return t(key, {
      level: entry.minLevel ?? 0,
      location: t(entry.locationNameKey),
      rank: entry.minProfessionRank ?? 0,
      rep: entry.minFactionReputation ?? 0,
    });
  }

  /**
   * @param {ContractRow} entry
   * @returns {'repair' | 'caravan' | 'kill' | 'deliver'}
   */
  function contractCategory(entry) {
    if (entry.repairTargetId) return 'repair';
    if (entry.kind === 'kill') return 'kill';
    if (entry.cargo || (entry.destinationId && entry.destinationId !== entry.locationId)) {
      return 'caravan';
    }
    return 'deliver';
  }

  /**
   * @param {string} className
   * @param {string} iconPath
   * @param {string} fallback
   * @param {string} text
   * @param {string} [tooltip]
   * @returns {HTMLElement}
   */
  function chip(className, iconPath, fallback, text, tooltip) {
    const node = document.createElement('span');
    node.className = `contract-chip ${className}`;
    node.append(
      spriteIcon([iconPath], fallback, 'contract-chip-icon'),
      document.createTextNode(text),
    );
    if (tooltip) node.title = tooltip;
    return node;
  }

  /**
   * @param {ContractRow} entry
   * @returns {HTMLElement}
   */
  function buildRewardChips(entry) {
    const wrap = document.createElement('div');
    wrap.className = 'contract-reward-list';
    const rewards = entry.rewards;
    if (rewards.money) {
      wrap.append(
        chip(
          'contract-reward-money',
          '/assets/icons/ui/stat_money.png',
          '◎',
          t('ui.contract.reward.money', { n: rewards.money }),
        ),
      );
    }
    if (rewards.xp) {
      wrap.append(
        chip(
          'contract-reward-xp',
          '/assets/icons/ui/nav_quests.png',
          '✦',
          t('ui.contract.reward.xp', { n: rewards.xp }),
        ),
      );
    }
    const reputations = rewards.reputations
      ?? (rewards.reputation ? [rewards.reputation] : []);
    for (const rep of reputations) {
      const text = t('ui.contract.reward.reputation', {
        n: rep.amount,
        faction: t(`faction.${rep.factionId}.name`),
      });
      wrap.append(
        chip(
          'contract-reward-reputation',
          `/assets/icons/factions/${rep.factionId}.png`,
          '⚑',
          text,
          text,
        ),
      );
    }
    for (const item of rewards.items ?? []) {
      const label = t('ui.contract.reward.item', {
        item: t(item.nameKey ?? `item.${item.itemId}.name`),
        n: item.qty,
      });
      const node = document.createElement('span');
      node.className = 'contract-chip contract-reward-item';
      node.title = label;
      node.append(
        itemIcon(item, '📦', 'contract-chip-icon'),
        document.createTextNode(label),
      );
      wrap.append(node);
    }
    return wrap;
  }

  /**
   * @param {ContractRow} entry
   * @returns {HTMLElement}
   */
  function card(entry) {
    const el = document.createElement('div');
    el.className = `contract-card status-${entry.status}`;
    el.dataset.contractId = entry.contractId;
    const category = contractCategory(entry);
    el.dataset.contractKind = category;

    const side = document.createElement('div');
    side.className = 'contract-card-side';
    const artFallback = category === 'kill'
      ? '⚔'
      : category === 'repair'
        ? '🔧'
        : category === 'caravan'
          ? '🚚'
          : '📦';
    const art = spriteIcon(
      [`/assets/icons/ui/guide/contract_${category === 'deliver' ? 'cargo' : category}.png`],
      artFallback,
      'contract-card-art',
    );
    art.title = `${t(`ui.contract.kind.${category}`)} — ${t(`ui.contract.kind_hint.${category}`)}`;
    side.append(art);
    if (entry.repairTargetId) {
      el.classList.add('has-repair-art');
      const repairArt = spriteIcon(
        [`/assets/repair/${entry.repairTargetId}.png`],
        '🔧',
        'contract-repair-art',
      );
      repairArt.title = t('ui.contract.repair_target', {
        target: t(`repair_target.${entry.repairTargetId}.name`),
      });
      side.append(repairArt);
    }

    const body = document.createElement('div');
    body.className = 'contract-card-body';

    const top = document.createElement('div');
    top.className = 'contract-card-head';
    const name = document.createElement('h3');
    name.textContent = t(entry.nameKey);
    name.title = `${t(entry.nameKey)} — ${t(entry.descriptionKey)}`;
    const badges = document.createElement('div');
    badges.className = 'contract-badges';
    const kind = document.createElement('span');
    kind.className = `contract-kind contract-kind-${category}`;
    kind.textContent = t(`ui.contract.kind.${category}`);
    kind.title = t(`ui.contract.kind_hint.${category}`);
    const status = document.createElement('span');
    status.className = `contract-status status-${entry.status}`;
    status.textContent = t(`ui.contract.status.${entry.status}`);
    status.title = t(`ui.contract.status.${entry.status}`);
    badges.append(kind, status);
    top.append(name, badges);

    const desc = document.createElement('p');
    desc.className = 'location-meta contract-desc';
    desc.textContent = t(entry.descriptionKey);
    desc.title = t(entry.descriptionKey);

    const route = document.createElement('p');
    route.className = 'contract-route';
    const routeText = entry.destinationNameKey
      ? t('ui.contract.route', {
          from: t(entry.locationNameKey),
          to: t(entry.destinationNameKey),
        })
      : t('ui.contract.local', { location: t(entry.locationNameKey) });
    route.title = routeText;
    route.append(
      spriteIcon(['/assets/icons/ui/action_travel.png'], '➜', 'contract-inline-icon'),
      document.createTextNode(routeText),
    );

    const progress = document.createElement('p');
    progress.className = 'contract-progress';
    progress.textContent = t('ui.contract.progress', {
      cur: Math.min(entry.progress, entry.qty),
      total: entry.qty,
    });
    progress.title = progress.textContent;
    const bar = document.createElement('div');
    bar.className = 'contract-progress-bar';
    const fill = document.createElement('div');
    fill.style.width = `${entry.qty > 0 ? Math.min(100, (entry.progress / entry.qty) * 100) : 0}%`;
    bar.append(fill);
    bar.title = progress.textContent;

    const reward = document.createElement('div');
    reward.className = 'contract-reward';
    const fullReward = rewardText(entry);
    reward.title = t('ui.contract.rewards', { rewards: fullReward });
    reward.setAttribute('aria-label', fullReward);
    reward.append(buildRewardChips(entry));

    const tags = document.createElement('div');
    tags.className = 'location-meta contract-tags';
    /** @type {string[]} */
    const tagParts = [];
    const addTag = (/** @type {HTMLElement} */ icon, /** @type {string} */ text) => {
      const tag = document.createElement('span');
      tag.className = 'contract-tag';
      tag.title = text;
      tag.append(icon, document.createTextNode(text));
      tags.append(tag);
      tagParts.push(text);
    };
    if (entry.professionId && entry.professionRankTitleKey) {
      addTag(
        professionIconElement(entry.professionId, 'contract-tag-icon'),
        `${t(`profession.${entry.professionId}.name`)} · ${t(entry.professionRankTitleKey)}`,
      );
    }
    if (entry.guildNameKey) {
      addTag(
        spriteIcon(['/assets/icons/factions/free_stalkers.png'], '🏕', 'contract-tag-icon'),
        t('ui.contract.guild', { guild: t(entry.guildNameKey) }),
      );
    }
    if (entry.factionId && !entry.repairFactionId && !entry.guildNameKey) {
      addTag(
        spriteIcon([`/assets/icons/factions/${entry.factionId}.png`], '⚑', 'contract-tag-icon'),
        t(`faction.${entry.factionId}.name`),
      );
    }
    if (entry.repairFactionId) {
      addTag(
        spriteIcon(['/assets/icons/ui/guide/contract_repair.png'], '🔧', 'contract-tag-icon'),
        t('ui.contract.repair_available'),
      );
    }
    if (entry.repairTargetId) {
      addTag(
        spriteIcon(
          [`/assets/repair/${entry.repairTargetId}.png`],
          '🔧',
          'contract-tag-icon',
        ),
        t('ui.contract.repair_target', {
          target: t(`repair_target.${entry.repairTargetId}.name`),
        }),
      );
    }
    if (tagParts.length > 0) tags.title = tagParts.join(' · ');

    const reasonTextValue = reasonText(entry);
    const actions = document.createElement('div');
    actions.className = 'screen-buttons';
    if (entry.status === 'available') {
      const accept = document.createElement('button');
      accept.className = 'btn contract-accept';
      accept.textContent = t('ui.contract.button.accept');
      accept.title = accept.textContent;
      accept.disabled = !entry.canAccept || contractBusy;
      if (entry.reason) accept.title = reasonTextValue;
      accept.addEventListener('click', () =>
        void act(() => acceptContract(entry.contractId), 'ui.contract.accepted'),
      );
      actions.append(accept);
    } else if (entry.status === 'active') {
      const claim = document.createElement('button');
      claim.className = 'btn contract-claim';
      claim.textContent = t('ui.contract.button.claim');
      claim.title = claim.textContent;
      claim.disabled = !entry.canClaim || contractBusy;
      if (entry.reason) claim.title = reasonTextValue;
      claim.addEventListener('click', () =>
        void act(() => claimContract(entry.contractId), 'ui.contract.claimed'),
      );
      const abandon = document.createElement('button');
      abandon.className = 'btn btn-secondary contract-abandon';
      abandon.textContent = t('ui.contract.button.abandon');
      abandon.title = abandon.textContent;
      abandon.addEventListener('click', () => {
        if (abandon.dataset.confirm !== '1') {
          abandon.dataset.confirm = '1';
          abandon.textContent = t('ui.contract.button.abandon_confirm');
          abandon.title = abandon.textContent;
          return;
        }
        void act(() => abandonContract(entry.contractId), 'ui.contract.abandoned');
      });
      actions.append(claim, abandon);
    } else {
      const cooldown = document.createElement('p');
      cooldown.className = 'location-meta';
      cooldown.textContent = entry.cooldownUntil
        ? t('ui.contract.cooldown_until', {
            when: new Date(entry.cooldownUntil).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          })
        : t('ui.contract.status.cooldown');
      cooldown.title = cooldown.textContent;
      actions.append(cooldown);
    }
    if (reasonTextValue && (entry.status === 'available' || entry.status === 'active')) {
      const reason = document.createElement('p');
      reason.className = 'contract-reason';
      reason.textContent = reasonTextValue;
      reason.title = reasonTextValue;
      actions.append(reason);
    }

    body.append(top, desc, route, progress, bar, reward, tags, actions);
    el.append(side, body);
    return el;
  }

  function render() {
    const scrollTop = list.scrollTop;
    list.replaceChildren();
    const contracts = state?.contracts ?? [];
    /** @param {ContractRow} entry */
    const matchesSearch = (entry) => {
      if (!contractSearch) return true;
      const hay = `${t(entry.nameKey)} ${t(entry.descriptionKey)} ${entry.contractId}`.toLowerCase();
      return hay.includes(contractSearch);
    };
    const tabDefs = [
      { id: 'all', label: t('ui.contract.tab.all'), test: (/** @type {ContractRow} */ entry) => Boolean(entry) },
      { id: 'active', label: t('ui.contract.tab.active'), test: (/** @type {ContractRow} */ entry) => entry.status === 'active' },
      // Only contracts whose conditions are met belong here; locked ones live in "All".
      { id: 'available', label: t('ui.contract.tab.available'), test: (/** @type {ContractRow} */ entry) => entry.status === 'available' && entry.canAccept === true },
      { id: 'cooldown', label: t('ui.contract.tab.cooldown'), test: (/** @type {ContractRow} */ entry) => entry.status === 'cooldown' },
    ];
    const searched = contracts.filter(matchesSearch);
    tabsEl.replaceChildren();
    for (const tab of tabDefs) {
      const count = searched.filter(tab.test).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn btn-secondary contract-tab${contractTab === tab.id ? ' active' : ''}`;
      btn.textContent = `${tab.label} (${count})`;
      btn.addEventListener('click', () => {
        contractTab = tab.id;
        render();
      });
      tabsEl.append(btn);
    }
    const activeTab = tabDefs.find((tab) => tab.id === contractTab) ?? tabDefs[0];
    const visible = searched.filter(activeTab.test);
    if (visible.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'contracts-empty';
      const art = spriteIcon(
        ['/assets/icons/ui/guide/contract_cargo.png'],
        '📭',
        'contracts-empty-art',
      );
      const text = document.createElement('p');
      text.className = 'location-meta';
      text.textContent = t('ui.contracts.empty');
      empty.append(art, text);
      list.append(empty);
      return;
    }
    for (const entry of visible) list.append(card(entry));
    list.scrollTop = scrollTop;
  }

  await load();
}
