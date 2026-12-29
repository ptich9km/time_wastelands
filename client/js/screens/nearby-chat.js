// v1.92: the EVE-like local chat docked inside the "Окружение" rail panel.
// Top half of the panel: channel tabs, the log and the input; the player list
// stays below. History loads over REST, live lines arrive over /ws/player,
// sending is a REST POST. Bot lines render from i18n templates (every viewer
// reads their own language); a `link` carries the referenced player so
// `{player}` becomes a clickable name that highlights the row below.

import { getChat, sendChat } from '../api.js';
import { t } from '../i18n.js';
import { onChat } from '../player-events.js';

/** @typedef {import('../player-events.js').ChatMessage} ChatMessage */

const CHANNELS = /** @type {const} */ (['local', 'faction']);
const MAX_ROWS = 60;

/** @type {string} */
let channel = 'local';
/** @type {string | null} */
let historyLocationId = null;
/** @type {HTMLElement | null} */
let panelEl = null;
/** @type {HTMLElement | null} */
let activeList = null;
/** @type {Map<string, HTMLElement>} */
const lists = new Map();
/** @type {(() => void) | null} */
let unsubscribe = null;

export function disposeNearbyChat() {
  if (unsubscribe) unsubscribe();
  unsubscribe = null;
  lists.clear();
  panelEl = null;
  activeList = null;
  historyLocationId = null;
}

/**
 * @param {ChatMessage} message
 * @returns {string}
 */
function botText(message) {
  const bot = message.bot;
  if (!bot) return '';
  const params = bot.params ?? {};
  /** @type {Record<string, string>} */
  const resolved = {};
  for (const [key, value] of Object.entries(params)) {
    if (key === 'itemKey') resolved[key] = t(String(value));
    else resolved[key] = String(value);
  }
  resolved.name = message.fromNameKey ? t(message.fromNameKey) : (message.fromName ?? '???');
  if ('itemKey' in resolved) resolved.item = resolved.itemKey;
  return t(bot.template, resolved);
}

/**
 * @param {ChatMessage} message
 * @returns {string}
 */
function messageText(message) {
  if (message.bot) return botText(message);
  return String(message.body ?? '');
}

/**
 * @param {ChatMessage} message
 * @returns {string}
 */
function authorLabel(message) {
  if (message.fromNameKey) return t(message.fromNameKey);
  if (message.fromName) return message.fromName;
  return t('ui.chat.system');
}

/**
 * @param {string | number | Date} value
 * @returns {string}
 */
function clock(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** @param {HTMLElement} list */
function scrollLogToLatest(list) {
  // The scroll container is the log, not the per-channel message list.
  if (list !== lists.get(channel)) return;
  const log = panelEl?.querySelector('.nearby-chat-log');
  if (log instanceof HTMLElement) log.scrollTop = log.scrollHeight;
}

/**
 * @param {HTMLElement} list
 * @param {ChatMessage} message
 */
function appendRow(list, message) {
  const row = document.createElement('div');
  row.className = `chat-row chat-${message.channel}`;
  if (message.bot) row.classList.add('chat-bot');
  if (message.bot?.template === 'chat.bot.arrive' || message.bot?.template === 'chat.bot.leave') {
    row.classList.add('chat-transit');
  }
  const head = document.createElement('div');
  head.className = 'chat-row-head';
  const author = document.createElement('strong');
  author.textContent = authorLabel(message);
  head.append(author);
  const when = document.createElement('span');
  when.className = 'chat-row-time';
  when.textContent = clock(message.createdAt);
  head.append(when);
  row.append(head);
  const text = document.createElement('p');
  text.className = 'chat-row-body';
  const raw = messageText(message);
  const link = message.link;
  const marker = link?.name ?? String(message.bot?.params.player ?? '');
  if (link && marker && raw.includes(marker)) {
    // The linked player's name renders as a button: clicking it highlights
    // the matching row in the player list below.
    const [before, ...rest] = raw.split(marker);
    text.textContent = before;
    const nameEl = document.createElement('button');
    nameEl.type = 'button';
    nameEl.className = 'chat-link';
    nameEl.textContent = marker;
    nameEl.title = t('ui.chat.link_hint');
    if (link.characterId) nameEl.dataset.characterId = String(link.characterId);
    nameEl.addEventListener('click', () => {
      document.dispatchEvent(new CustomEvent('nearby-chat-link', {
        detail: { characterId: link.characterId ?? null, name: marker },
      }));
    });
    text.append(nameEl, document.createTextNode(rest.join(marker)));
  } else {
    text.textContent = raw;
  }
  row.append(text);
  list.append(row);
  while (list.childElementCount > MAX_ROWS) list.firstElementChild?.remove();
  scrollLogToLatest(list);
}

/** @param {string} key @returns {HTMLElement} */
function ensureList(key) {
  let target = lists.get(key);
  if (!target) {
    target = document.createElement('div');
    target.className = 'nearby-chat-messages';
    lists.set(key, target);
  }
  return target;
}

/**
 * @param {string} locationId
 */
async function loadChannel(locationId) {
  try {
    const reply = await getChat(channel);
    if (reply.status !== 200 || !reply.data?.messages) return;
    const target = ensureList(channel);
    target.replaceChildren();
    for (const message of /** @type {ChatMessage[]} */ (reply.data.messages)) {
      appendRow(target, message);
    }
    if (channel === 'local') historyLocationId = locationId;
    renderActive();
  } catch {
    // No fetch in bare jsdom/unit contexts: the dock stays empty.
  }
}

function renderActive() {
  if (!activeList) return;
  for (const node of /** @type {HTMLElement[]} */ ([...activeList.children])) {
    node.hidden = node !== lists.get(channel);
  }
}

/**
 * Builds (once) and returns the docked chat block. The element is cached at
 * module level so automatic nearby repaints keep the log, scroll and input.
 * @param {string} locationId current location, for the local-channel history
 * @returns {HTMLElement}
 */
export function ensureNearbyChat(locationId) {
  if (panelEl?.isConnected) {
    if (channel === 'local' && historyLocationId !== locationId) {
      void loadChannel(locationId);
    }
    return panelEl;
  }
  const panel = document.createElement('div');
  panel.className = 'nearby-chat';
  panel.innerHTML = `
    <div class="chat-tabs" role="tablist">
      ${CHANNELS.map(
        (entry) =>
          `<button class="chat-tab${entry === channel ? ' active' : ''}" type="button" data-channel="${entry}">${t(`ui.chat.channel.${entry}`)}</button>`,
      ).join('')}
    </div>
    <div class="nearby-chat-log" role="log"></div>
    <form class="chat-form">
      <input class="chat-input" type="text" maxlength="200" autocomplete="off"
        placeholder="${t('ui.chat.placeholder')}" />
      <button class="chat-send" type="submit" title="${t('ui.chat.send')}" aria-label="${t('ui.chat.send')}"><svg class="chat-send-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.01 21 23 12 2.01 3 2 10l15 2-15 2z"/></svg></button>
    </form>
    <p class="chat-error" hidden></p>
  `;
  const log = /** @type {HTMLElement} */ (panel.querySelector('.nearby-chat-log'));
  const tabs = /** @type {NodeListOf<HTMLButtonElement>} */ (panel.querySelectorAll('.chat-tab'));
  const form = /** @type {HTMLFormElement} */ (panel.querySelector('.chat-form'));
  const input = /** @type {HTMLInputElement} */ (panel.querySelector('.chat-input'));
  const errorEl = /** @type {HTMLElement} */ (panel.querySelector('.chat-error'));

  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      channel = /** @type {typeof CHANNELS[number]} */ (tab.dataset.channel);
      for (const entry of tabs) {
        entry.classList.toggle('active', entry.dataset.channel === channel);
      }
      renderActive();
      void loadChannel(locationId);
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    errorEl.hidden = true;
    let reply;
    try {
      reply = await sendChat(channel, text);
    } catch {
      errorEl.textContent = t('ui.chat.error.load');
      errorEl.hidden = false;
      return;
    }
    if (reply.status === 429) {
      errorEl.textContent = t('ui.chat.error.rate');
      errorEl.hidden = false;
      return;
    }
    if (reply.status !== 200 || !reply.data?.message) {
      const code = reply.data?.error;
      errorEl.textContent = t(
        code === 'empty_message' || code === 'not_member'
          ? `ui.chat.error.${code === 'empty_message' ? 'empty' : 'not_member'}`
          : 'ui.chat.error.load',
      );
      errorEl.hidden = false;
      return;
    }
    input.value = '';
    appendRow(ensureList(channel), /** @type {ChatMessage} */ (reply.data.message));
    renderActive();
  });

  if (!unsubscribe) {
    unsubscribe = onChat((message) => {
      // Local lines from other locations do not belong in this room.
      if (message.channel === 'local' && message.locationId && message.locationId !== currentLocationId()) return;
      appendRow(ensureList(message.channel), message);
      renderActive();
    });
  }

  activeList = log;
  for (const key of CHANNELS) log.append(ensureList(key));
  renderActive();
  void loadChannel(locationId);
  panelEl = panel;
  return panel;
}

function currentLocationId() {
  return panelEl?.dataset.locationId ?? historyLocationId ?? '';
}

/**
 * Remember the location the dock is mounted for (used to filter pushes).
 * @param {string} locationId
 */
export function setNearbyChatLocation(locationId) {
  if (panelEl) panelEl.dataset.locationId = locationId;
}
