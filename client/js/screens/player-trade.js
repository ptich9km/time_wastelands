// v1.24: shared two-sided trade window. Both players see the same window with
// the other side's offer on top and their own offer below; every selection
// change is saved to the server and pushed to both windows as trade:update.

import {
  confirmTrade,
  declineTrade,
  getInventory,
  openTrade,
  updateTradeSelection,
} from '../api.js';
import { t } from '../i18n.js';
import { spriteIcon } from '../icons.js';

/**
 * @typedef {object} TradeEntry
 * @property {number} inventoryId
 * @property {string} [itemId]
 * @property {number} qty
 * @property {string | null} [equippedSlot]
 * @property {string | null} [boundTo]
 * @property {{ nameKey?: string, iconImage?: string, icon?: string, tags?: string[] }} [item]
 */

/**
 * @typedef {object} TradeTarget
 * @property {string | number} id
 * @property {string} name
 */

/**
 * @typedef {object} TradeItemView
 * @property {number} inventoryId
 * @property {string} itemId
 * @property {number} qty
 * @property {string} nameKey
 * @property {string | null} [iconImage]
 */

/**
 * @typedef {object} TradeSideView
 * @property {number} characterId
 * @property {string} name
 * @property {TradeItemView[]} items
 * @property {number} money
 * @property {boolean} ready
 */

/**
 * @typedef {object} TradeSessionView
 * @property {string} id
 * @property {TradeSideView[]} sides
 * @property {string} expiresAt
 */

/**
 * @typedef {object} ActiveTrade
 * @property {TradeSessionView} session
 * @property {number} myId
 * @property {TradeEntry[]} entries
 * @property {number} maxMoney
 * @property {string} localError
 * @property {boolean} loading
 */

/** @type {ActiveTrade | null} */
let activeTrade = null;
let tradeLoadSeq = 0;

const TRADE_ERROR_KEYS = new Set([
  'invalid_target',
  'target_offline',
  'not_found',
  'forbidden',
  'invalid_items',
  'empty_offer',
  'invalid_money',
  'not_enough_money',
  'inventory_full',
  'needs_backpack',
  'last_backpack',
  'in_battle',
  'not_in_game',
  'expired',
  'already_trading',
  'bound',
]);

/** @param {unknown} code @returns {string} */
export function tradeErrorText(code) {
  return typeof code === 'string' && TRADE_ERROR_KEYS.has(code)
    ? t(`ui.trade.error.${code}`)
    : t('ui.error.data');
}

/** @param {TradeEntry} entry @returns {string} */
function entryName(entry) {
  const key = entry.item?.nameKey;
  return key ? t(key) : entry.itemId ?? '';
}

/** @param {any} entry @param {string} className @returns {HTMLElement} */
function entryIcon(entry, className) {
  const item = entry?.item;
  const nameKey = entry?.nameKey ?? item?.nameKey;
  const iconImage = entry?.iconImage ?? item?.iconImage ?? item?.icon;
  return spriteIcon([iconImage ?? null], nameKey ? '📦' : '📦', className);
}

function closeTradeOverlay() {
  document.querySelector('.trade-modal-overlay')?.remove();
}

/** Closes the shared trade window locally (the server sends trade:result). */
export function closeTradeWindow() {
  tradeLoadSeq += 1;
  activeTrade = null;
  closeTradeOverlay();
}

/**
 * @param {HTMLElement} root
 * @returns {Array<{ inventoryId: number, qty: number }>}
 */
function collectTradeSelection(root) {
  const out = [];
  for (const row of root.querySelectorAll('.trade-item-row')) {
    const el = /** @type {HTMLElement} */ (row);
    const check = /** @type {HTMLInputElement | null} */ (
      el.querySelector('.trade-item-check')
    );
    if (!check?.checked) continue;
    const qtyInput = /** @type {HTMLInputElement | null} */ (
      el.querySelector('.trade-item-qty')
    );
    const max = Number(qtyInput?.max ?? 1);
    const raw = Number(qtyInput?.value ?? 1);
    const qty = Number.isFinite(raw) ? Math.min(max, Math.max(1, Math.floor(raw))) : 1;
    const inventoryId = Number(el.dataset.inventoryId);
    if (Number.isInteger(inventoryId)) out.push({ inventoryId, qty });
  }
  return out;
}

/** @param {HTMLElement} root @returns {number | null} */
function collectMoney(root) {
  const input = /** @type {HTMLInputElement | null} */ (
    root.querySelector('.trade-money-input')
  );
  const raw = Number(input?.value ?? 0);
  if (!Number.isFinite(raw) || raw < 0 || !Number.isInteger(raw)) return null;
  return raw;
}

/** @param {HTMLElement} parent @param {string} text */
function appendEmptyNote(parent, text) {
  const empty = document.createElement('p');
  empty.className = 'trade-empty';
  empty.textContent = text;
  parent.append(empty);
}

/**
 * Read-only list of what the other side currently offers.
 * @param {TradeSideView} side
 * @returns {HTMLElement}
 */
function buildOtherOffer(side) {
  const section = document.createElement('div');
  section.className = 'trade-section trade-other-section';
  const heading = document.createElement('p');
  heading.className = 'trade-section-title';
  heading.textContent = t('ui.trade.other_offers', { name: side.name });
  if (side.ready) {
    const ready = document.createElement('span');
    ready.className = 'trade-ready-badge trade-ready-other';
    ready.textContent = t('ui.trade.ready');
    heading.append(' ', ready);
  }
  const list = document.createElement('div');
  list.className = 'trade-given-list';
  if (side.items.length === 0 && side.money <= 0) {
    appendEmptyNote(list, t('ui.trade.nothing_offered'));
  }
  for (const entry of side.items) {
    const row = document.createElement('div');
    row.className = 'trade-given-row';
    const icon = entryIcon(entry, 'trade-item-icon');
    const name = document.createElement('span');
    name.className = 'trade-item-name';
    name.textContent = t(entry.nameKey ?? '');
    const qty = document.createElement('span');
    qty.className = 'trade-item-qty-value';
    qty.textContent = `×${entry.qty}`;
    row.append(icon, name, qty);
    list.append(row);
  }
  if (side.money > 0) {
    const money = document.createElement('p');
    money.className = 'trade-given-money';
    money.textContent = t('ui.trade.they_money', { n: side.money });
    list.append(money);
  }
  section.append(heading, list);
  return section;
}

/**
 * Own offer: selectable inventory rows + money input.
 * @param {ActiveTrade} trade
 * @param {TradeSideView} mySide
 * @param {(items: Array<{inventoryId:number, qty:number}>, money: number) => void} onChange
 * @returns {HTMLElement}
 */
function buildMyOffer(trade, mySide, onChange) {
  const section = document.createElement('div');
  section.className = 'trade-section trade-my-section';
  const heading = document.createElement('p');
  heading.className = 'trade-section-title';
  heading.textContent = t('ui.trade.your_offer');
  if (mySide.ready) {
    const ready = document.createElement('span');
    ready.className = 'trade-ready-badge trade-ready-mine';
    ready.textContent = t('ui.trade.ready');
    heading.append(' ', ready);
  }
  const selected = new Map(mySide.items.map((entry) => [entry.inventoryId, entry.qty]));
  const moneyRow = document.createElement('label');
  moneyRow.className = 'trade-money-row';
  const moneyLabel = document.createElement('span');
  moneyLabel.textContent = t('ui.trade.money', { max: trade.maxMoney });
  const moneyInput = document.createElement('input');
  moneyInput.type = 'number';
  moneyInput.className = 'trade-money-input';
  moneyInput.min = '0';
  moneyInput.max = String(trade.maxMoney);
  moneyInput.value = String(mySide.money ?? 0);
  moneyInput.disabled = trade.loading || mySide.ready;
  moneyRow.append(moneyLabel, moneyInput);
  section.append(heading, moneyRow);

  const list = document.createElement('div');
  list.className = 'trade-item-list';
  if (trade.loading) {
    appendEmptyNote(list, t('ui.trade.loading'));
  } else if (trade.entries.length === 0) {
    appendEmptyNote(list, t('ui.trade.no_items'));
  }
  for (const entry of trade.entries) {
    const row = document.createElement('label');
    row.className = 'trade-item-row';
    row.dataset.inventoryId = String(entry.inventoryId);
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.className = 'trade-item-check';
    const selectedQty = selected.get(entry.inventoryId);
    check.checked = selectedQty !== undefined;
    check.disabled = trade.loading || mySide.ready;
    const icon = entryIcon(entry, 'trade-item-icon');
    const name = document.createElement('span');
    name.className = 'trade-item-name';
    name.textContent = entryName(entry);
    const qty = document.createElement('input');
    qty.type = 'number';
    qty.className = 'trade-item-qty';
    qty.min = '1';
    qty.max = String(entry.qty);
    qty.value = String(selectedQty ?? entry.qty);
    qty.disabled = trade.loading || mySide.ready || !check.checked;
    qty.title = t('ui.trade.qty');
    const emit = () => {
      if (trade.loading || mySide.ready) return;
      onChange(collectTradeSelection(section), Number(moneyInput.value ?? 0));
    };
    check.addEventListener('change', () => {
      qty.disabled = !check.checked;
      emit();
    });
    qty.addEventListener('change', emit);
    moneyInput.addEventListener('change', () => {
      onChange(collectTradeSelection(section), Number(moneyInput.value ?? 0));
    });
    row.append(check, icon, name, qty);
    list.append(row);
  }
  section.append(list);
  return section;
}

function renderTradeWindow() {
  const trade = activeTrade;
  if (!trade) return;
  const mySide = trade.session.sides.find((side) => side.characterId === trade.myId);
  const otherSide = trade.session.sides.find((side) => side.characterId !== trade.myId);
  if (!mySide || !otherSide) {
    closeTradeWindow();
    return;
  }

  const overlay = document.createElement('div');
  overlay.className = 'trade-modal-overlay';
  const card = document.createElement('div');
  card.className = 'trade-modal-card panel trade-shared-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  const title = document.createElement('h3');
  title.className = 'trade-modal-title';
  title.textContent = t('ui.trade.window_title', { name: otherSide.name });
  const hint = document.createElement('p');
  hint.className = 'trade-hint';
  hint.textContent = t('ui.trade.window_hint', {
    name: otherSide.name,
    timeout: Math.max(1, Math.ceil((new Date(trade.session.expiresAt).getTime() - Date.now()) / 60000)),
  });
  const error = document.createElement('p');
  error.className = 'trade-error';
  error.setAttribute('aria-live', 'polite');
  error.textContent = trade.localError;

  const onChange = async (
    /** @type {Array<{ inventoryId: number, qty: number }>} */ items,
    /** @type {number} */ money,
  ) => {
    const active = activeTrade;
    if (!active || active.session.id !== trade.session.id) return;
    if (!Number.isFinite(money) || money < 0 || !Number.isInteger(money) || money > active.maxMoney) {
      active.localError = t('ui.trade.error.invalid_money');
      renderTradeWindow();
      return;
    }
    active.localError = '';
    const res = await updateTradeSelection(active.session.id, items, money).catch(() => ({
      status: 0,
      data: null,
    }));
    if (!activeTrade || activeTrade.session.id !== active.session.id) return;
    if (res.status === 200 && res.data?.session) {
      applySession(res.data.session);
      return;
    }
    activeTrade.localError = tradeErrorText(res.data?.error);
    renderTradeWindow();
  };

  const otherSection = buildOtherOffer(otherSide);
  const mySection = buildMyOffer(trade, mySide, (items, money) => {
    void onChange(items, money);
  });

  const actions = document.createElement('div');
  actions.className = 'trade-modal-actions';
  const confirm = document.createElement('button');
  confirm.type = 'button';
  confirm.className = 'btn trade-confirm-btn';
  confirm.disabled = trade.loading || mySide.ready;
  confirm.textContent = mySide.ready
    ? t('ui.trade.waiting_other')
    : t('ui.trade.confirm');
  confirm.addEventListener('click', async () => {
    const active = activeTrade;
    if (!active) return;
    confirm.disabled = true;
    active.localError = '';
    const res = await confirmTrade(active.session.id).catch(() => ({
      status: 0,
      data: null,
    }));
    if (!activeTrade || activeTrade.session.id !== active.session.id) return;
    if (res.status === 200) {
      if (res.data?.session) applySession(res.data.session);
      else renderTradeWindow();
      return;
    }
    activeTrade.localError = tradeErrorText(res.data?.error);
    renderTradeWindow();
  });
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'btn btn-secondary trade-cancel-btn';
  cancel.textContent = t('ui.trade.cancel');
  cancel.addEventListener('click', async () => {
    const active = activeTrade;
    if (!active) return;
    cancel.disabled = true;
    await declineTrade(active.session.id).catch(() => null);
    closeTradeWindow();
  });
  actions.append(confirm, cancel);

  card.append(title, hint, otherSection, mySection, error, actions);
  overlay.append(card);
  closeTradeOverlay();
  document.body.append(overlay);
}

/** @param {TradeSessionView} session */
function applySession(session) {
  if (!activeTrade || activeTrade.session.id !== session.id) return;
  activeTrade.session = session;
  activeTrade.loading = false;
  renderTradeWindow();
}

/**
 * Opens or updates the shared trade window. Called both for the HTTP open
 * response and for every incoming trade:update push.
 * @param {TradeSessionView} session
 * @param {number} myCharacterId
 */
export async function openTradeWindow(session, myCharacterId) {
  if (!session || !Array.isArray(session.sides)) return;
  const mySide = session.sides.find((side) => side.characterId === myCharacterId);
  if (!mySide) return;
  if (activeTrade && activeTrade.session.id === session.id) {
    activeTrade.session = session;
    activeTrade.myId = myCharacterId;
    renderTradeWindow();
    return;
  }
  const seq = ++tradeLoadSeq;
  activeTrade = {
    session,
    myId: myCharacterId,
    entries: [],
    maxMoney: 0,
    localError: '',
    loading: true,
  };
  renderTradeWindow();
  const res = await getInventory().catch(() => ({ status: 0, data: null }));
  if (seq !== tradeLoadSeq || !activeTrade || activeTrade.session.id !== session.id) return;
  if (res.status === 200 && res.data) {
    activeTrade.entries = /** @type {TradeEntry[]} */ (
      (res.data.items ?? []).filter(
        (/** @type {TradeEntry} */ entry) =>
          entry.equippedSlot === null &&
          !entry.boundTo &&
          entry.item?.tags?.includes('bound') !== true,
      )
    );
    activeTrade.maxMoney = Number(res.data.character?.money ?? 0);
  } else {
    activeTrade.localError = t('ui.error.data');
  }
  activeTrade.loading = false;
  // Keep the newest session if a push arrived while the inventory loaded.
  renderTradeWindow();
}

/**
 * Opens a new shared trade window with the right-clicked nearby player.
 * @param {TradeTarget} target
 * @param {number} myCharacterId
 * @returns {Promise<{ ok: boolean, message?: string }>}
 */
export async function openTradeCompose(target, myCharacterId) {
  const res = await openTrade(Number(target.id)).catch(() => ({
    status: 0,
    data: null,
  }));
  if (res.status === 200 && res.data?.session) {
    await openTradeWindow(res.data.session, myCharacterId);
    return { ok: true };
  }
  return { ok: false, message: tradeErrorText(res.data?.error) };
}

/**
 * Short-lived toast for trade results.
 * @param {string} text
 * @param {boolean} [isError]
 */
export function showTradeToast(text, isError = false) {
  document.querySelector('.trade-toast')?.remove();
  const toast = document.createElement('div');
  toast.className = `trade-toast${isError ? ' trade-toast-error' : ''}`;
  toast.setAttribute('role', 'status');
  toast.textContent = text;
  document.body.append(toast);
  setTimeout(() => toast.remove(), 3500);
}
