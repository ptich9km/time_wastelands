// v0.2-C2b: dungeon screen — entry state, room progress, next room and exit.
//
// The screen never resolves combat itself: "next room" asks the server, which
// either starts a normal battle (the client opens battle-map) or closes the run
// with the completion rewards.

import {
  getCharacter,
  getDungeonBattle,
  getDungeonCurrent,
  dungeonExit,
  dungeonNext,
} from '../api.js';
import { getDungeonDef } from '../dungeons.js';
import { getLang, t } from '../i18n.js';
import { renderDungeonResult } from './dungeon-result.js';

const DUNGEON_ERRORS = new Set([
  'level',
  'not_in_location',
  'already_in_dungeon',
  'active_battle',
  'not_found',
  'no_active_run',
  'not_active',
]);

export function dungeonErrorText(code) {
  return t(DUNGEON_ERRORS.has(code) ? `ui.dungeon.error.${code}` : 'ui.error.data');
}

function roomCard(dungeon, index, currentRoom) {
  const room = dungeon.rooms[index] ?? { type: 'combat', nameKey: '' };
  const passed = index < currentRoom;
  const current = index === currentRoom;
  const boss = room.type === 'boss';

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
  if ((passed || current) && room.nameKey) label.textContent = t(room.nameKey);
  else if (boss) label.textContent = t('ui.dungeon.boss_room');
  else label.textContent = t('ui.dungeon.room_hidden');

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
  const [currentRes, charRes, battleRes] = await Promise.all([
    getDungeonCurrent().catch(() => ({ status: 0, data: null })),
    getCharacter().catch(() => ({ status: 0, data: null })),
    getDungeonBattle().catch(() => ({ status: 0, data: null })),
  ]);
  const locationId = charRes?.data?.character?.location_id ?? null;

  if (currentRes.status !== 200 && currentRes.status !== 0) {
    emptyState(container, locationId, options);
    return;
  }
  const payload = currentRes.data;
  if (!payload?.run) {
    emptyState(container, locationId, options);
    return;
  }

  const { run } = payload;
  const dungeon = getDungeonDef(run.dungeonId);
  if (!dungeon) {
    emptyState(container, locationId, options);
    return;
  }
  // A finished run belongs to the result screen: no "next room" there.
  if (run.status !== 'active') {
    sessionStorage.removeItem(`dungeonCleared:${run.id}`);
    options.onResult?.({ status: run.status, dungeonId: run.dungeonId });
    return;
  }

  const total = dungeon.rooms.length;
  const currentRoom = run.currentRoom;
  // The server advances current_room together with the next battle start, so a
  // won room N leaves current_room at N until the player presses "next". The
  // battle result writes the cleared room into sessionStorage; showing N+1 as
  // the current room keeps the progress in sync with what the player has done.
  const clearedKey = `dungeonCleared:${run.id}`;
  const storedCleared = sessionStorage.getItem(clearedKey);
  let clearedRoom = storedCleared === null ? -1 : Number(storedCleared);
  if (!Number.isInteger(clearedRoom) || clearedRoom !== currentRoom) clearedRoom = -1;
  let displayRoom = clearedRoom === currentRoom ? currentRoom + 1 : currentRoom;
  let hasActiveBattle = battleRes.status === 200;
  const activeBattleId = battleRes?.data?.state?.id ?? null;
  let busy = false;

  // The boss room was just won: finalize the run (the server grants the
  // guaranteed loot) and go straight to the completion screen.
  if (displayRoom >= total) {
    const res = await dungeonNext(getLang()).catch(() => ({ status: 0, data: null }));
    sessionStorage.removeItem(clearedKey);
    if (res.status === 200 && res.data?.completed) {
      options.onResult?.({
        status: 'completed',
        rewards: res.data.rewards ?? null,
        dungeonId: run.dungeonId,
      });
      return;
    }
    // A stale hint must not swallow a real boss fight: the server answers with
    // the battle it just started, so show it.
    if (res.status === 200 && res.data?.battle?.id) {
      options.onBattle?.(res.data.battle.id);
      return;
    }
    displayRoom = total - 1;
  }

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
    current: Math.min(displayRoom + 1, total),
    total,
  });
  const rooms = document.createElement('div');
  rooms.className = 'dungeon-rooms';
  for (let index = 0; index < total; index += 1) {
    rooms.append(roomCard(dungeon, index, displayRoom));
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
    battleBtn.addEventListener('click', () => options.onBattle?.(activeBattleId));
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
      options.onBattle?.(data.battle.id);
      return;
    }
    if (data.completed) {
      showResult({
        status: 'completed',
        rewards: data.rewards ?? null,
        dungeonId: run.dungeonId,
      });
      return;
    }
    // A room advance without a battle should not happen, but refresh instead of
    // leaving the screen in a stale state.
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
    sessionStorage.removeItem(clearedKey);
    showResult({
      status: 'failed',
      character: data.character ?? null,
      dungeonId: run.dungeonId,
    });
  });

  refreshButtons();
}
