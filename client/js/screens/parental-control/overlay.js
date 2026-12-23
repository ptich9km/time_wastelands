// Blocking parental-control gate. When a gated action is rejected by the
// server (403 parental_control_required), api.js opens this overlay: a
// server-generated educational task that cannot be dismissed. A correct
// answer returns a single-use pass token plus a reward presentation; the
// original request is then retried with the X-Parental-Pass header.

import { t } from '../../i18n.js';
import { pictureSvg } from './pictures.js';

let stylesInjected = false;
/** @type {Promise<string | null> | null} */
let activeGate = null;

/** True while a blocking mini-game overlay is on screen. */
export function isParentalGateActive() {
  return activeGate !== null;
}

/**
 * Opens (or joins) the blocking mini-game gate.
 * @returns {Promise<string | null>} single-use pass token, or null when the
 * parental control setting was turned off mid-gate.
 */
export function resolveParentalGate() {
  if (activeGate) return activeGate;
  activeGate = runGate().finally(() => { activeGate = null; });
  return activeGate;
}

/** Bright random HSL color for task symbols (cosmetic only). */
/** @returns {string} */
function randomSymbolColor() {
  const hue = Math.floor(Math.random() * 360);
  const light = 55 + Math.floor(Math.random() * 18);
  return `hsl(${hue} 85% ${light}%)`;
}

/** @param {HTMLElement} el @param {string} text @param {string} [color] */
/** @param {HTMLElement} el @param {string} text @param {string} [color] @returns {HTMLElement} */
function paintSymbol(el, text, color) {
  el.classList.add('pc-sym');
  el.style.color = color ?? randomSymbolColor();
  el.textContent = text;
  return el;
}

/** @param {string} label @param {boolean} [secondary] @returns {HTMLButtonElement} */
function makeButton(label, secondary) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = secondary ? 'pc-btn pc-secondary' : 'pc-btn';
  btn.textContent = label;
  return btn;
}

/** @param {string} path @param {any} [body] @returns {Promise<{ok: boolean, status: number, data: any}>} */
async function postJson(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

/** Waits for one click on the check button. */
/** @param {HTMLButtonElement} button @returns {Promise<null>} */
function clickOnce(button) {
  return new Promise((resolve) => {
    button.addEventListener('click', () => resolve(null), { once: true });
  });
}

/** @param {HTMLElement} errorEl @param {string} message */
function flashError(errorEl, message) {
  errorEl.textContent = message;
  errorEl.classList.remove('pc-shake');
  // Restart the CSS animation.
  void errorEl.offsetWidth;
  errorEl.classList.add('pc-shake');
}

/* ------------------------------------------------------------------ */
/* Shared controls                                                     */
/* ------------------------------------------------------------------ */

/** @param {(digit: number) => void} onDigit @param {() => void} onBackspace @returns {HTMLElement} */
function buildKeypad(onDigit, onBackspace) {
  const pad = document.createElement('div');
  pad.className = 'pc-keypad';
  for (let digit = 1; digit <= 9; digit += 1) {
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'pc-key pc-tile';
    paintSymbol(key, String(digit));
    key.addEventListener('click', () => onDigit(digit));
    pad.append(key);
  }
  const zero = document.createElement('button');
  zero.type = 'button';
  zero.className = 'pc-key pc-tile';
  paintSymbol(zero, '0');
  zero.addEventListener('click', () => onDigit(0));
  pad.append(zero);
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'pc-key';
  paintSymbol(back, '⌫', '#ff9a8a');
  back.addEventListener('click', () => onBackspace());
  pad.append(back);
  return pad;
}

/* ------------------------------------------------------------------ */
/* Game renderers — every answer is collected in DOM state and handed  */
/* to the collector callback; the answer key never leaves the server.  */
/* ------------------------------------------------------------------ */

/** Змейка: click result tiles in the order of the operation chain. */
/** @typedef {{ setCollector: (fn: () => unknown) => void }} PcTaskCtx */

/** @param {HTMLElement} card @param {any} payload @param {PcTaskCtx} ctx */
function renderSnake(card, payload, ctx) {
  const flow = document.createElement('div');
  flow.className = 'pc-snake-flow';
  paintSymbol(flow.appendChild(document.createElement('span')), String(payload.start), '#f7d154')
    .classList.add('pc-static');
  for (const step of payload.steps) {
    const chip = document.createElement('span');
    paintSymbol(chip, `${step.op === '*' ? '×' : step.op === '/' ? '÷' : step.op}${step.operand}`);
    chip.classList.add('pc-step-chip', 'pc-static');
    flow.append(chip);
  }
  card.append(flow);

  const hint = document.createElement('p');
  hint.className = 'pc-task-hint';
  hint.textContent = t('ui.pc.game.snake_hint');
  card.append(hint);

  /** @type {number[]} */
  const picked = [];
  const tiles = document.createElement('div');
  tiles.className = 'pc-sym-row';
  for (const value of payload.tiles) {
    const tile = document.createElement('button');
    tile.type = 'button';
    paintSymbol(tile, String(value));
    tile.classList.add('pc-tile');
    tile.addEventListener('click', () => {
      if (picked.length >= payload.steps.length) return;
      picked.push(value);
      tile.classList.add('pc-used');
      refreshPicked();
    });
    tiles.append(tile);
  }
  card.append(tiles);

  const pickedRow = document.createElement('div');
  pickedRow.className = 'pc-sym-row';
  card.append(pickedRow);

  function refreshPicked() {
    pickedRow.replaceChildren();
    for (const value of picked) {
      const chip = document.createElement('span');
      paintSymbol(chip, String(value), '#f7d154');
      chip.classList.add('pc-static');
      pickedRow.append(chip);
    }
    const undo = makeButton('⌫', true);
    undo.style.minWidth = '72px';
    undo.disabled = picked.length === 0;
    undo.addEventListener('click', () => {
      const removed = picked.pop();
      if (removed === undefined) return;
      for (const tile of /** @type {HTMLButtonElement[]} */ ([...tiles.children])) {
        if (tile.textContent === String(removed) && tile.classList.contains('pc-used')) {
          tile.classList.remove('pc-used');
          break;
        }
      }
      refreshPicked();
    });
    pickedRow.append(undo);
  }
  refreshPicked();

  ctx.setCollector(() => picked.slice());
}

/** Пирамидка: fill the top cells from the bottom pair. */
/** @param {HTMLElement} card @param {any} payload @param {PcTaskCtx} ctx */
function renderPyramid(card, payload, ctx) {
  /** @type {(number | null)[]} */
  const answers = Array.from({ length: payload.topLength }, () => null);
  /** @type {HTMLElement[]} */
  const cells = [];
  let focused = 0;

  const topRow = document.createElement('div');
  topRow.className = 'pc-input-row';
  for (let i = 0; i < payload.topLength; i += 1) {
    const cell = document.createElement('div');
    cell.className = 'pc-room-answer';
    cell.textContent = '?';
    cell.addEventListener('click', () => focusCell(i));
    cells.push(cell);
    topRow.append(cell);
  }
  const bottomRow = document.createElement('div');
  bottomRow.className = 'pc-input-row';
  for (const value of payload.bottom) {
    const tile = document.createElement('span');
    paintSymbol(tile, String(value));
    tile.classList.add('pc-static');
    bottomRow.append(tile);
  }
  card.append(topRow, bottomRow);

  /** @param {number} index */
  function focusCell(index) {
    focused = index;
    cells.forEach((cell, i) => { cell.classList.toggle('pc-focused', i === index); });
  }
  focusCell(0);

  card.append(buildKeypad((digit) => {
    answers[focused] = digit;
    cells[focused].textContent = String(digit);
    const next = answers.indexOf(null);
    if (next >= 0) focusCell(next);
  }, () => {
    answers[focused] = null;
    cells[focused].textContent = '?';
  }));

  ctx.setCollector(() => (answers.includes(null) ? null : answers.slice()));
}

/** Домик: per-room answers; comparison rooms use > / < buttons. */
/** @param {HTMLElement} card @param {any} payload @param {PcTaskCtx} ctx */
function renderHouse(card, payload, ctx) {
  /** @type {(number | string | null)[]} */
  const answers = payload.rooms.map(() => null);
  /** @type {HTMLElement[]} */
  const cells = payload.rooms.map(() => /** @type {HTMLElement} */ (/** @type {unknown} */ (null)));
  let focused = -1;

  /** @param {number} index */
  function focusNumeric(index) {
    focused = index;
    cells.forEach((cell, i) => { cell?.classList.toggle('pc-focused', i === index); });
  }

  const roomsEl = document.createElement('div');
  payload.rooms.forEach((/** @type {any} */ room, /** @type {number} */ index) => {
    const row = document.createElement('div');
    row.className = 'pc-room';
    const opText = room.op === '*' ? '×' : room.op === '/' ? '÷' : room.op;
    const left = document.createElement('span');
    paintSymbol(left, String(room.left));
    left.classList.add('pc-static');
    const op = document.createElement('span');
    op.className = 'pc-step-chip pc-static';
    op.style.color = '#c9b98f';
    op.textContent = opText;
    const right = document.createElement('span');
    paintSymbol(right, String(room.right));
    right.classList.add('pc-static');
    row.append(left, op, right);

    if (room.op === '>' || room.op === '<') {
      const group = document.createElement('div');
      group.className = 'pc-input-row';
      for (const sym of ['>', '<']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        paintSymbol(btn, sym, '#f7d154');
        btn.classList.add('pc-tile');
        btn.addEventListener('click', () => {
          answers[index] = sym;
          const next = answers.indexOf(null);
          if (next >= 0 && next !== index) focusNumeric(next);
        });
        group.append(btn);
      }
      row.append(group);
    } else {
      const cell = document.createElement('div');
      cell.className = 'pc-room-answer';
      cell.textContent = '?';
      cell.addEventListener('click', () => focusNumeric(index));
      cells[index] = cell;
      row.append(cell);
    }
    roomsEl.append(row);
  });
  card.append(roomsEl);

  const firstNumeric = payload.rooms.findIndex((/** @type {any} */ room) => room.op !== '>' && room.op !== '<');
  if (firstNumeric >= 0) focusNumeric(firstNumeric);

  card.append(buildKeypad((digit) => {
    if (focused < 0 || !cells[focused]) return;
    const current = typeof answers[focused] === 'number' ? /** @type {number} */ (answers[focused]) : 0;
    answers[focused] = current * 10 + digit;
    cells[focused].textContent = String(answers[focused]);
    const next = answers.indexOf(null);
    if (next >= 0 && next !== focused && typeof answers[next] !== 'string') focusNumeric(next);
  }, () => {
    if (focused < 0 || !cells[focused]) return;
    const current = typeof answers[focused] === 'number' ? Math.floor(/** @type {number} */ (answers[focused]) / 10) : null;
    answers[focused] = current;
    cells[focused].textContent = current === null ? '?' : String(current);
  }));

  ctx.setCollector(() => (answers.includes(null) ? null : answers.slice()));
}

/** Слово по картинке: choose the right word under the picture. */
/** @param {HTMLElement} card @param {any} payload @param {PcTaskCtx} ctx */
function renderWordFromPicture(card, payload, ctx) {
  const picture = document.createElement('div');
  picture.className = 'pc-picture';
  picture.innerHTML = pictureSvg(payload.pictureKey);
  card.append(picture);

  const options = document.createElement('div');
  options.className = 'pc-sym-row';
  /** @type {string | null} */
  let chosen = null;
  for (const word of payload.options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    paintSymbol(btn, word);
    btn.classList.add('pc-tile');
    btn.addEventListener('click', () => {
      chosen = word;
      for (const other of /** @type {HTMLButtonElement[]} */ ([...options.children])) {
        other.classList.toggle('pc-picked', other === btn);
      }
    });
    options.append(btn);
  }
  card.append(options);
  ctx.setCollector(() => (chosen ? { word: chosen } : null));
}

/** Некрасивое слово: rebuild the correct word from letter tiles. */
/** @param {HTMLElement} card @param {any} payload @param {PcTaskCtx} ctx */
function renderUglyWord(card, payload, ctx) {
  const picture = document.createElement('div');
  picture.className = 'pc-picture';
  picture.innerHTML = pictureSvg(payload.pictureKey);
  card.append(picture);

  const broken = document.createElement('div');
  broken.className = 'pc-build-row';
  broken.style.color = '#ff9a8a';
  broken.style.textDecoration = 'line-through';
  broken.textContent = payload.broken;
  card.append(broken);

  const hint = document.createElement('p');
  hint.className = 'pc-task-hint';
  hint.textContent = t('ui.pc.game.ugly_hint');
  card.append(hint);

  /** @type {string[]} */
  const built = [];
  const buildRow = document.createElement('div');
  buildRow.className = 'pc-build-row';
  buildRow.style.color = '#f7d154';
  card.append(buildRow);

  const letters = document.createElement('div');
  letters.className = 'pc-sym-row';
  for (const letter of payload.letters) {
    const tile = document.createElement('button');
    tile.type = 'button';
    paintSymbol(tile, letter);
    tile.classList.add('pc-tile');
    tile.addEventListener('click', () => {
      if (built.length >= payload.wordLength) return;
      built.push(letter);
      tile.classList.add('pc-used');
      buildRow.textContent = built.join('');
    });
    letters.append(tile);
  }
  card.append(letters);

  const controls = document.createElement('div');
  controls.className = 'pc-actions';
  const back = makeButton('⌫', true);
  back.addEventListener('click', () => {
    const removed = built.pop();
    if (removed === undefined) return;
    for (const tile of /** @type {HTMLButtonElement[]} */ ([...letters.children])) {
      if (tile.textContent === removed && tile.classList.contains('pc-used')) {
        tile.classList.remove('pc-used');
        break;
      }
    }
    buildRow.textContent = built.join('');
  });
  controls.append(back);
  card.append(controls);

  ctx.setCollector(() => (built.length === payload.wordLength ? { word: built.join('') } : null));
}

/** Соедини верное слово: pair left syllables with right endings. */
/** @param {HTMLElement} card @param {any} payload @param {PcTaskCtx} ctx */
function renderConnectCorrect(card, payload, ctx) {
  /** @type {(number | null)[]} */
  const mapping = payload.left.map(() => null); // left index -> right index
  /** @type {HTMLButtonElement[]} */
  const leftEls = [];
  /** @type {HTMLButtonElement[]} */
  const rightEls = [];
  /** @type {number | null} */
  let pickedLeft = null;

  const hint = document.createElement('p');
  hint.className = 'pc-task-hint';
  hint.textContent = t('ui.pc.game.connect_hint');
  card.append(hint);

  const list = document.createElement('div');
  payload.left.forEach((/** @type {string} */ leftWord, /** @type {number} */ index) => {
    const row = document.createElement('div');
    row.className = 'pc-pair-row';
    const leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.className = 'pc-pair-word';
    leftBtn.style.color = randomSymbolColor();
    leftBtn.textContent = leftWord;
    leftBtn.addEventListener('click', () => {
      pickedLeft = index;
      leftEls.forEach((el, i) => { el.classList.toggle('pc-picked', i === index); });
    });
    const arrow = document.createElement('span');
    arrow.className = 'pc-pair-arrow';
    arrow.textContent = '— ?';
    const rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    rightBtn.className = 'pc-pair-word';
    rightBtn.style.color = randomSymbolColor();
    rightBtn.textContent = payload.right[index];
    rightBtn.addEventListener('click', () => {
      if (pickedLeft === null) return;
      // Detach this right part from any previous pair first.
      mapping.forEach((value, i) => { if (value === index) mapping[i] = null; });
      mapping[pickedLeft] = index;
      pickedLeft = null;
      leftEls.forEach((el) => { el.classList.remove('pc-picked'); });
      refreshPairs();
    });
    leftEls[index] = leftBtn;
    rightEls[index] = rightBtn;
    row.append(leftBtn, arrow, rightBtn);
    list.append(row);
  });
  card.append(list);

  function refreshPairs() {
    const usedRight = new Set(mapping.filter((v) => v !== null));
    rightEls.forEach((el, i) => { el.classList.toggle('pc-used', usedRight.has(i)); });
    payload.left.forEach((/** @type {string} */ _, /** @type {number} */ i) => {
      const target = mapping[i];
      const arrow = /** @type {HTMLElement} */ (leftEls[i].nextElementSibling);
      arrow.textContent = target === null ? '— ?' : `— ${payload.right[/** @type {number} */ (target)]}`;
    });
  }

  ctx.setCollector(() => (mapping.includes(null) ? null : mapping.slice()));
}

const RENDERERS = /** @type {Record<string, (card: HTMLElement, payload: any, ctx: PcTaskCtx) => void>} */ ({
  snake: renderSnake,
  pyramid: renderPyramid,
  house: renderHouse,
  word_from_picture: renderWordFromPicture,
  ugly_word: renderUglyWord,
  connect_correct: renderConnectCorrect,
});

/* ------------------------------------------------------------------ */
/* Gate lifecycle                                                      */
/* ------------------------------------------------------------------ */

/** @returns {{ overlay: HTMLElement, card: HTMLElement }} */
function buildOverlay() {
  const overlay = document.createElement('div');
  overlay.className = 'pc-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  // Deliberately no close button and no backdrop dismissal: the gate stays
  // until the task is solved or the setting is turned off from another screen.
  overlay.addEventListener('click', (event) => event.stopPropagation());
  const card = document.createElement('div');
  card.className = 'pc-gate-card';
  overlay.append(card);
  document.body.append(overlay);
  return { overlay, card };
}

/**
 * Runs the gate until solved (returns the pass token) or disabled (null).
 * @returns {Promise<string | null>}
 */
/** @returns {Promise<string | null>} */
async function runGate() {
  injectStyles();
  const { overlay, card } = buildOverlay();
  try {
    for (;;) {
      card.replaceChildren();
      card.textContent = t('ui.pc.overlay.loading');
      let issued;
      try {
        issued = await postJson('/api/parental-control/challenge', {});
      } catch {
        await errorScreen(card, 'network');
        continue;
      }
      if (issued.status === 400 && issued.data?.error === 'parental_control_disabled') {
        return null;
      }
      if (!issued.ok || !issued.data?.token) {
        await errorScreen(card, String(issued.data?.error ?? 'challenge_failed'));
        continue;
      }
      const token = await taskScreen(card, issued.data);
      if (token) return token;
      // taskScreen only returns null when the overlay was force-cleared.
      return null;
    }
  } finally {
    overlay.remove();
  }
}

/** Server/fetch failure screen: retry keeps the overlay up. */
/** @param {HTMLElement} card @param {string} code @returns {Promise<void>} */
async function errorScreen(card, code) {
  card.replaceChildren();
  const title = document.createElement('h2');
  title.className = 'pc-game-title';
  title.textContent = t('ui.pc.overlay.error_title');
  const message = document.createElement('p');
  message.className = 'pc-task-hint';
  message.textContent = t('ui.pc.overlay.error_retry');
  const retry = makeButton(t('ui.pc.overlay.retry'));
  card.append(title, message, retry);
  if (code) console.warn(`[parental-control] gate error: ${code}`);
  await clickOnce(retry);
}

/**
 * Shows one task and loops until the server accepts an answer.
 * @returns {Promise<string | null>} pass token after the reward screen.
 */
/** @param {HTMLElement} card @param {any} challenge @returns {Promise<string | null>} */
async function taskScreen(card, challenge) {
  /** @type {() => unknown} */
  let collector = () => null;
  /** @type {PcTaskCtx} */
  const ctx = {
    setCollector: (/** @type {() => unknown} */ fn) => { collector = fn; },
  };

  for (;;) {
    card.replaceChildren();
    const progress = document.createElement('div');
    progress.className = 'pc-progress';
    progress.textContent = t('ui.pc.overlay.progress', { game: t(`ui.pc.game.${challenge.gameType}`) });
    const title = document.createElement('h2');
    title.className = 'pc-game-title';
    title.textContent = t(`ui.pc.game.${challenge.gameType}`);
    const hint = document.createElement('p');
    hint.className = 'pc-task-hint';
    hint.textContent = t(challenge.payload?.prompt ?? 'ui.pc.prompt.generic');
    card.append(progress, title, hint);

    const renderer = RENDERERS[challenge.payload?.type];
    if (!renderer) {
      console.warn('[parental-control] unknown game type', challenge.payload?.type);
      return null;
    }
    renderer(card, challenge.payload, ctx);

    const errorEl = document.createElement('p');
    errorEl.className = 'pc-error-msg';
    const actions = document.createElement('div');
    actions.className = 'pc-actions';
    card.append(errorEl, actions);

    const check = makeButton(t('ui.pc.overlay.check'));
    actions.append(check);

    // Inner loop: same challenge until the answer is accepted.
    for (;;) {
      await clickOnce(check);
      check.disabled = true;
      const answer = collector();
      if (answer === null) {
        flashError(errorEl, t('ui.pc.overlay.incomplete'));
        check.disabled = false;
        continue;
      }
      let verdict;
      try {
        verdict = await postJson('/api/parental-control/answer', { token: challenge.token, answer });
      } catch {
        flashError(errorEl, t('ui.pc.overlay.error_retry'));
        check.disabled = false;
        continue;
      }
      if (verdict.ok && verdict.data?.passToken) {
        return await rewardScreen(card, verdict.data.passToken, verdict.data.reward);
      }
      flashError(errorEl, t('ui.pc.overlay.wrong'));
      check.disabled = false;
    }
  }
}

/** @param {HTMLElement} card @param {string} passToken @param {any} reward @returns {Promise<string>} */
async function rewardScreen(card, passToken, reward) {
  card.replaceChildren();
  card.classList.add('pc-reward-card');
  const title = document.createElement('h2');
  title.className = 'pc-reward-title';
  title.textContent = t('ui.pc.reward.title');
  card.append(title);

  const list = document.createElement('div');
  list.className = 'pc-reward-list';
  for (const entry of reward?.resources ?? []) {
    list.append(rewardChip(entry, false));
  }
  if (reward?.item) list.append(rewardChip(reward.item, true));
  card.append(list);

  if (!reward?.resources?.length && !reward?.item) {
    const empty = document.createElement('p');
    empty.className = 'pc-task-hint';
    empty.textContent = t('ui.pc.reward.overflow');
    card.append(empty);
  }

  const actions = document.createElement('div');
  actions.className = 'pc-actions';
  const go = makeButton(t('ui.pc.reward.continue'));
  actions.append(go);
  card.append(actions);

  await clickOnce(go);
  card.classList.remove('pc-reward-card');
  return passToken;
}

/** @param {any} entry @param {boolean} isGear @returns {HTMLElement} */
function rewardChip(entry, isGear) {
  const chip = document.createElement('div');
  chip.className = 'pc-reward-chip';
  if (entry.iconImage) {
    const img = document.createElement('img');
    img.src = entry.iconImage;
    img.alt = '';
    img.draggable = false;
    chip.append(img);
  }
  const name = document.createElement('span');
  name.className = 'pc-reward-name';
  const translated = t(entry.nameKey ?? '');
  name.textContent = translated.startsWith('[missing:') ? entry.itemId : translated;
  chip.append(name);
  const qty = document.createElement('span');
  qty.className = 'pc-reward-qty';
  qty.textContent = isGear ? t('ui.pc.reward.new_item') : `×${entry.qty}`;
  chip.append(qty);
  return chip;
}

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

/** @returns {void} */
function injectStyles() {
  if (stylesInjected) return;
  stylesInjected = true;
  const style = document.createElement('style');
  style.textContent = `
    .pc-overlay {
      position: fixed; inset: 0; z-index: 10000;
      background: rgba(8, 8, 12, 0.88);
      display: flex; align-items: center; justify-content: center;
      padding: 16px;
    }
    .pc-gate-card {
      background: #1b1b22; color: #f2ecdf;
      border: 2px solid #6d5a3e; border-radius: 14px;
      box-shadow: 0 0 40px rgba(0,0,0,0.8);
      width: min(680px, 94vw); max-height: 92vh;
      overflow: auto; padding: 22px 26px;
      text-align: center;
    }
    .pc-gate-card.pc-reward-card { border-color: #4a7c3f; }
    .pc-game-title { font-size: 30px; font-weight: 700; margin: 0 0 6px; }
    .pc-task-hint { font-size: 19px; color: #c9b98f; margin: 6px 0 14px; }
    .pc-picture { width: 170px; height: 170px; margin: 4px auto 12px; }
    .pc-picture-svg { width: 100%; height: 100%; }
    .pc-sym-row { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin: 10px 0; }
    .pc-sym {
      min-width: 72px; min-height: 72px; padding: 8px 12px;
      font-size: 44px; font-weight: 800; line-height: 1;
      border-radius: 12px; border: 2px solid #6d5a3e;
      background: #242430; color: #fff;
    }
    button.pc-sym { cursor: pointer; }
    .pc-sym.pc-tile { transition: transform 0.1s; }
    .pc-sym.pc-tile:active { transform: scale(0.94); }
    .pc-sym.pc-static { cursor: default; }
    .pc-sym.pc-picked { outline: 3px solid #f7d154; }
    .pc-sym.pc-used { opacity: 0.35; pointer-events: none; }
    .pc-step-chip { font-size: 40px; font-weight: 800; padding: 6px 10px; }
    .pc-build-row { min-height: 76px; font-size: 44px; font-weight: 800; letter-spacing: 6px; word-break: break-all; }
    .pc-input-row {
      display: flex; flex-wrap: wrap; gap: 8px; justify-content: center;
      align-items: center; margin: 8px 0; font-size: 40px; font-weight: 800;
    }
    .pc-room { display: flex; gap: 8px; align-items: center; justify-content: center; }
    .pc-room-answer {
      min-width: 96px; min-height: 64px; font-size: 40px; font-weight: 800;
      border: 2px dashed #6d5a3e; border-radius: 10px; background: #12121a;
      color: #fff; display: flex; align-items: center; justify-content: center;
      cursor: pointer;
    }
    .pc-room-answer.pc-focused { border-color: #f7d154; border-style: solid; }
    .pc-keypad { display: grid; grid-template-columns: repeat(5, 64px); gap: 6px; justify-content: center; margin: 10px auto; }
    .pc-key { height: 54px; font-size: 28px; font-weight: 700; }
    .pc-actions { display: flex; gap: 12px; justify-content: center; margin-top: 16px; }
    .pc-btn {
      font-size: 26px; font-weight: 700; padding: 10px 30px;
      border-radius: 10px; border: 2px solid #6d5a3e; cursor: pointer;
      background: #3f5a2e; color: #fff;
    }
    .pc-btn.pc-secondary { background: #3a3a46; }
    .pc-btn:disabled { opacity: 0.5; cursor: default; }
    .pc-error-msg { color: #ff9a8a; font-size: 20px; min-height: 28px; margin: 10px 0 0; }
    .pc-error-msg.pc-shake { animation: pc-shake 0.3s; }
    @keyframes pc-shake {
      0%, 100% { transform: translateX(0); }
      25% { transform: translateX(-8px); }
      75% { transform: translateX(8px); }
    }
    .pc-progress { font-size: 16px; color: #8f8f9f; margin-bottom: 8px; }
    .pc-reward-title { font-size: 34px; font-weight: 800; color: #9fd45f; margin: 0 0 14px; }
    .pc-reward-list { display: flex; flex-wrap: wrap; gap: 14px; justify-content: center; margin: 12px 0; }
    .pc-reward-chip {
      display: flex; flex-direction: column; align-items: center; gap: 6px;
      background: #242430; border: 2px solid #4a7c3f; border-radius: 12px;
      padding: 10px 14px; min-width: 96px;
    }
    .pc-reward-chip img { width: 48px; height: 48px; }
    .pc-reward-chip .pc-reward-name { font-size: 17px; font-weight: 600; }
    .pc-reward-chip .pc-reward-qty { font-size: 22px; font-weight: 800; color: #f7d154; }
    .pc-pair-row { display: flex; align-items: center; gap: 10px; justify-content: center; margin: 6px 0; font-size: 30px; font-weight: 700; }
    .pc-pair-word {
      min-width: 120px; padding: 8px 10px; border-radius: 10px;
      border: 2px solid #6d5a3e; background: #242430; cursor: pointer;
    }
    .pc-pair-word.pc-picked { outline: 3px solid #f7d154; }
    .pc-pair-word.pc-used { opacity: 0.45; pointer-events: none; }
    .pc-pair-arrow { color: #8f8f9f; font-size: 24px; min-width: 40px; }
    .pc-snake-flow { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; justify-content: center; }
  `;
  document.head.appendChild(style);
}
