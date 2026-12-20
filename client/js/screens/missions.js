// v0.6 / v0.86 / v0.97: enlistment-office screen. The office owns operations
// (missions and room progress); its store and blueprints now live in the
// unified shop window as the "Enlistment office" department.

import {
  getCharacter,
  getMissions,
  missionAccept,
  missionNext,
  missionExit,
} from '../api.js';
import { getLang, t } from '../i18n.js';
import { itemIcon } from '../icons.js';

const MISSION_ERRORS = new Set([
  'not_found',
  'level',
  'profession',
  'rank',
  'cooldown',
  'not_in_location',
  'active_battle',
  'active_mission_run',
  'already_in_mission',
  'active_dungeon_run',
  'no_fee',
  'no_weapon',
  'no_active_run',
  'not_active',
  'no_character',
  'inventory_full',
  'needs_backpack',
]);

/** @type {ReturnType<typeof setInterval> | null} */
let cooldownTimer = null;

/** @param {string} until @param {number} [now] */
function cooldownText(until, now = Date.now()) {
  const remaining = Date.parse(until) - now;
  if (!Number.isFinite(remaining)) return '';
  if (remaining <= 0) return t('ui.mission.cooldown_ready');
  const totalSec = Math.max(1, Math.ceil(remaining / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const time = h > 0
    ? t('ui.mission.cooldown_time.hms', { h, m, s })
    : m > 0
      ? t('ui.mission.cooldown_time.ms', { m, s })
      : t('ui.mission.cooldown_time.s', { s });
  return t('ui.mission.cooldown_remaining', { time });
}

function stopCooldownTimer() {
  if (cooldownTimer !== null) {
    clearInterval(cooldownTimer);
    cooldownTimer = null;
  }
}

/** Stops the live cooldown countdown when leaving the missions screen. */
export function disposeMissionsScreen() {
  stopCooldownTimer();
}

/** @param {HTMLElement} scope */
function startCooldownTimer(scope) {
  stopCooldownTimer();
  const nodes = () => [...scope.querySelectorAll('.mission-cooldown[data-cooldown-until]')];
  const active = () =>
    nodes().some((node) => {
      const el = /** @type {HTMLElement} */ (node);
      return Date.parse(el.dataset.cooldownUntil ?? '') > Date.now();
    });
  if (!active()) return;
  const tick = () => {
    if (!scope.isConnected) {
      stopCooldownTimer();
      return;
    }
    let any = false;
    for (const node of nodes()) {
      const el = /** @type {HTMLElement} */ (node);
      const until = el.dataset.cooldownUntil ?? '';
      const remaining = Date.parse(until) - Date.now();
      el.textContent = cooldownText(until);
      el.classList.toggle('ready', remaining <= 0);
      if (remaining > 0) any = true;
    }
    if (!any) stopCooldownTimer();
  };
  tick();
  cooldownTimer = setInterval(tick, 1000);
}

/** @param {string | null | undefined} code */
function missionErrorText(code) {
  const key = code ?? '';
  return t(MISSION_ERRORS.has(key) ? `ui.mission.error.${key}` : 'ui.error.data');
}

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

/** @param {any} entry */
function itemLabel(entry) {
  return entry.nameKey ? t(entry.nameKey) : t(`item.${entry.itemId}.name`);
}

/** @param {any} entry
 * @param {string} className */
function itemNode(entry, className) {
  const wrap = el('span', className);
  wrap.append(
    itemIcon(entry, '📦', `${className}-icon`),
    document.createTextNode(`${itemLabel(entry)} ×${entry.qty}`),
  );
  return wrap;
}

/** @param {any} mission */
function rewardLine(mission) {
  const parts = [];
  if (mission.rewards.money > 0) {
    parts.push(t('ui.mission.reward.money', { money: mission.rewards.money }));
  }
  if (mission.rewards.tokens > 0) {
    parts.push(t('ui.mission.reward.tokens', { tokens: mission.rewards.tokens }));
  }
  if (mission.rewards.reputation > 0) {
    parts.push(t('ui.mission.reward.rep', { rep: mission.rewards.reputation }));
  }
  if (mission.rewards.perkPoints > 0 && mission.completions === 0) {
    parts.push(t('ui.mission.reward.perk', { points: mission.rewards.perkPoints }));
  }
  return parts.join(' · ');
}

/** @param {any} mission */
function objectiveLine(mission) {
  if (mission.objective?.type === 'survive') {
    return t('ui.mission.objective.survive');
  }
  if (mission.objective?.type === 'assassinate') {
    return t('ui.mission.objective.assassinate');
  }
  return t('ui.mission.objective.eliminate');
}

/** @param {any} mission
 * @param {number} index
 * @param {number} currentRoom
 * @param {boolean} passed */
function roomRow(mission, index, currentRoom, passed) {
  const card = el('div', 'dungeon-room');
  const boss = index === mission.roomsCount - 1;
  const current = index === currentRoom && !passed;
  if (passed) card.classList.add('passed');
  if (current) card.classList.add('current');
  if (!passed && !current) card.classList.add('future');
  if (boss) card.classList.add('boss');

  const icon = el('span', 'dungeon-room-icon');
  icon.textContent = passed ? '✅' : boss ? '💀' : current ? '⚔️' : '❓';
  const label = el('span', 'dungeon-room-label');
  if (passed || current) {
    label.textContent = t(mission.roomNameKeys[index] ?? 'ui.mission.room_hidden');
  } else {
    label.textContent = t('ui.mission.room_hidden');
  }
  card.append(icon, label);
  return card;
}

/**
 * @param {Element} container
 * @param {{ onBack?: (locationId?: string) => void, onBattle?: (battleId: string) => void, onCharacterUpdated?: (character: any) => void }} [options]
 */
export async function renderMissions(container, options = {}) {
  stopCooldownTimer();
  /** @type {any} */
  let payload = null;
  /** @type {any} */
  let character = null;
  let missionFilter = /** @type {'all' | 'available' | 'locked'} */ ('all');
  let nextActionBusy = false;

  /** @type {Map<string, any>} */
  const missionById = new Map();
  const wrap = el('div', 'dungeon-screen mission-screen');
  const header = el('div', 'dungeon-header');
  const heading = el('div');
  heading.append(
    el('h2', 'dungeon-title', t('ui.mission.title')),
    el('p', 'dungeon-desc', t('ui.mission.subtitle')),
  );
  const nav = el('div', 'screen-buttons');
  const refreshBtn = el('button', 'btn btn-secondary mission-refresh-btn', t('ui.shop.button.refresh'));
  refreshBtn.title = t('ui.shop.button.refresh');
  const backBtn = el('button', 'btn btn-secondary', t('ui.mission.back'));
  backBtn.title = t('ui.mission.back');
  backBtn.addEventListener('click', () => options.onBack?.(character?.location_id));
  nav.append(refreshBtn, backBtn);
  header.append(heading, nav);

  const wallet = el('div', 'mission-wallet panel');
  const moneyEl = el('span', 'mission-money mission-wallet-money');
  const tokensEl = el('span', 'mission-tokens mission-wallet-tokens');
  const rankEl = el('span', 'mission-rank');
  wallet.append(moneyEl, tokensEl, rankEl);

  const errorEl = el('p', 'inline-error mission-error');
  const messageEl = el('p', 'location-action-message mission-message');
  const body = el('div', 'mission-list');
  const missionsSection = el('div', 'mission-missions-tab');
  const actions = el('div', 'dungeon-actions');
  const modal = el('div', 'dungeon-modal');
  modal.hidden = true;
  const modalBox = el('div', 'dungeon-modal-box panel');
  const modalText = el('p', 'dungeon-modal-text', t('ui.mission.exit_confirm'));
  const modalActions = el('div', 'dungeon-modal-actions');
  const noBtn = el('button', 'btn btn-secondary', t('ui.mission.exit_no'));
  const yesBtn = el('button', 'btn btn-danger', t('ui.mission.exit_yes'));
  modalActions.append(noBtn, yesBtn);
  modalBox.append(modalText, modalActions);
  modal.append(modalBox);

  wrap.append(header, wallet, messageEl, errorEl, missionsSection, actions, modal);
  container.replaceChildren(wrap);

  function updateWallet() {
    moneyEl.textContent = `🪖 ${t('ui.character.money', { money: character?.money ?? payload?.money ?? 0 })}`;
    moneyEl.title = t('ui.character.money_tooltip');
    tokensEl.textContent = t('ui.mission.tokens', { n: payload?.tokens ?? 0 });
    tokensEl.title = t('ui.mission.store.hint');
    const military = payload?.military ?? null;
    rankEl.textContent = '';
    rankEl.hidden = true;
    if (military?.rank) {
      rankEl.hidden = false;
      rankEl.textContent = t('ui.mission.rank_status', {
        rank: t(military.rank.nameKey),
        count: military.totalMissions,
      });
      if (military.next) {
        rankEl.textContent += ` · ${t('ui.mission.rank_next', {
          count: military.next.requiredMissions,
        })}`;
      }
    } else if (military?.next) {
      rankEl.hidden = false;
      rankEl.textContent = t('ui.mission.rank_next', {
        count: military.next.requiredMissions,
      });
    }
  }

  function renderRun() {
    body.replaceChildren();
    const run = payload?.run;
    if (!run) return;
    const mission = missionById.get(run.missionId);
    if (!mission) {
      body.append(el('p', 'dungeon-empty', t('ui.mission.error.not_found')));
      return;
    }
    const progress = el('div', 'dungeon-progress panel');
    progress.append(
      el('p', 'dungeon-progress-title', t('ui.mission.run_title', { name: t(mission.nameKey) })),
      el('p', 'dungeon-desc', t(mission.descriptionKey)),
      el('p', 'dungeon-progress-title', t('ui.mission.progress', {
        current: Math.min(run.currentRoom + 1, mission.roomsCount),
        total: mission.roomsCount,
      })),
    );
    const rooms = el('div', 'dungeon-rooms');
    mission.roomNameKeys.forEach((/** @type {any} */ _, /** @type {number} */ index) => {
      rooms.append(roomRow(mission, index, run.currentRoom, index < run.currentRoom));
    });
    progress.append(rooms, el('p', 'mission-warning', t('ui.mission.skills_warning')));
    body.append(progress);
  }

  /** @param {any} mission */
  function missionCard(mission) {
    const card = el('div', 'panel mission-card');
    if (!mission.canAccept) card.classList.add('locked');
    const titleRow = el('div', 'mission-title-row');
    const missionTitle = el('span', 'mission-card-title', t(mission.nameKey));
    missionTitle.title = t(mission.descriptionKey);
    titleRow.append(missionTitle);
    const acceptBtn = el('button', 'btn mission-accept-btn', t('ui.mission.accept'));
    acceptBtn.disabled = !mission.canAccept;
    if (!mission.canAccept) {
      acceptBtn.title = missionErrorText(mission.reason);
    }
    acceptBtn.addEventListener('click', () => void accept(mission));
    titleRow.append(acceptBtn);
    card.append(titleRow, el('p', 'mission-desc', t(mission.descriptionKey)));

    const metaParts = [
      t('ui.mission.level', { min: mission.minLevel, max: mission.maxLevel }),
      mission.scaledToLevel
        ? t('ui.mission.scaled_to', { level: mission.scaledToLevel })
        : null,
      mission.minRank > 0 ? t('ui.mission.rank', { rank: mission.minRank }) : null,
      mission.fee > 0 ? t('ui.mission.fee', { fee: mission.fee }) : t('ui.mission.fee_free'),
      t('ui.mission.rooms', { count: mission.roomsCount }),
      mission.battleLocationId
        ? t('ui.mission.battlefield', {
            location: t(`location.${mission.battleLocationId}.name`),
          })
        : null,
    ].filter(Boolean);
    const meta = el('div', 'mission-meta');
    for (const part of metaParts) meta.append(el('span', 'mission-meta-item', String(part)));
    card.append(meta);

    const rewards = el('div', 'mission-rewards');
    const rewardText = rewardLine(mission);
    if (rewardText) rewards.append(el('span', 'mission-rewards-line', rewardText));
    const rewardItems = mission.rewards?.items ?? [];
    if (rewardItems.length > 0) {
      const grid = el('div', 'mission-reward-items');
      for (const entry of /** @type {any[]} */ (rewardItems)) grid.append(itemNode(entry, 'mission-reward-item'));
      rewards.append(grid);
    }
    if (rewards.childNodes.length > 0) card.append(rewards);

    card.append(el('p', 'mission-objective', objectiveLine(mission)));
    if (mission.kit.length > 0) {
      const kit = el('div', 'mission-kit');
      kit.append(el('span', 'mission-kit-label', t('ui.mission.kit_label')));
      for (const entry of /** @type {any[]} */ (mission.kit)) kit.append(itemNode(entry, 'mission-kit-item'));
      card.append(kit);
    }
    if (mission.completions > 0 && mission.rewards.perkPoints > 0) {
      card.append(el('p', 'mission-kit', t('ui.mission.reward.first_done')));
    }
    if (mission.cooldownUntil) {
      const cooldown = el('p', 'mission-cooldown', cooldownText(mission.cooldownUntil));
      cooldown.dataset.cooldownUntil = mission.cooldownUntil;
      card.append(cooldown);
    }
    if (!mission.canAccept) {
      const reason = el('p', 'mission-lock-reason', missionErrorText(mission.reason));
      card.append(reason);
    }
    return card;
  }

  function renderList() {
    body.replaceChildren();
    const currentOffice = payload?.officeLocationId ?? null;
    const visible = (payload?.missions ?? []).filter(
      (/** @type {any} */ mission) => mission.officeLocationId === currentOffice,
    );
    if (!currentOffice || visible.length === 0) {
      body.append(el('p', 'dungeon-empty', t('ui.mission.office_hint')));
      return;
    }
    body.append(el('p', 'dungeon-desc', t('ui.mission.office_hint')));
    const filters = el('div', 'mission-filters');
    for (const key of ['all', 'available', 'locked']) {
      const btn = el('button', 'btn btn-secondary mission-filter-btn', t(`ui.mission.filter.${key}`));
      btn.type = 'button';
      btn.title = t(`ui.mission.filter.${key}`);
      if (missionFilter === key) btn.classList.add('active');
      btn.addEventListener('click', () => {
        missionFilter = /** @type {'all' | 'available' | 'locked'} */ (key);
        renderList();
      });
      filters.append(btn);
    }
    body.append(filters);
    const filtered = visible.filter((/** @type {any} */ mission) => {
      if (missionFilter === 'available') return mission.canAccept;
      if (missionFilter === 'locked') return !mission.canAccept;
      return true;
    });
    if (filtered.length === 0) {
      body.append(el('p', 'dungeon-empty', t('ui.filter.empty')));
      return;
    }
    const sorted = [...filtered].sort((/** @type {any} */ a, /** @type {any} */ b) =>
      (a.minLevel - b.minLevel) || (a.fee - b.fee)
      || t(a.nameKey).localeCompare(t(b.nameKey)));
    for (const mission of sorted) body.append(missionCard(mission));
  }

  /** @param {any} mission */
  async function accept(mission) {
    errorEl.textContent = '';
    messageEl.textContent = '';
    const { status, data } = await missionAccept(mission.id).catch(() => ({
      status: 0,
      data: null,
    }));
    if (status !== 200 || !data?.run) {
      errorEl.textContent = missionErrorText(data?.error);
      return;
    }
    await load();
  }

  function renderActions() {
    actions.replaceChildren();
    const run = payload?.run;
    if (!run || run.status !== 'active') return;
    const nextBtn = el('button', 'btn dungeon-next-btn', t('ui.mission.next'));
    const exitBtn = el('button', 'btn btn-danger', t('ui.mission.exit'));
    nextBtn.addEventListener('click', async () => {
      if (nextActionBusy) return;
      nextActionBusy = true;
      errorEl.textContent = '';
      const { status, data } = await missionNext(getLang()).catch(() => ({ status: 0, data: null }));
      nextActionBusy = false;
      if (status !== 200 || !data?.battle?.id) {
        errorEl.textContent = missionErrorText(data?.error);
        return;
      }
      options.onBattle?.(data.battle.id);
    });
    exitBtn.addEventListener('click', () => {
      if (!nextActionBusy) modal.hidden = false;
    });
    actions.append(nextBtn, exitBtn);
  }

  noBtn.addEventListener('click', () => {
    modal.hidden = true;
  });
  modal.addEventListener('click', (event) => {
    if (event.target === modal) modal.hidden = true;
  });
  yesBtn.addEventListener('click', async () => {
    modal.hidden = true;
    if (nextActionBusy) return;
    nextActionBusy = true;
    errorEl.textContent = '';
    const { status, data } = await missionExit().catch(() => ({ status: 0, data: null }));
    nextActionBusy = false;
    if (status !== 200 || !data) {
      errorEl.textContent = missionErrorText(data?.error);
      return;
    }
    await load();
  });

  function render() {
    if (!payload) return;
    const scrollTop = missionsSection.scrollTop;
    missionById.clear();
    for (const mission of /** @type {any[]} */ (payload.missions ?? [])) missionById.set(mission.id, mission);
    updateWallet();
    const run = payload?.run;
    const hasRun = run && run.status === 'active';
    missionsSection.replaceChildren(body);
    if (hasRun) renderRun();
    else renderList();
    missionsSection.scrollTop = scrollTop;
    renderActions();
    startCooldownTimer(wrap);
  }

  async function load() {
    const [missionsRes, charRes] = await Promise.all([
      getMissions().catch(() => ({ status: 0, data: null })),
      getCharacter().catch(() => ({ status: 0, data: null })),
    ]);
    if (missionsRes.status !== 200 || !missionsRes.data) {
      payload = null;
      errorEl.textContent = t('ui.error.data');
      missionsSection.replaceChildren(el('p', 'dungeon-empty', t('ui.error.data')));
      return;
    }
    if (charRes.status === 200) character = charRes.data.character;
    payload = missionsRes.data;
    options.onCharacterUpdated?.(character);
    render();
  }

  refreshBtn.addEventListener('click', () => {
    errorEl.textContent = '';
    void load();
  });

  await load();
}
