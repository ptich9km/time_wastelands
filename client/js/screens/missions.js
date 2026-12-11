// v0.6: enlistment-office screen — mission list, application, room progress and
// abort. The screen never resolves a fight itself: "start battle" asks the
// server, which starts a normal battle for the current room; the run advances
// inside battle sync.

import { getCharacter, getMissions, missionAccept, missionNext, missionExit } from '../api.js';
import { getLang, t } from '../i18n.js';

const MISSION_ERRORS = new Set([
  'not_found',
  'level',
  'rank',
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
]);

/**
 * @typedef {object} MissionLike
 * @property {string} id
 * @property {string} nameKey
 * @property {string} descriptionKey
 * @property {string} officeLocationId
 * @property {number} minLevel
 * @property {number} maxLevel
 * @property {number} minRank
 * @property {number} fee
 * @property {number} roomsCount
 * @property {string[]} roomNameKeys
 * @property {{ money: number, reputation: number, perkPoints: number }} rewards
 * @property {number} completions
 * @property {{ itemId: string, qty: number }[]} kit
 * @property {boolean} canAccept
 * @property {string} [reason]
 */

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

/**
 * @param {{ itemId: string, qty: number }[]} items
 * @returns {string}
 */
function itemNames(items) {
  return items.map((entry) => `${entry.itemId} ×${entry.qty}`).join(', ');
}

/** @param {MissionLike} mission */
function rewardLine(mission) {
  const parts = [];
  if (mission.rewards.money > 0) {
    parts.push(t('ui.mission.reward.money', { money: mission.rewards.money }));
  }
  if (mission.rewards.reputation > 0) {
    parts.push(t('ui.mission.reward.rep', { rep: mission.rewards.reputation }));
  }
  if (mission.rewards.perkPoints > 0 && mission.completions === 0) {
    parts.push(t('ui.mission.reward.perk', { points: mission.rewards.perkPoints }));
  }
  return parts.join(' · ');
}

/**
 * @param {MissionLike} mission
 * @param {number} index
 * @param {number} currentRoom
 * @param {boolean} passed
 * @returns {HTMLElement}
 */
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
 * @param {{ onBack?: (locationId?: string) => void, onBattle?: (battleId: string) => void }} [options]
 */
export async function renderMissions(container, options = {}) {
  const [missionsRes, charRes] = await Promise.all([
    getMissions().catch(() => ({ status: 0, data: null })),
    getCharacter().catch(() => ({ status: 0, data: null })),
  ]);
  const character = charRes?.data?.character ?? null;
  const payload = missionsRes.data;
  /** @type {Map<string, MissionLike>} */
  const missionById = new Map(
    (payload?.missions ?? []).map((/** @type {MissionLike} */ m) => [m.id, m]),
  );

  const wrap = el('div', 'dungeon-screen');
  const header = el('div', 'dungeon-header');
  const heading = el('div');
  heading.append(
    el('h2', 'dungeon-title', t('ui.mission.title')),
    el('p', 'dungeon-desc', t('ui.mission.subtitle')),
  );
  const nav = el('div', 'screen-buttons');
  const backBtn = el('button', 'btn btn-secondary', t('ui.mission.back'));
  backBtn.addEventListener('click', () => options.onBack?.(character?.location_id));
  nav.append(backBtn);
  header.append(heading, nav);
  wrap.append(header);

  const rankEl = el('p', 'mission-rank');
  const errorEl = el('p', 'inline-error');
  const body = el('div', 'mission-list');
  wrap.append(rankEl, errorEl, body);
  container.replaceChildren(wrap);

  const military = payload?.military ?? null;
  if (military?.rank) {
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
    rankEl.textContent = t('ui.mission.rank_next', {
      count: military.next.requiredMissions,
    });
  } else {
    rankEl.hidden = true;
  }

  const run = payload?.run ?? null;

  function renderRun() {
    body.replaceChildren();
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
    mission.roomNameKeys.forEach((_, index) => {
      rooms.append(roomRow(mission, index, run.currentRoom, index < run.currentRoom));
    });
    progress.append(rooms, el('p', 'mission-warning', t('ui.mission.skills_warning')));
    body.append(progress);
  }

  function renderList() {
    body.replaceChildren();
    const currentOffice = payload?.officeLocationId ?? null;
    const visible = (payload?.missions ?? []).filter(
      (/** @type {MissionLike} */ mission) => mission.officeLocationId === currentOffice,
    );
    if (!currentOffice || visible.length === 0) {
      body.append(el('p', 'dungeon-empty', t('ui.mission.office_hint')));
      return;
    }
    body.append(el('p', 'dungeon-desc', t('ui.mission.office_hint')));
    for (const mission of visible) {
      const card = el('div', 'panel mission-card');
      const titleRow = el('div', 'mission-title-row');
      titleRow.append(el('span', 'mission-card-title', t(mission.nameKey)));
      const acceptBtn = el('button', 'btn', t('ui.mission.accept'));
      acceptBtn.disabled = !mission.canAccept;
      if (!mission.canAccept) {
        acceptBtn.title = missionErrorText(mission.reason);
      }
      acceptBtn.addEventListener('click', () => accept(mission));
      titleRow.append(acceptBtn);
      card.append(
        titleRow,
        el('p', 'mission-desc', t(mission.descriptionKey)),
        el('div', 'mission-meta', [
          t('ui.mission.level', { min: mission.minLevel, max: mission.maxLevel }),
          mission.minRank > 0
            ? t('ui.mission.rank', { rank: mission.minRank })
            : null,
          mission.fee > 0
            ? t('ui.mission.fee', { fee: mission.fee })
            : t('ui.mission.fee_free'),
          t('ui.mission.rooms', { count: mission.roomsCount }),
        ].filter(Boolean).join(' · ')),
        el('p', 'mission-rewards', rewardLine(mission)),
      );
      if (mission.kit.length > 0) {
        card.append(el('p', 'mission-kit', t('ui.mission.kit', { items: itemNames(mission.kit) })));
      }
      if (mission.completions > 0 && mission.rewards.perkPoints > 0) {
        card.append(el('p', 'mission-kit', t('ui.mission.reward.first_done')));
      }
      body.append(card);
    }
  }

  /** @param {MissionLike} mission */
  async function accept(mission) {
    errorEl.textContent = '';
    const { status, data } = await missionAccept(mission.id).catch(() => ({
      status: 0,
      data: null,
    }));
    if (status !== 200 || !data?.run) {
      errorEl.textContent = missionErrorText(data?.error);
      return;
    }
    await renderMissions(container, options);
  }

  if (!run || run.status !== 'active') {
    renderList();
    const latest = payload?.latestRun;
    if (latest && latest.status !== 'active') {
      body.prepend(el('p', 'mission-status', t(`ui.mission.status.${latest.status}`)));
    }
    // A finished run must not hide the list: the new application is separate.
    return;
  }

  renderRun();

  const actions = el('div', 'dungeon-actions');
  const nextBtn = el('button', 'btn dungeon-next-btn', t('ui.mission.next'));
  const exitBtn = el('button', 'btn btn-danger', t('ui.mission.exit'));
  actions.append(nextBtn, exitBtn);
  wrap.append(actions);

  // Exit confirmation modal, same markup as the dungeon screen.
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
  wrap.append(modal);

  let busy = false;
  nextBtn.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    errorEl.textContent = '';
    const { status, data } = await missionNext(getLang()).catch(() => ({ status: 0, data: null }));
    busy = false;
    if (status !== 200 || !data?.battle?.id) {
      errorEl.textContent = missionErrorText(data?.error);
      return;
    }
    options.onBattle?.(data.battle.id);
  });
  exitBtn.addEventListener('click', () => {
    if (!busy) modal.hidden = false;
  });
  noBtn.addEventListener('click', () => {
    modal.hidden = true;
  });
  modal.addEventListener('click', (event) => {
    if (event.target === modal) modal.hidden = true;
  });
  yesBtn.addEventListener('click', async () => {
    modal.hidden = true;
    if (busy) return;
    busy = true;
    errorEl.textContent = '';
    const { status, data } = await missionExit().catch(() => ({ status: 0, data: null }));
    busy = false;
    if (status !== 200 || !data) {
      errorEl.textContent = missionErrorText(data?.error);
      return;
    }
    await renderMissions(container, options);
  });
}
