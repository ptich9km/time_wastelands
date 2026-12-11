// v0.2-C2b: dungeon screen — entry state, room progress, next room and exit.
//
// The screen never resolves combat itself: "next room" asks the server, which
// starts a normal battle (the client opens battle-map). Room progress comes
// straight from GET /api/dungeon/current — the server advances the run inside
// syncAfterBattle, so no client-side hint is kept.
//
// v0.2-C2b-fix: the dungeon catalog is fetched from GET /api/dungeons instead
// of a duplicated client copy, and sessionStorage is no longer used.

import {
  getCharacter,
  getDungeonBattle,
  getDungeonCurrent,
  dungeonExit,
  dungeonMove,
  dungeonNext,
  dungeonRetreat,
} from '../api.js';
import { getDungeonDef, loadDungeons } from '../dungeon-catalog.js';
import { getLang, t } from '../i18n.js';
import { renderDungeonResult } from './dungeon-result.js';

/** @typedef {import('../dungeon-catalog.js').DungeonSummary} DungeonSummary */

/**
 * @typedef {object} DungeonRunView
 * @property {string} dungeonId
 * @property {number} currentRoom
 * @property {string} status
 * @property {number[]} [clearedRooms]
 */

/**
 * @typedef {object} DungeonOptions
 * @property {(locationId?: string | null) => void} [onLocation]
 * @property {(result: any) => void} [onResult]
 * @property {() => void} [onCharacter]
 * @property {(battleId: string, dungeonId: string) => void} [onBattle]
 */

export const DUNGEON_ERRORS = new Set([
  'level',
  'not_in_location',
  'already_in_dungeon',
  'active_battle',
  'not_found',
  'no_active_run',
  'not_active',
  'no_character',
  'already_completed',
  'not_adjacent',
  'use_move',
  'not_at_entrance',
  'not_a_mine',
]);

/**
 * @param {string | null | undefined} code
 * @returns {string}
 */
export function dungeonErrorText(code) {
  return t(
    code && DUNGEON_ERRORS.has(code) ? `ui.dungeon.error.${code}` : 'ui.error.data',
  );
}

/**
 * @param {DungeonSummary} dungeon
 * @param {number} index
 * @param {number} currentRoom
 * @returns {HTMLElement}
 */
function roomCard(dungeon, index, currentRoom) {
  const total = dungeon.roomsCount;
  const passed = index < currentRoom;
  const current = index === currentRoom;
  const boss = index === total - 1;

  const card = document.createElement('div');
  const classes = ['dungeon-room'];
  if (passed) classes.push('passed');
  if (current) classes.push('current');
  if (!passed && !current) classes.push('future');
  if (boss) classes.push('boss');
  card.className = classes.join(' ');

  const icon = document.createElement('span');
  icon.className = 'dungeon-room-icon';
  if (passed) icon.textContent = '✅';
  else if (boss) icon.textContent = '💀';
  else if (current) icon.textContent = '⚔️';
  else icon.textContent = '❓';

  const label = document.createElement('span');
  label.className = 'dungeon-room-label';
  if (passed || current) {
    label.textContent = boss
      ? t(dungeon.bossNameKey ?? 'ui.dungeon.boss_room')
      : t('ui.dungeon.room_label', { number: index + 1 });
  } else if (boss) {
    label.textContent = t('ui.dungeon.boss_room');
  } else {
    label.textContent = t('ui.dungeon.room_hidden');
  }

  card.append(icon, label);
  return card;
}

/**
 * @param {HTMLElement} container
 * @param {string | null} locationId
 * @param {DungeonOptions} options
 */
function emptyState(container, locationId, options) {
  const wrap = document.createElement('div');
  wrap.className = 'dungeon-screen';
  const title = document.createElement('h2');
  title.textContent = t('ui.dungeon.title');
  const message = document.createElement('p');
  message.className = 'dungeon-empty';
  message.textContent = t('ui.dungeon.no_run');
  const actions = document.createElement('div');
  actions.className = 'dungeon-actions';
  const back = document.createElement('button');
  back.className = 'btn';
  back.textContent = t('ui.dungeon.result.button_location');
  back.addEventListener('click', () => options.onLocation?.(locationId));
  actions.append(back);
  wrap.append(title, message, actions);
  container.replaceChildren(wrap);
}

/**
 * @param {HTMLElement} container
 * @param {DungeonOptions} [options]
 */
export async function renderDungeon(container, options = {}) {
  const [currentRes, charRes, battleRes, catalog] = await Promise.all([
    getDungeonCurrent().catch(() => ({ status: 0, data: null })),
    getCharacter().catch(() => ({ status: 0, data: null })),
    getDungeonBattle().catch(() => ({ status: 0, data: null })),
    loadDungeons(),
  ]);
  const locationId = charRes?.data?.character?.location_id ?? null;

  const payload = currentRes.data;
  if (!payload?.run) {
    emptyState(container, locationId, options);
    return;
  }

  const { run } = payload;
  const dungeon = getDungeonDef(catalog, run.dungeonId);
  if (!dungeon) {
    emptyState(container, locationId, options);
    return;
  }
  // The catalog is cached; the current-run reply is authoritative for a boss
  // that spawned or died after the catalog was fetched.
  if (payload.activeBoss !== undefined) {
    dungeon.activeBoss = payload.activeBoss;
  }
  // A finished run belongs to the result screen: no "next room" there.
  if (run.status !== 'active') {
    options.onResult?.({
      status: run.status,
      dungeonId: run.dungeonId,
      rewards: payload.rewards ?? null,
    });
    return;
  }

  const total = dungeon.roomsCount;
  const currentRoom = Math.min(Math.max(run.currentRoom, 0), total - 1);
  const isMine = dungeon.kind === 'mine' && Array.isArray(dungeon.rooms);
  const cleared = new Set(Array.isArray(run.clearedRooms) ? run.clearedRooms : []);
  const currentDef = isMine
    ? (dungeon.rooms ?? []).find((room) => room.index === currentRoom)
    : null;
  const adjacent = new Set(currentDef?.neighbors ?? []);
  let hasActiveBattle = battleRes.status === 200;
  const activeBattleId = battleRes?.data?.state?.id ?? null;
  let busy = false;

  const wrap = document.createElement('div');
  wrap.className = 'dungeon-screen';

  const header = document.createElement('div');
  header.className = 'dungeon-header';
  const heading = document.createElement('div');
  const title = document.createElement('h2');
  title.className = 'dungeon-title';
  title.textContent = t(dungeon.nameKey);
  const desc = document.createElement('p');
  desc.className = 'dungeon-desc';
  desc.textContent = t(dungeon.descriptionKey);
  heading.append(title, desc);

  const nav = document.createElement('div');
  nav.className = 'screen-buttons';
  const charBtn = document.createElement('button');
  charBtn.className = 'btn btn-secondary';
  charBtn.textContent = t('ui.location.button.character');
  charBtn.addEventListener('click', () => options.onCharacter?.());
  nav.append(charBtn);
  header.append(heading, nav);

  const bossAlert =
    isMine && dungeon.activeBoss
      ? document.createElement('p')
      : null;
  if (bossAlert && dungeon.activeBoss) {
    bossAlert.className = 'dungeon-boss-alert';
    bossAlert.textContent = t('ui.dungeon.boss_alert', {
      name: t(dungeon.activeBoss.nameKey),
    });
  }

  const progress = document.createElement('div');
  progress.className = 'dungeon-progress panel';
  const progressTitle = document.createElement('p');
  progressTitle.className = 'dungeon-progress-title';
  progressTitle.textContent = isMine
    ? t('ui.dungeon.mine_map')
    : t('ui.dungeon.room', { current: currentRoom + 1, total });

  if (isMine) {
    const grid = document.createElement('div');
    grid.className = 'dungeon-mine-grid';
    const columns = Math.max(
      1,
      ...(dungeon.rooms ?? []).map((room) => (room.gridX ?? 0) + 1),
    );
    grid.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
    for (const roomDef of dungeon.rooms ?? []) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'dungeon-mine-cell';
      cell.dataset.room = String(roomDef.index);
      cell.title = t('ui.dungeon.depth', { depth: roomDef.depth });
      if (roomDef.index === currentRoom) cell.classList.add('current');
      else if (cleared.has(roomDef.index)) cell.classList.add('passed');
      if (adjacent.has(roomDef.index)) cell.classList.add('adjacent');
      const reachable =
        roomDef.index === currentRoom || adjacent.has(roomDef.index);
      if (!reachable) cell.classList.add('locked');
      cell.disabled = !reachable;

      const visible =
        roomDef.index === currentRoom ||
        cleared.has(roomDef.index) ||
        adjacent.has(roomDef.index);
      const bossHere =
        dungeon.activeBoss?.roomIndex === roomDef.index && visible;
      if (bossHere) cell.classList.add('boss');
      const icon = document.createElement('span');
      icon.className = 'dungeon-mine-cell-icon';
      icon.textContent =
        roomDef.index === currentRoom
          ? '●'
          : bossHere
            ? '💀'
            : cleared.has(roomDef.index)
              ? '✓'
              : '·';
      const label = document.createElement('span');
      label.className = 'dungeon-mine-cell-label';
      label.textContent = visible
        ? t('ui.dungeon.room_number', {
            number: roomDef.number ?? roomDef.index + 1,
          })
        : '?';
      cell.append(icon, label);
      cell.addEventListener('click', () => void moveToRoom(roomDef.index));
      grid.append(cell);
    }
    progress.append(progressTitle, grid);
  } else {
    const rooms = document.createElement('div');
    rooms.className = 'dungeon-rooms';
    for (let index = 0; index < total; index += 1) {
      rooms.append(roomCard(dungeon, index, currentRoom));
    }
    progress.append(progressTitle, rooms);
  }

  const actions = document.createElement('div');
  actions.className = 'dungeon-actions';
  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn dungeon-next-btn';
  nextBtn.textContent = t('ui.dungeon.next');
  nextBtn.hidden = isMine;
  if (hasActiveBattle && activeBattleId) {
    const battleBtn = document.createElement('button');
    battleBtn.className = 'btn btn-secondary';
    battleBtn.textContent = t('ui.dungeon.continue_battle');
    battleBtn.addEventListener('click', () => options.onBattle?.(activeBattleId, run.dungeonId));
    actions.append(battleBtn);
  }
  const retreatBtn = document.createElement('button');
  retreatBtn.className = 'btn btn-secondary';
  retreatBtn.textContent = t('ui.dungeon.retreat');
  retreatBtn.hidden = !(isMine && currentRoom > 0);
  const exitBtn = document.createElement('button');
  exitBtn.className = 'btn btn-danger';
  exitBtn.textContent = t('ui.dungeon.exit');
  actions.append(nextBtn, retreatBtn, exitBtn);

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';

  // Exit confirmation modal.
  const modal = document.createElement('div');
  modal.className = 'dungeon-modal';
  modal.hidden = true;
  const modalBox = document.createElement('div');
  modalBox.className = 'dungeon-modal-box panel';
  const modalText = document.createElement('p');
  modalText.className = 'dungeon-modal-text';
  modalText.textContent = t('ui.dungeon.exit_confirm');
  const modalActions = document.createElement('div');
  modalActions.className = 'dungeon-modal-actions';
  const noBtn = document.createElement('button');
  noBtn.className = 'btn btn-secondary';
  noBtn.textContent = t('ui.dungeon.exit_no');
  const yesBtn = document.createElement('button');
  yesBtn.className = 'btn btn-danger';
  yesBtn.textContent = t('ui.dungeon.exit_yes');
  modalActions.append(noBtn, yesBtn);
  modalBox.append(modalText, modalActions);
  modal.append(modalBox);

  wrap.append(header, ...(bossAlert ? [bossAlert] : []), progress, actions, errorEl, modal);
  container.replaceChildren(wrap);

  function refreshButtons() {
    nextBtn.disabled = busy || hasActiveBattle;
    retreatBtn.disabled = busy || hasActiveBattle;
    exitBtn.disabled = busy || hasActiveBattle || (isMine && currentRoom > 0);
    if (hasActiveBattle) {
      nextBtn.title = t('ui.dungeon.error.active_battle');
      exitBtn.title = t('ui.dungeon.error.active_battle');
    } else {
      nextBtn.removeAttribute('title');
      if (isMine && currentRoom > 0) {
        exitBtn.title = t('ui.dungeon.error.not_at_entrance');
      } else {
        exitBtn.removeAttribute('title');
      }
    }
    for (const cell of /** @type {HTMLButtonElement[]} */ ([
      ...wrap.querySelectorAll('.dungeon-mine-cell'),
    ])) {
      const room = Number(cell.dataset.room);
      const reachable = room === currentRoom || adjacent.has(room);
      cell.disabled = busy || hasActiveBattle || !reachable;
    }
  }

  /** @param {number} roomIndex */
  async function moveToRoom(roomIndex) {
    if (busy || hasActiveBattle) return;
    busy = true;
    errorEl.textContent = '';
    refreshButtons();
    const { status, data } = await dungeonMove(roomIndex, getLang()).catch(() => ({
      status: 0,
      data: null,
    }));
    busy = false;
    if (status !== 200 || !data) {
      errorEl.textContent = dungeonErrorText(data?.error);
      refreshButtons();
      return;
    }
    if (data.battle?.id) {
      options.onBattle?.(data.battle.id, run.dungeonId);
      return;
    }
    await renderDungeon(container, options);
  }

  /** @param {any} result */
  function showResult(result) {
    if (options.onResult) {
      options.onResult(result);
      return;
    }
    renderDungeonResult(container, {
      ...result,
      onLocation: () => options.onLocation?.(locationId),
    });
  }

  nextBtn.addEventListener('click', async () => {
    if (busy || hasActiveBattle) return;
    busy = true;
    errorEl.textContent = '';
    refreshButtons();
    const { status, data } = await dungeonNext(getLang()).catch(() => ({ status: 0, data: null }));
    busy = false;
    if (status !== 200 || !data) {
      errorEl.textContent = dungeonErrorText(data?.error);
      refreshButtons();
      return;
    }
    if (data.battle?.id) {
      options.onBattle?.(data.battle.id, run.dungeonId);
      return;
    }
    // The server completes the run during sync; this only fires on a race.
    if (data.completed) {
      showResult({
        status: 'completed',
        rewards: data.rewards ?? null,
        dungeonId: run.dungeonId,
      });
      return;
    }
    hasActiveBattle = false;
    refreshButtons();
  });

  retreatBtn.addEventListener('click', async () => {
    if (busy || hasActiveBattle) return;
    busy = true;
    errorEl.textContent = '';
    refreshButtons();
    const { status, data } = await dungeonRetreat().catch(() => ({ status: 0, data: null }));
    busy = false;
    if (status !== 200 || !data) {
      errorEl.textContent = dungeonErrorText(data?.error);
      refreshButtons();
      return;
    }
    await renderDungeon(container, options);
  });

  exitBtn.addEventListener('click', () => {
    if (busy) return;
    modal.hidden = false;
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
    refreshButtons();
    const { status, data } = await dungeonExit().catch(() => ({ status: 0, data: null }));
    busy = false;
    if (status !== 200 || !data) {
      errorEl.textContent = dungeonErrorText(data?.error);
      refreshButtons();
      return;
    }
    showResult({
      status: data.completed ? 'completed' : 'failed',
      character: data.character ?? null,
      rewards: data.rewards ?? null,
      dungeonId: run.dungeonId,
    });
  });

  refreshButtons();
}
