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
  dungeonNext,
} from '../api.js';
import { getDungeonDef, loadDungeons } from '../dungeon-catalog.js';
import { getLang, t } from '../i18n.js';
import { renderDungeonResult } from './dungeon-result.js';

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
]);

export function dungeonErrorText(code) {
  return t(DUNGEON_ERRORS.has(code) ? `ui.dungeon.error.${code}` : 'ui.error.data');
}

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
  const invBtn = document.createElement('button');
  invBtn.className = 'btn btn-secondary';
  invBtn.textContent = t('ui.inventory.title');
  invBtn.addEventListener('click', () => options.onInventory?.());
  nav.append(charBtn, invBtn);
  header.append(heading, nav);

  const progress = document.createElement('div');
  progress.className = 'dungeon-progress panel';
  const progressTitle = document.createElement('p');
  progressTitle.className = 'dungeon-progress-title';
  progressTitle.textContent = t('ui.dungeon.room', {
    current: currentRoom + 1,
    total,
  });
  const rooms = document.createElement('div');
  rooms.className = 'dungeon-rooms';
  for (let index = 0; index < total; index += 1) {
    rooms.append(roomCard(dungeon, index, currentRoom));
  }
  progress.append(progressTitle, rooms);

  const actions = document.createElement('div');
  actions.className = 'dungeon-actions';
  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn dungeon-next-btn';
  nextBtn.textContent = t('ui.dungeon.next');
  if (hasActiveBattle && activeBattleId) {
    const battleBtn = document.createElement('button');
    battleBtn.className = 'btn btn-secondary';
    battleBtn.textContent = t('ui.dungeon.continue_battle');
    battleBtn.addEventListener('click', () => options.onBattle?.(activeBattleId, run.dungeonId));
    actions.append(battleBtn);
  }
  const exitBtn = document.createElement('button');
  exitBtn.className = 'btn btn-danger';
  exitBtn.textContent = t('ui.dungeon.exit');
  actions.append(nextBtn, exitBtn);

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

  wrap.append(header, progress, actions, errorEl, modal);
  container.replaceChildren(wrap);

  function refreshButtons() {
    nextBtn.disabled = busy || hasActiveBattle;
    exitBtn.disabled = busy;
    if (hasActiveBattle) nextBtn.title = t('ui.dungeon.error.active_battle');
    else nextBtn.removeAttribute('title');
  }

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
      status: 'failed',
      character: data.character ?? null,
      dungeonId: run.dungeonId,
    });
  });

  refreshButtons();
}
