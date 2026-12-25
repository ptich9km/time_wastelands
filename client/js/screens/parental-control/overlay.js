// Blocking parental-control gate. When a gated action is rejected by the
// server (403 parental_control_required), api.js opens this overlay: a
// server-generated educational task that cannot be dismissed. A correct
// answer returns a single-use pass token plus a reward presentation; the
// original request is then retried with the X-Parental-Pass header.

import { t } from '../../i18n.js';
import { parentalTileUrl, pictureHtml } from './pictures.js';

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

/** High-contrast symbol colors on the parchment tile. Yellow and yellow-green
 * are deliberately absent — they wash out against the wooden background. */
const SYMBOL_COLORS = [
  '#d8433a', // red
  '#e07a2e', // burnt orange
  '#2f6fd0', // blue
  '#1d8f7a', // teal
  '#8a4fd0', // purple
  '#d04a94', // pink
  '#3d8f3d', // leaf green (dark enough on parchment)
  '#b04030', // brick
  '#2d5fa8', // indigo blue
  '#7a4426', // dark walnut
];

/** Random symbol color for one glyph render. A digit or letter gets a NEW
 * color every time it is drawn (also across re-renders), so the child has to
 * read the glyph itself instead of memorizing "green means 6". */
/** @returns {string} */
function randomSymbolColor() {
  return SYMBOL_COLORS[Math.floor(Math.random() * SYMBOL_COLORS.length)];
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

/** @param {string} path @param {unknown} [body] @returns {Promise<{ok: boolean, status: number, data: any}>} */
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
/**
 * @param {(digit: number) => void} onDigit
 * @param {() => void} onBackspace
 * @param {(() => void) | undefined} [onNext]
 */
function buildKeypad(onDigit, onBackspace, onNext = undefined) {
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
  // Optional "next cell" key: lets the kid move on before the cell is full
  // (e.g. a single-digit answer inside a wider capacity).
  if (onNext) {
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'pc-key';
    paintSymbol(next, '→', '#f7d154');
    next.addEventListener('click', () => onNext());
    pad.append(next);
  }
  return pad;
}

/**
 * v1.80: editing model for the numeric keypad games (Пирамидка, Домик).
 *
 * A wrong digit has to be fixable with the same controls that typed it, and a
 * blocked correction is what trapped the player before: the cell swallowed
 * further digits once it was full, and ⌫ turned "5" into a real "0"
 * (`Math.floor(5/10)`) instead of clearing it, so a mistyped 0 could never be
 * repaired. The rules live here so both games agree:
 *  - a digit appends while the cell is below its capacity;
 *  - typing into a cell that is already at capacity restarts that cell — only
 *    reachable by clicking back into it, because a naturally filled cell
 *    auto-advances focus to the next blank;
 *  - ⌫ drops the last digit and clears to empty when nothing is left; when the
 *    focused cell is already empty it steps back to the last filled one, so
 *    "undo my mistake" works without hunting for the right cell.
 *
 * @param {{
 *   answers: (number | null)[],
 *   cells: (HTMLElement | null)[],
 *   capacityAt: (index: number) => number,
 *   paint: (index: number) => void,
 *   highlight: (index: number) => void,
 *   advanceAfterDigit?: boolean,
 * }} model
 */
function createNumericEditor(model) {
  const { answers, cells, capacityAt, paint, highlight } = model;
  const advanceAfterDigit = model.advanceAfterDigit === true;
  let focused = -1;

  /** @param {number} index */
  function focusCell(index) {
    focused = index;
    highlight(index);
  }
  /** @returns {number} the first blank cell at or after `from`, -1 when none */
  function nextBlank(/** @type {number} */ from) {
    for (let index = from; index < answers.length; index += 1) {
      if (answers[index] === null && cells[index]) return index;
    }
    return -1;
  }
  /** @returns {number} the last filled cell, -1 when nothing is typed yet */
  function lastFilled() {
    for (let index = answers.length - 1; index >= 0; index -= 1) {
      if (answers[index] !== null && cells[index]) return index;
    }
    return -1;
  }
  /** Moves focus to the next blank, staying put at the end of the board.
   * @param {number} from */
  function advance(/** @type {number} */ from) {
    const next = nextBlank(from + 1);
    if (next >= 0) focusCell(next);
  }

  return {
    focusCell,
    focusedIndex: () => focused,
    /** @param {number} digit */
    type(digit) {
      const index = focused;
      if (index < 0 || !cells[index]) return;
      const capacity = capacityAt(index);
      const typed = answers[index] === null ? '' : String(answers[index]);
      if (typed.length >= capacity) {
        // Full cell + another press means the player clicked back in to fix it.
        answers[index] = null;
      }
      const base = answers[index] === null ? 0 : /** @type {number} */ (answers[index]);
      answers[index] = base * 10 + digit;
      paint(index);
      if (advanceAfterDigit || String(answers[index]).length >= capacity) advance(index);
    },
    backspace() {
      let index = focused;
      if (index < 0 || !cells[index] || answers[index] === null) {
        index = lastFilled();
        if (index < 0) return;
        focusCell(index);
      }
      const rest = String(answers[index]).slice(0, -1);
      answers[index] = rest === '' ? null : Number(rest);
      paint(index);
    },
    /** The explicit "next cell" key. */
    next() {
      if (focused >= 0) advance(focused);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Game renderers — every answer is collected in DOM state and handed  */
/* to the collector callback; the answer key never leaves the server.  */
/* ------------------------------------------------------------------ */

/** Змейка: click result tiles in the order of the operation chain. */
/** @typedef {{ setCollector: (fn: () => unknown) => void }} PcTaskCtx */

/** One chain step of the arithmetic snake. @typedef {{ op: '+'|'-'|'*'|'/', operand: number, result: number }} SnakeStep */
/** @typedef {{ type: 'snake', titleKey: string, start: number, steps: SnakeStep[], tiles: number[], prompt: string }} SnakePayload */
/** Shuffled 1..10; the player drags them into ascending or descending order. @typedef {{ type: 'number_snake', titleKey: string, tiles: number[], prompt: string }} NumberSnakePayload */
/** One example: `left op right = result` with exactly one blank. @typedef {{ left: number|null, op: '+'|'-', right: number|null, result: number|null }} PyramidRoom */
/** Rows of examples: 1/2/4 (grade 1: 1/1/2) — the pyramid layout. @typedef {{ type: 'pyramid', titleKey: string, rows: PyramidRoom[][], prompt: string }} PyramidPayload */
/** @typedef {{ type: 'house', titleKey: string, rooms: Array<{ left: number, right: number, op: '+'|'-'|'>'|'<'|'*'|'/' }>, prompt: string }} HousePayload */
/** @typedef {{ type: 'word_from_picture', titleKey: string, pictureKey: string, wordLength: number, letters: string[], prompt: string }} WordPicturePayload */
/** @typedef {{ type: 'ugly_word', titleKey: string, pictureKey: string, wordLength: number, broken: string, letters: string[], prompt: string }} UglyWordPayload */
/** @typedef {{ type: 'connect_correct', titleKey: string, left: Array<{ text: string, pictureKey: string }>, right: string[], wordCount: number, prompt: string }} ConnectPayload */
/** Mirrors the server task payloads (server/game/parental-control/generate.ts). */
/** @typedef {SnakePayload|NumberSnakePayload|PyramidPayload|HousePayload|WordPicturePayload|UglyWordPayload|ConnectPayload} PcTaskPayload */
/** @typedef {{ left: number, right: number, op: '+'|'-'|'>'|'<'|'*'|'/' }} HouseRoom */
/** @typedef {{ text: string, pictureKey: string }} ConnectEntry */
/** Challenge issued by POST /api/parental-control/challenge. @typedef {{ token: string, gameType: string, difficulty: string, payload: PcTaskPayload }} PcChallenge */
/** Mirrors ParentalReward (server/game/parental-control/reward.ts). @typedef {{ resources: Array<{itemId: string, qty: number, nameKey: string, iconImage?: string}>, item: {itemId: string, qty: number, nameKey: string, iconImage?: string}|null, overflow: boolean }} PcReward */
/** One rendered reward line. @typedef {{ itemId?: string, qty?: number, nameKey?: string, iconImage?: string }} RewardEntry */


/** @param {HTMLElement} card @param {SnakePayload} payload @param {PcTaskCtx} ctx */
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

/** Floating copy of a cell that follows the pointer during a drag. */
/** @param {HTMLElement} cell @param {number} x @param {number} y @returns {HTMLElement} */
function makeDragGhost(cell, x, y) {
  const ghost = /** @type {HTMLElement} */ (cell.cloneNode(true));
  ghost.className = 'pc-sym pc-tile pc-drag-ghost';
  ghost.style.left = `${x}px`;
  ghost.style.top = `${y}px`;
  document.body.append(ghost);
  return ghost;
}

/** Цифровая змейка: drag the ten number cells into 1-10 or 10-1 order. */
/** @param {HTMLElement} card @param {NumberSnakePayload} payload @param {PcTaskCtx} ctx */
function renderNumberSnake(card, payload, ctx) {
  const hint = document.createElement('p');
  hint.className = 'pc-task-hint';
  hint.textContent = t('ui.pc.game.number_snake_hint');
  card.append(hint);

  /** @type {number[]} */
  const order = payload.tiles.map((/** @type {number} */ value) => Number(value));
  const board = document.createElement('div');
  board.className = 'pc-snake-board';
  card.append(board);

  /** @type {{ index: number } | null} */
  let selected = null;
  let suppressClick = 0; // Date.now() timestamp: ignore taps for 300ms after a drag.

  function render() {
    board.replaceChildren();
    order.forEach((value, index) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      // Fresh random color per render: the same digit changes color between
      // renders, so the child reads the glyph instead of memorizing colors.
      paintSymbol(cell, String(value));
      cell.classList.add('pc-tile', 'pc-snake-cell');
      // Painted Soviet-style blank tile under the digit (art 65); the text
      // stays so tests and screen readers keep the value.
      cell.style.backgroundImage = "url('/assets/parental/tiles/tile_blank.png')";
      if (index === 0) cell.classList.add('pc-snake-head');
      if (index === order.length - 1) cell.classList.add('pc-snake-tail');
      cell.addEventListener('pointerdown', (event) => startDrag(event, index));
      cell.addEventListener('click', () => tapCell(cell, index));
      board.append(cell);
    });
  }

  /** Tap-to-swap fallback: first tap selects a cell, the second swaps the pair. */
  /** @param {HTMLElement} cell @param {number} index */
  function tapCell(cell, index) {
    if (Date.now() < suppressClick) return;
    if (selected && selected.index === index) {
      selected = null;
      render();
      return;
    }
    if (selected) {
      const a = selected.index;
      [order[a], order[index]] = [order[index], order[a]];
      selected = null;
      render();
      return;
    }
    selected = { index };
    cell.classList.add('pc-picked');
  }

  /** @returns {HTMLElement[]} */
  const cells = () => /** @type {HTMLElement[]} */ ([...board.children]);

  /** Visual slot (index in the current DOM) closest to the pointer. */
  /** @param {number} x @param {number} y @returns {number | null} */
  function slotAt(x, y) {
    let best = null;
    let bestDist = Infinity;
    cells().forEach((el, index) => {
      const rect = el.getBoundingClientRect();
      const dist = Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2));
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    return best;
  }

  /** @param {number | null} slot */
  function highlight(slot) {
    cells().forEach((el, index) => {
      el.classList.toggle('pc-drop-target', slot !== null && index === slot);
    });
  }

  /** @param {PointerEvent} event @param {number} fromIndex */
  function startDrag(event, fromIndex) {
    if (event.button !== undefined && event.button !== 0) return;
    const cell = /** @type {HTMLElement} */ (event.currentTarget);
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    let cancelled = false;
    /** @type {HTMLElement | null} */
    let ghost = null;
    /** @type {number | null} */
    let targetSlot = null;

    /** @param {PointerEvent} moveEvent */
    const move = (moveEvent) => {
      if (cancelled) return;
      if (!dragging) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 8) return;
        dragging = true;
        suppressClick = Date.now() + 300;
        selected = null;
        cell.classList.add('pc-dragging');
        ghost = makeDragGhost(cell, moveEvent.clientX, moveEvent.clientY);
        try { cell.setPointerCapture(moveEvent.pointerId); } catch { /* older engines */ }
      }
      if (ghost) {
        ghost.style.left = `${moveEvent.clientX}px`;
        ghost.style.top = `${moveEvent.clientY}px`;
      }
      targetSlot = slotAt(moveEvent.clientX, moveEvent.clientY);
      highlight(targetSlot);
      moveEvent.preventDefault();
    };

    /** @param {PointerEvent} upEvent */
    const finish = (upEvent) => {
      cell.removeEventListener('pointermove', move);
      cell.removeEventListener('pointerup', finish);
      cell.removeEventListener('pointercancel', cancel);
      cell.classList.remove('pc-dragging');
      highlight(null);
      ghost?.remove();
      ghost = null;
      if (cancelled || !dragging) return;
      const slot = targetSlot ?? slotAt(upEvent.clientX, upEvent.clientY);
      if (slot !== null && slot !== fromIndex) {
        // Reorder around the dragged tile: dropping onto a later slot lands
        // right after it once the source is removed from the row.
        const insert = slot > fromIndex ? slot - 1 : slot;
        const [moved] = order.splice(fromIndex, 1);
        order.splice(insert, 0, moved);
        render();
      }
    };

    const cancel = () => {
      cancelled = true;
      finish(/** @type {PointerEvent} */ (/** @type {unknown} */ (null)));
    };

    cell.addEventListener('pointermove', move);
    cell.addEventListener('pointerup', finish);
    cell.addEventListener('pointercancel', cancel);
  }

  render();
  ctx.setCollector(() => order.map(Number));
}

/** Пирамидка: rows of examples (1 / 2 / 4, grade 1: 1 / 1 / 2); every
 * example misses one value — an addend, a subtrahend or the answer. The kid
 * fills all blanks with the keypad so each example becomes correct. */
/** @param {HTMLElement} card @param {PyramidPayload} payload @param {PcTaskCtx} ctx */
function renderPyramid(card, payload, ctx) {
  /** @type {any[]} */
  const rooms = payload.rows.flat();
  /** @type {(number | null)[]} */
  const answers = rooms.map(() => null);
  /** @type {(HTMLElement | null)[]} */
  const cells = /** @type {(HTMLElement | null)[]} */ (rooms.map(() => null));

  const pyramid = document.createElement('div');
  pyramid.className = 'pc-pyramid';
  let index = 0; // running flat index, row-major — matches the answer key
  payload.rows.forEach((/** @type {PyramidRoom[]} */ row) => {
    const rowEl = document.createElement('div');
    rowEl.className = 'pc-pyramid-row';
    row.forEach((/** @type {PyramidRoom} */ room) => {
      const myIndex = index;
      index += 1;
      const roomEl = document.createElement('div');
      roomEl.className = 'pc-pyramid-room';
      const opText = room.op;
      /** @param {number | null} value @param {HTMLElement} el */
      const side = (value, el) => {
        if (value !== null && value !== undefined) {
          paintSymbol(el, String(value));
          el.classList.add('pc-static');
        } else {
          el.className = 'pc-room-answer';
          el.textContent = '?';
          cells[myIndex] = el;
        }
        roomEl.append(el);
      };
      side(room.left, document.createElement('span'));
      const op = document.createElement('span');
      op.className = 'pc-step-chip pc-static';
      op.style.color = '#c9b98f';
      op.textContent = opText;
      roomEl.append(op);
      side(room.right, document.createElement('span'));
      roomEl.append(document.createTextNode('='));
      side(room.result, document.createElement('span'));
      rowEl.append(roomEl);
    });
    pyramid.append(rowEl);
  });
  card.append(pyramid);

  /** Digit capacity per blank: how many digits this cell can hold, derived
   * from the visible numbers of its example (one blank per room):
   * "+" answer ≤ left+right, a missing side ≤ result, "-" any blank ≤ left.
   * Focus auto-advances only when the typed value fills this width, so
   * multi-digit entries are not cut after the first digit. */
  const capacities = rooms.map((room) => {
    let bound;
    if (room.left === null || room.right === null) bound = room.result;
    else if (room.result === null) bound = room.op === '+' ? room.left + room.right : room.left;
    else bound = room.op === '+' ? room.left + room.right : room.left;
    return Math.max(1, String(Math.max(0, Number(bound))).length);
  });

  /** @param {number} cellIndex */
  const editor = createNumericEditor({
    answers,
    cells,
    capacityAt: (cellIndex) => capacities[cellIndex] ?? 1,
    paint: (cellIndex) => {
      const cell = cells[cellIndex];
      if (cell) cell.textContent = answers[cellIndex] === null ? '?' : String(answers[cellIndex]);
    },
    highlight: (cellIndex) => {
      cells.forEach((cell, i) => { cell?.classList.toggle('pc-focused', i === cellIndex); });
    },
  });
  // Clicking a blank — or a filled one, to correct it — puts the keypad there.
  cells.forEach((cell, cellIndex) => {
    cell?.addEventListener('click', () => editor.focusCell(cellIndex));
  });
  editor.focusCell(0);

  card.append(buildKeypad(
    (digit) => editor.type(digit),
    () => editor.backspace(),
    () => editor.next(),
  ));

  ctx.setCollector(() => (answers.includes(null) ? null : answers.slice()));
}

/** Домик: per-room answers; comparison rooms use > / < buttons. */
/** @param {HTMLElement} card @param {HousePayload} payload @param {PcTaskCtx} ctx */
function renderHouse(card, payload, ctx) {
  /** @type {(number | string | null)[]} */
  const answers = payload.rooms.map(() => null);
  /** @type {HTMLElement[]} */
  const cells = payload.rooms.map(() => /** @type {HTMLElement} */ (/** @type {unknown} */ (null)));
  // The editor owns the numeric cells and is built after the DOM, so its paint
  // callback can reach them. focusNumeric keeps the older call sites working.
  /** @type {ReturnType<typeof createNumericEditor> | null} */
  let editor = null;

  /** @param {number} index */
  function focusNumeric(index) {
    editor?.focusCell(index);
  }

  const roomsEl = document.createElement('div');
  payload.rooms.forEach((/** @type {HouseRoom} */ room, /**  {number} */ index) => {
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

  editor = createNumericEditor({
    answers: /** @type {(number | null)[]} */ (/** @type {unknown} */ (answers)),
    cells: /** @type {(HTMLElement | null)[]} */ (cells),
    // Домик puts no width limit on a cell: digits keep appending, so a mistake
    // is repaired with ⌫ (which now really clears the cell) instead of by
    // re-typing over a full one.
    capacityAt: () => Number.POSITIVE_INFINITY,
    advanceAfterDigit: true,
    paint: (index) => {
      const cell = cells[index];
      if (cell) cell.textContent = answers[index] === null ? '?' : String(answers[index]);
    },
    highlight: (index) => {
      cells.forEach((cell, i) => { cell?.classList.toggle('pc-focused', i === index); });
    },
  });

  const firstNumeric = payload.rooms.findIndex((/** @type {HouseRoom} */ room) => room.op !== '>' && room.op !== '<');
  if (firstNumeric >= 0) focusNumeric(firstNumeric);

  card.append(buildKeypad(
    (digit) => editor?.type(digit),
    () => editor?.backspace(),
  ));

  ctx.setCollector(() => (answers.includes(null) ? null : answers.slice()));
}

/** Слово по картинке: drag the word's own letters into the cells under the
 * picture. No decoy letters; the word is solved when every cell is filled in
 * the right order. */
/** @param {HTMLElement} card @param {WordPicturePayload} payload @param {PcTaskCtx} ctx */
function renderWordFromPicture(card, payload, ctx) {
  const picture = document.createElement('div');
  picture.className = 'pc-picture';
  picture.innerHTML = pictureHtml(payload.pictureKey);
  card.append(picture);

  const hint = document.createElement('p');
  hint.className = 'pc-task-hint';
  hint.textContent = t('ui.pc.game.word_from_picture_hint');
  card.append(hint);

  // Dealt cards: exactly the word's letters, shuffled by the server.
  /** @type {string[]} */
  const bank = payload.letters.map(String);
  /** @type {(number | null)[]} */
  const slotSource = Array.from({ length: payload.wordLength }, () => null);

  const slotsRow = document.createElement('div');
  slotsRow.className = 'pc-word-slots';
  const bankRow = document.createElement('div');
  bankRow.className = 'pc-sym-row';
  card.append(slotsRow, bankRow);

  /** @type {{ kind: 'bank' | 'slot', index: number } | null} */
  let selected = null;
  let suppressClick = 0; // Date.now() timestamp: ignore taps for 300ms after a drag.

  /** @returns {HTMLElement[]} */
  const slotEls = () => /** @type {HTMLElement[]} */ ([...slotsRow.children]);

  /** @param {number} slotIndex @returns {string | null} */
  const slotLetter = (slotIndex) => {
    const source = slotSource[slotIndex];
    return source === null ? null : bank[source];
  };

  /** @param {number} bankIndex @returns {boolean} */
  const onBoard = (bankIndex) => slotSource.some((source) => source === bankIndex);

  function render() {
    slotsRow.replaceChildren();
    slotSource.forEach((_, slotIndex) => {
      const cell = document.createElement('div');
      cell.className = 'pc-word-slot';
      const letter = slotLetter(slotIndex);
      if (letter !== null) {
        cell.classList.add('pc-filled');
        cell.textContent = letter;
        cell.style.color = randomSymbolColor();
      } else {
        cell.textContent = '?';
      }
      if (selected && selected.kind === 'slot' && selected.index === slotIndex) {
        cell.classList.add('pc-picked');
      }
      cell.addEventListener('pointerdown', (event) => startSlotDrag(event, slotIndex));
      cell.addEventListener('click', () => tapSlot(slotIndex));
      slotsRow.append(cell);
    });
    bankRow.replaceChildren();
    bank.forEach((letter, bankIndex) => {
      if (onBoard(bankIndex)) return; // already dragged onto the board
      const chip = document.createElement('button');
      chip.type = 'button';
      paintSymbol(chip, letter);
      chip.classList.add('pc-tile', 'pc-letter-chip');
      if (selected && selected.kind === 'bank' && selected.index === bankIndex) {
        chip.classList.add('pc-picked');
      }
      chip.addEventListener('pointerdown', (event) => startBankDrag(event, bankIndex));
      chip.addEventListener('click', () => tapBank(bankIndex));
      bankRow.append(chip);
    });
  }

  /** @param {number} bankIndex @param {number} slotIndex */
  function placeBankToSlot(bankIndex, slotIndex) {
    // The displaced letter returns to the bank automatically: nothing else
    // references its bank index after this assignment.
    slotSource[slotIndex] = bankIndex;
  }

  /** Tap fallback: tap a letter, then a cell — or two cells to swap. */
  /** @param {number} slotIndex */
  function tapSlot(slotIndex) {
    if (Date.now() < suppressClick) return;
    if (selected && selected.kind === 'slot' && selected.index === slotIndex) {
      selected = null;
      render();
      return;
    }
    if (selected && selected.kind === 'bank') {
      placeBankToSlot(selected.index, slotIndex);
      selected = null;
      render();
      return;
    }
    if (selected && selected.kind === 'slot') {
      const from = selected.index;
      [slotSource[from], slotSource[slotIndex]] = [slotSource[slotIndex], slotSource[from]];
      selected = null;
      render();
      return;
    }
    selected = { kind: 'slot', index: slotIndex };
    render();
  }

  /** @param {number} bankIndex */
  function tapBank(bankIndex) {
    if (Date.now() < suppressClick) return;
    if (selected && selected.kind === 'bank' && selected.index === bankIndex) {
      selected = null;
      render();
      return;
    }
    if (selected && selected.kind === 'slot') {
      // A tapped letter replaces the cell content; the old one goes back.
      slotSource[selected.index] = bankIndex;
      selected = null;
      render();
      return;
    }
    selected = { kind: 'bank', index: bankIndex };
    render();
  }

  /** @param {number} x @param {number} y @returns {number | null} */
  function nearestSlot(x, y) {
    let best = null;
    let bestDist = Infinity;
    slotEls().forEach((el, index) => {
      const rect = el.getBoundingClientRect();
      const dist = Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2));
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    return best;
  }

  /** @param {number | null} slot */
  function highlightSlots(slot) {
    slotEls().forEach((el, index) => {
      el.classList.toggle('pc-drop-target', slot !== null && index === slot);
    });
  }

  /** @param {HTMLElement} el @param {number} x @param {number} y @returns {boolean} */
  function inside(el, x, y) {
    const rect = el.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  /** @param {PointerEvent} event @param {number} fromBank */
  function startBankDrag(event, fromBank) {
    if (event.button !== undefined && event.button !== 0) return;
    const chip = /** @type {HTMLElement} */ (event.currentTarget);
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    let cancelled = false;
    /** @type {HTMLElement | null} */
    let ghost = null;
    /** @type {number | null} */
    let targetSlot = null;

    /** @param {PointerEvent} moveEvent */
    const move = (moveEvent) => {
      if (cancelled) return;
      if (!dragging) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 8) return;
        dragging = true;
        suppressClick = Date.now() + 300;
        selected = null;
        chip.classList.add('pc-dragging');
        ghost = makeDragGhost(chip, moveEvent.clientX, moveEvent.clientY);
        try { chip.setPointerCapture(moveEvent.pointerId); } catch { /* older engines */ }
      }
      if (ghost) {
        ghost.style.left = `${moveEvent.clientX}px`;
        ghost.style.top = `${moveEvent.clientY}px`;
      }
      targetSlot = nearestSlot(moveEvent.clientX, moveEvent.clientY);
      highlightSlots(targetSlot);
      moveEvent.preventDefault();
    };

    /** @param {PointerEvent} upEvent */
    const finish = (upEvent) => {
      chip.removeEventListener('pointermove', move);
      chip.removeEventListener('pointerup', finish);
      chip.removeEventListener('pointercancel', cancel);
      chip.classList.remove('pc-dragging');
      highlightSlots(null);
      ghost?.remove();
      ghost = null;
      if (cancelled || !dragging) return;
      const slot = targetSlot ?? nearestSlot(upEvent.clientX, upEvent.clientY);
      if (slot !== null) {
        placeBankToSlot(fromBank, slot);
        render();
      }
    };

    const cancel = () => {
      cancelled = true;
      finish(/** @type {PointerEvent} */ (/** @type {unknown} */ (null)));
    };

    chip.addEventListener('pointermove', move);
    chip.addEventListener('pointerup', finish);
    chip.addEventListener('pointercancel', cancel);
  }

  /** @param {PointerEvent} event @param {number} fromSlot */
  function startSlotDrag(event, fromSlot) {
    if (slotLetter(fromSlot) === null) return; // an empty cell has nothing to drag
    if (event.button !== undefined && event.button !== 0) return;
    const cell = /** @type {HTMLElement} */ (event.currentTarget);
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    let cancelled = false;
    /** @type {HTMLElement | null} */
    let ghost = null;
    /** @type {number | null} */
    let targetSlot = null;

    /** @param {PointerEvent} moveEvent */
    const move = (moveEvent) => {
      if (cancelled) return;
      if (!dragging) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 8) return;
        dragging = true;
        suppressClick = Date.now() + 300;
        selected = null;
        cell.classList.add('pc-dragging');
        ghost = makeDragGhost(cell, moveEvent.clientX, moveEvent.clientY);
        try { cell.setPointerCapture(moveEvent.pointerId); } catch { /* older engines */ }
      }
      if (ghost) {
        ghost.style.left = `${moveEvent.clientX}px`;
        ghost.style.top = `${moveEvent.clientY}px`;
      }
      targetSlot = nearestSlot(moveEvent.clientX, moveEvent.clientY);
      highlightSlots(targetSlot);
      moveEvent.preventDefault();
    };

    /** @param {PointerEvent} upEvent */
    const finish = (upEvent) => {
      cell.removeEventListener('pointermove', move);
      cell.removeEventListener('pointerup', finish);
      cell.removeEventListener('pointercancel', cancel);
      cell.classList.remove('pc-dragging');
      highlightSlots(null);
      ghost?.remove();
      ghost = null;
      if (cancelled || !dragging) return;
      // Dropping over the card area returns the letter to the bank.
      if (inside(bankRow, upEvent.clientX, upEvent.clientY)) {
        slotSource[fromSlot] = null;
        render();
        return;
      }
      const slot = targetSlot ?? nearestSlot(upEvent.clientX, upEvent.clientY);
      if (slot !== null && slot !== fromSlot) {
        // Move or swap: whichever letter was in the target cell takes the
        // freed source cell, so nothing is ever lost.
        [slotSource[fromSlot], slotSource[slot]] = [slotSource[slot], slotSource[fromSlot]];
        render();
      }
    };

    const cancel = () => {
      cancelled = true;
      finish(/** @type {PointerEvent} */ (/** @type {unknown} */ (null)));
    };

    cell.addEventListener('pointermove', move);
    cell.addEventListener('pointerup', finish);
    cell.addEventListener('pointercancel', cancel);
  }

  render();
  ctx.setCollector(() => (slotSource.includes(null) ? null : {
    word: slotSource.map((source) => bank[/** @type {number} */ (source)]).join(''),
  }));
}

/** Некрасивое слово: rebuild the correct word from letter tiles. */
/** @param {HTMLElement} card @param {UglyWordPayload} payload @param {PcTaskCtx} ctx */
function renderUglyWord(card, payload, ctx) {
  const picture = document.createElement('div');
  picture.className = 'pc-picture';
  picture.innerHTML = pictureHtml(payload.pictureKey);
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

/** Соедини верное слово: two columns of picture cards. The left card shows
 * the word picture and its first syllable, the right column holds the second
 * syllables (shuffled). The kid drags a second half onto its first half —
 * or taps both in turn — to assemble whole words. */
/** @param {HTMLElement} card @param {ConnectPayload} payload @param {PcTaskCtx} ctx */
function renderConnectCorrect(card, payload, ctx) {
  const hint = document.createElement('p');
  hint.className = 'pc-task-hint';
  hint.textContent = t('ui.pc.game.connect_hint');
  card.append(hint);

  /** @type {(number | null)[]} */
  const mapping = payload.left.map(() => null); // left index -> right index
  /** @type {number | null} */
  let pickedLeft = null;
  let suppressClick = 0; // Date.now() timestamp: ignore taps for 300ms after a drag.

  const board = document.createElement('div');
  board.className = 'pc-pair-board';
  const leftCol = document.createElement('div');
  leftCol.className = 'pc-pair-col';
  const rightCol = document.createElement('div');
  rightCol.className = 'pc-pair-col';
  const lines = /** @type {SVGSVGElement} */ (document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
  lines.setAttribute('class', 'pc-pair-lines');
  board.append(leftCol, rightCol, lines);
  card.append(board);

  /** @type {HTMLElement[]} */
  const leftEls = [];
  /** @type {HTMLElement[]} */
  const rightEls = [];

  payload.left.forEach((/** @type {ConnectEntry} */ entry, /**  {number} */ index) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'pc-pair-card';
    const picture = document.createElement('span');
    picture.className = 'pc-pair-picture';
    picture.innerHTML = pictureHtml(entry.pictureKey);
    item.append(picture);
    const half = document.createElement('span');
    half.className = 'pc-pair-half';
    half.textContent = entry.text;
    item.append(half);
    item.addEventListener('pointerdown', (event) => startDrag(event, 'left', index));
    item.addEventListener('click', () => tapLeft(index));
    leftCol.append(item);
    leftEls[index] = item;
  });

  payload.right.forEach((/** @type {string} */ part, /** @type {number} */ index) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'pc-pair-card pc-pair-right';
    const half = document.createElement('span');
    half.className = 'pc-pair-half';
    half.textContent = part;
    chip.append(half);
    chip.addEventListener('pointerdown', (event) => startDrag(event, 'right', index));
    chip.addEventListener('click', () => tapRight(index));
    rightCol.append(chip);
    rightEls[index] = chip;
  });

  /** @param {number} leftIndex @param {number} rightIndex */
  function connect(leftIndex, rightIndex) {
    // Detach this right half from any previous pair first.
    mapping.forEach((value, i) => { if (value === rightIndex) mapping[i] = null; });
    mapping[leftIndex] = rightIndex;
    pickedLeft = null;
    render();
  }

  function render() {
    leftEls.forEach((el, i) => {
      el.classList.toggle('pc-picked', pickedLeft === i);
      el.classList.toggle('pc-connected', mapping[i] !== null);
    });
    rightEls.forEach((el, i) => {
      el.classList.toggle('pc-used', mapping.includes(i));
    });
    drawLines();
  }

  /** Connection lines between the paired halves, over the columns. */
  function drawLines() {
    lines.replaceChildren();
    const boardRect = board.getBoundingClientRect();
    mapping.forEach((rightIndex, leftIndex) => {
      if (rightIndex === null) return;
      const from = leftEls[leftIndex].getBoundingClientRect();
      const to = rightEls[/** @type {number} */ (rightIndex)].getBoundingClientRect();
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String(from.right - boardRect.left));
      line.setAttribute('y1', String(from.top + from.height / 2 - boardRect.top));
      line.setAttribute('x2', String(to.left - boardRect.left));
      line.setAttribute('y2', String(to.top + to.height / 2 - boardRect.top));
      lines.append(line);
    });
  }

  /** Tap fallback: tap a left half, then its second half. */
  /** @param {number} index */
  function tapLeft(index) {
    if (Date.now() < suppressClick) return;
    pickedLeft = pickedLeft === index ? null : index;
    render();
  }

  /** @param {number} index */
  function tapRight(index) {
    if (Date.now() < suppressClick) return;
    if (pickedLeft === null) return;
    connect(pickedLeft, index);
  }

  /** Nearest counterpart card (dragged from `kind`, dropped on the other column). */
  /** @param {'left' | 'right'} kind @param {number} x @param {number} y @returns {number | null} */
  function nearestCard(kind, x, y) {
    const els = kind === 'left' ? rightEls : leftEls;
    let best = null;
    let bestDist = Infinity;
    els.forEach((el, index) => {
      const rect = el.getBoundingClientRect();
      const dist = Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2));
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    // Ignore releases far outside the columns so a stray drop does not pair.
    return bestDist <= 280 ? best : null;
  }

  /** @param {PointerEvent} event @param {'left' | 'right'} kind @param {number} fromIndex */
  function startDrag(event, kind, fromIndex) {
    if (event.button !== undefined && event.button !== 0) return;
    const el = /** @type {HTMLElement} */ (event.currentTarget);
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    let cancelled = false;
    /** @type {HTMLElement | null} */
    let ghost = null;
    /** @type {number | null} */
    let target = null;

    /** @param {PointerEvent} moveEvent */
    const move = (moveEvent) => {
      if (cancelled) return;
      if (!dragging) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 8) return;
        dragging = true;
        suppressClick = Date.now() + 300;
        pickedLeft = null;
        el.classList.add('pc-dragging');
        ghost = makeDragGhost(el, moveEvent.clientX, moveEvent.clientY);
        try { el.setPointerCapture(moveEvent.pointerId); } catch { /* older engines */ }
      }
      if (ghost) {
        ghost.style.left = `${moveEvent.clientX}px`;
        ghost.style.top = `${moveEvent.clientY}px`;
      }
      target = nearestCard(kind, moveEvent.clientX, moveEvent.clientY);
      moveEvent.preventDefault();
    };

    /** @param {PointerEvent} upEvent */
    const finish = (upEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', finish);
      el.removeEventListener('pointercancel', cancel);
      el.classList.remove('pc-dragging');
      ghost?.remove();
      ghost = null;
      if (cancelled || !dragging) return;
      const drop = target ?? nearestCard(kind, upEvent.clientX, upEvent.clientY);
      if (drop === null) return;
      if (kind === 'right') connect(drop, fromIndex);
      else connect(fromIndex, drop);
    };

    const cancel = () => {
      cancelled = true;
      finish(/** @type {PointerEvent} */ (/** @type {unknown} */ (null)));
    };

    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', cancel);
  }

  render();
  ctx.setCollector(() => (mapping.includes(null) ? null : mapping.slice()));
}

const RENDERERS = /** @type {Record<string, (card: HTMLElement, payload: PcTaskPayload, ctx: PcTaskCtx) => void>} */ ({
  snake: renderSnake,
  number_snake: renderNumberSnake,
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
/** @param {HTMLElement} card @param {PcChallenge} challenge @returns {Promise<string | null>} */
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
        return await rewardScreen(
          card,
          verdict.data.passToken,
          verdict.data.reward,
          verdict.data.experience ?? null,
        );
      }
      flashError(errorEl, t('ui.pc.overlay.wrong'));
      check.disabled = false;
    }
  }
}

/** Picks the reward-card art: chest for a gear drop, gift for resources,
 * star when nothing survived the capacity check. */
/** @param {PcReward} reward @returns {string} */
function rewardArtName(reward) {
  if (reward?.item) return 'chest';
  if (reward?.resources?.length) return 'gift';
  return 'star';
}

/**
 * @param {HTMLElement} card
 * @param {string} passToken
 * @param {PcReward} reward
 * @param {{ xp?: number, levelUp?: boolean, newLevel?: number | null, moneyConverted?: number } | null} [experience]
 * @returns {Promise<string>}
 */
async function rewardScreen(card, passToken, reward, experience = null) {
  card.replaceChildren();
  card.classList.add('pc-reward-card');
  const art = document.createElement('div');
  art.className = 'pc-reward-art';
  const artImg = document.createElement('img');
  artImg.src = parentalTileUrl(rewardArtName(reward));
  artImg.alt = '';
  artImg.draggable = false;
  art.append(artImg);
  card.append(art);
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

  // v1.85: a solved task also pays experience, and the child should see it here
  // rather than discover it on the character sheet.
  const gainedXp = experience?.xp ?? 0;
  const convertedTags = experience?.moneyConverted ?? 0;
  if (gainedXp > 0) {
    const xpLine = document.createElement('p');
    xpLine.className = 'pc-reward-xp';
    const parts = [t('ui.pc.reward.xp', { xp: gainedXp })];
    if (experience?.levelUp && experience.newLevel) {
      parts.push(t('ui.pc.reward.levelup', { level: experience.newLevel }));
    }
    if (convertedTags > 0) {
      parts.push(t('ui.pc.reward.tags', { money: convertedTags }));
    }
    xpLine.textContent = parts.join(' · ');
    card.append(xpLine);
    // The screens cache the character row; tell them the numbers changed.
    window.dispatchEvent(new CustomEvent('tw:inventory-changed'));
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

/** @param {RewardEntry} entry @param {boolean} isGear @returns {HTMLElement} */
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
  name.textContent = translated.startsWith('[missing:') ? (entry.itemId ?? '') : translated;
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
    .pc-picture-img { width: 100%; height: 100%; object-fit: contain; image-rendering: auto; user-select: none; }
    .pc-reward-art { width: 120px; height: 120px; margin: 0 auto 10px; }
    .pc-reward-art img { width: 100%; height: 100%; object-fit: contain; image-rendering: auto; }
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
    .pc-pyramid { margin: 8px 0; }
    .pc-pyramid-row { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; align-items: center; margin: 10px 0; }
    .pc-pyramid-room { display: flex; gap: 6px; align-items: center; justify-content: center; font-size: 34px; font-weight: 800; }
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
    .pc-pair-board { position: relative; display: flex; gap: 34px; justify-content: center; align-items: flex-start; margin: 12px 0; }
    .pc-pair-col { display: flex; flex-direction: column; gap: 12px; }
    .pc-pair-card {
      display: flex; align-items: center; gap: 12px;
      padding: 10px 18px; border-radius: 12px;
      border: 2px solid #6d5a3e; background: #242430; cursor: pointer;
      color: #f2ecdf; font-size: 38px; font-weight: 800; line-height: 1;
      touch-action: none; user-select: none; -webkit-user-select: none;
    }
    .pc-pair-card.pc-picked { outline: 3px solid #f7d154; }
    .pc-pair-card.pc-connected { border-color: #9fd45f; }
    .pc-pair-card.pc-used { opacity: 0.45; }
    .pc-pair-card.pc-dragging { opacity: 0.35; }
    .pc-pair-picture { width: 64px; height: 64px; display: inline-flex; flex: none; }
    .pc-pair-picture svg { width: 100%; height: 100%; }
    .pc-pair-picture .pc-picture-img { width: 100%; height: 100%; object-fit: contain; }
    .pc-pair-lines { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    .pc-pair-lines line { stroke: #f7d154; stroke-width: 4; stroke-linecap: round; }
    .pc-snake-flow { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; justify-content: center; }
    .pc-snake-board {
      display: flex; flex-wrap: wrap; gap: 10px; justify-content: center;
      max-width: 500px; margin: 12px auto; touch-action: none;
    }
    .pc-snake-cell { touch-action: none; user-select: none; -webkit-user-select: none; background-size: 100% 100%; background-repeat: no-repeat; }
    .pc-snake-cell.pc-snake-head { border-color: #9fd45f; box-shadow: 0 0 14px rgba(159, 212, 95, 0.35); }
    .pc-snake-cell.pc-snake-tail { border-style: dashed; }
    .pc-snake-cell.pc-drop-target { outline: 4px solid #f7d154; outline-offset: 2px; }
    .pc-snake-cell.pc-dragging { opacity: 0.35; }
    .pc-drag-ghost {
      position: fixed; z-index: 10001; pointer-events: none;
      transform: translate(-50%, -50%) scale(1.06);
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.6); opacity: 0.92;
    }
    .pc-word-slots { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin: 12px 0 4px; min-height: 76px; }
    .pc-word-slot {
      min-width: 72px; min-height: 76px; padding: 4px 10px;
      display: flex; align-items: center; justify-content: center;
      font-size: 44px; font-weight: 800; line-height: 1;
      border: 2px dashed #6d5a3e; border-radius: 12px;
      background: #12121a; color: #8f8f9f; cursor: pointer;
      touch-action: none; user-select: none; -webkit-user-select: none;
    }
    .pc-word-slot.pc-filled { border-style: solid; color: #fff; }
    .pc-word-slot.pc-picked { border-color: #f7d154; border-style: solid; }
    .pc-word-slot.pc-drop-target { outline: 4px solid #f7d154; outline-offset: 2px; }
    .pc-word-slot.pc-dragging { opacity: 0.35; }
    .pc-letter-chip { touch-action: none; user-select: none; -webkit-user-select: none; }
  `;
  document.head.appendChild(style);
}
