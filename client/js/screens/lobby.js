// v0.3-LANa1b: LAN lobby screen. Create/join/list/ready/leave plus the
// connection indicator and the manual reconnect affordance. The server owns all
// lobby state (LANa1a); this module only renders LobbyView payloads.

import { getLobbies, getLobbyNetwork, inviteLobbyPlayer } from '../api.js';
import { t } from '../i18n.js';
import { spriteIcon } from '../icons.js';
import {
  connectLobby,
  disconnectLobby,
  getStatus,
  onError,
  onEvent,
  onStatus,
  reconnectLobby,
  sendMessage,
} from '../lobby-ws.js';

/**
 * @typedef {object} LobbyPlayerView
 * @property {string} [playerId]
 * @property {string} name
 * @property {boolean} [isHost]
 * @property {boolean} [ready]
 */

/**
 * @typedef {object} LobbyEventView
 * @property {string} nameKey
 * @property {string} [descriptionKey]
 * @property {string} [tone]
 * @property {{ dungeonNameKey: string }} [mineBoss]
 */

/**
 * @typedef {object} LobbySessionView
 * @property {string | number} id
 * @property {LobbyEventView | null} event
 * @property {LobbyEventView[]} history
 * @property {LobbyPlayerView[]} players
 */

/**
 * @typedef {object} LobbySummary
 * @property {string} id
 * @property {string} hostName
 * @property {number} playersCount
 * @property {number} maxPlayers
 * @property {string} mode
 * @property {string} status
 * @property {string} [createdAt]
 */

/**
 * @typedef {object} LobbyRoom
 * @property {string} id
 * @property {string} hostName
 * @property {number} playersCount
 * @property {number} maxPlayers
 * @property {string} mode
 * @property {string} status
 * @property {string} [createdAt]
 * @property {LobbyPlayerView[]} players
 * @property {string} [hostPlayerId]
 * @property {LobbySessionView | null} [session]
 */

/**
 * @typedef {object} LobbyState
 * @property {string} characterName
 * @property {LobbyRoom | null} lobby
 * @property {string | null} playerId
 * @property {LobbySummary[]} list
 * @property {string} error
 * @property {boolean} showCreate
 * @property {string | null} joiningId
 * @property {boolean} hadOnline
 * @property {{ lanEnabled: boolean, port: number, urls: string[] } | null} network
 * @property {string | null} pendingInvite
 * @property {boolean} autoJoinAttempted
 * @property {{ characterId: number, name: string } | null} pendingTarget
 * @property {boolean} createAttempted
 * @property {string} inviteFeedback
 * @property {((battleId: string) => void) | null} [onBattle]
 */

/**
 * @typedef {object} LobbyUi
 * @property {HTMLElement} connection
 * @property {HTMLElement} connectionLabel
 * @property {HTMLElement} errorEl
 * @property {HTMLElement} content
 */

/**
 * @typedef {object} LobbyOptions
 * @property {{ name?: string }} [character]
 * @property {(character: any) => void} [onCharacterUpdated]
 * @property {(battleId: string) => void} [onBattle]
 * @property {string | null} [inviteId]
 * @property {{ characterId: number, name: string } | null} [inviteTarget]
 */

const KNOWN_ERRORS = new Set([
  'not_found',
  'full',
  'already_in_lobby',
  'not_host',
  'invalid',
  'no_character',
  'battle_already_active',
  'need_players',
  'battle_failed',
  'not_in_lobby',
  'invalid_target',
  'target_offline',
  'target_in_lobby',
  'lobby_closed',
]);

/** @type {LobbyState | null} */
let state = null;
/** @type {LobbyUi | null} */
let ui = null;
/** @type {(() => void)[]} */
let unsubscribers = [];

/**
 * @param {string} characterName
 * @returns {LobbyState}
 */
function createState(characterName) {
  return {
    characterName,
    lobby: null,
    playerId: null,
    list: [],
    error: '',
    showCreate: false,
    joiningId: null,
    // Reconnect never restores membership (the server drops it on close), so
    // the second successful open resets the lobby view and refetches the list.
    hadOnline: false,
    network: null,
    pendingInvite: null,
    autoJoinAttempted: false,
    pendingTarget: null,
    createAttempted: false,
    inviteFeedback: '',
  };
}

function resetLobby() {
  if (!state) return;
  state.lobby = null;
  state.playerId = null;
  state.joiningId = null;
  state.showCreate = false;
  state.error = '';
  state.pendingInvite = null;
  state.pendingTarget = null;
  state.createAttempted = false;
  state.inviteFeedback = '';
}

// The WS `lobby:list` event carries full LobbyView objects while GET /api/lobby
// returns summaries; the list renderer consumes one shape.
/**
 * @param {any} entry
 * @returns {LobbySummary}
 */
function toSummary(entry) {
  if (Array.isArray(entry.players)) {
    const host = entry.players.find(
      (/** @type {any} */ player) => player.isHost,
    );
    return {
      id: entry.id,
      hostName: host?.name ?? '',
      playersCount: entry.players.length,
      maxPlayers: entry.maxPlayers,
      mode: entry.mode,
      status: entry.status,
      createdAt: entry.createdAt,
    };
  }
  return entry;
}

/**
 * @param {string} mode
 * @returns {string}
 */
function modeLabel(mode) {
  return t(`ui.lobby.create.mode.${mode}`);
}

/**
 * @param {string} status
 * @returns {string}
 */
function statusLabel(status) {
  return t(`ui.lobby.status.${status}`);
}

/**
 * @param {HTMLElement} root
 * @returns {LobbyUi}
 */
function buildShell(root) {
  const wrap = document.createElement('div');
  wrap.className = 'lobby-screen';

  const head = document.createElement('div');
  head.className = 'lobby-head';

  const heading = document.createElement('div');
  heading.className = 'lobby-heading';
  const titleArt = spriteIcon(
    ['/assets/icons/ui/compact/lobby_header.png', '/assets/icons/ui/nav_lobby.png'],
    '👥',
    'lobby-title-art',
  );
  titleArt.title = t('ui.lobby.title');
  const headingText = document.createElement('div');
  headingText.className = 'lobby-heading-text';
  const title = document.createElement('h2');
  title.className = 'lobby-title';
  title.textContent = t('ui.lobby.title');
  const subtitle = document.createElement('p');
  subtitle.className = 'lobby-subtitle';
  subtitle.textContent = t('ui.lobby.subtitle');
  subtitle.title = t('ui.lobby.subtitle');
  headingText.append(title, subtitle);
  heading.append(titleArt, headingText);

  const connection = document.createElement('span');
  connection.className = 'lobby-connection offline';
  connection.title = t('ui.lobby.hint.connection');
  const dot = document.createElement('span');
  dot.className = 'lobby-connection-dot';
  const connectionLabel = document.createElement('span');
  connectionLabel.className = 'lobby-connection-label';
  connection.append(dot, connectionLabel);

  head.append(heading, connection);

  const errorEl = document.createElement('p');
  errorEl.className = 'lobby-error';

  const content = document.createElement('div');
  content.className = 'lobby-content';

  wrap.append(head, errorEl, content);
  root.replaceChildren(wrap);
  return { connection, connectionLabel, errorEl, content };
}

/**
 * @param {string} labelText
 * @param {HTMLElement} control
 * @returns {HTMLLabelElement}
 */
function field(labelText, control) {
  const label = document.createElement('label');
  label.className = 'lobby-field';
  const span = document.createElement('span');
  span.className = 'lobby-field-label';
  span.textContent = labelText;
  label.append(span, control);
  return label;
}

/**
 * @param {string} submitText
 * @param {() => void} onCancel
 * @returns {HTMLElement}
 */
function formActions(submitText, onCancel) {
  const actions = document.createElement('div');
  actions.className = 'lobby-actions';
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'btn';
  submit.textContent = submitText;
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'btn btn-secondary';
  cancel.textContent = t('ui.lobby.button.cancel');
  cancel.addEventListener('click', onCancel);
  actions.append(submit, cancel);
  return actions;
}

/** @returns {HTMLInputElement} */
function buildNameInput() {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'lobby-input lobby-name-input';
  input.maxLength = 32;
  input.required = true;
  input.value = state?.characterName ?? '';
  return input;
}

/**
 * @param {string} value
 * @returns {string | null}
 */
function validName(value) {
  const name = value.trim();
  return name.length >= 1 && name.length <= 32 ? name : null;
}

/**
 * Accepts a full invite URL (?lobby=<id>) or a raw lobby id / short code.
 * @param {unknown} value
 * @returns {string}
 */
export function inviteRefFromInput(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      const id = url.searchParams.get('lobby');
      if (id && id.trim()) return id.trim();
    } catch {
      // Not a valid URL: treat the text as a raw code below.
    }
  }
  return raw.replace(/\s+/g, '');
}

/**
 * @param {string} id
 * @returns {string}
 */
export function inviteCodeOf(id) {
  return String(id ?? '').slice(0, 8).toUpperCase();
}

/**
 * @param {string} lobbyId
 * @param {{ lanEnabled: boolean, urls: string[] } | null} network
 * @returns {string}
 */
export function inviteLinkFor(lobbyId, network) {
  const base =
    network?.lanEnabled && Array.isArray(network.urls) && network.urls.length > 0
      ? network.urls[0]
      : '';
  if (!base) return '';
  return `${base.replace(/\/$/, '')}/?lobby=${encodeURIComponent(lobbyId)}`;
}

/**
 * @param {string} text
 * @returns {Promise<boolean>}
 */
async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission denied or insecure context: fall back to execCommand.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function clearInviteFromUrl() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('lobby')) return;
    url.searchParams.delete('lobby');
    window.history.replaceState(window.history.state, '', url);
  } catch {
    // History may be unavailable in tests or sandboxed frames.
  }
}

/** @returns {HTMLFormElement} */
function buildCreateForm() {
  const st = state;
  if (!st) return document.createElement('form');
  const form = document.createElement('form');
  form.className = 'lobby-create-form';

  const nameInput = buildNameInput();

  const maxSelect = document.createElement('select');
  maxSelect.className = 'lobby-input lobby-max-select';
  for (const value of [1, 2, 3, 4, 5]) {
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = String(value);
    if (value === 5) option.selected = true;
    maxSelect.append(option);
  }

  const modeSelect = document.createElement('select');
  modeSelect.className = 'lobby-input lobby-mode-select';
  for (const mode of ['coop', 'pvp']) {
    const option = document.createElement('option');
    option.value = mode;
    option.textContent = modeLabel(mode);
    modeSelect.append(option);
  }

  form.append(
    field(t('ui.lobby.create.name'), nameInput),
    field(t('ui.lobby.create.max_players'), maxSelect),
    field(t('ui.lobby.create.mode'), modeSelect),
    formActions(t('ui.lobby.button.create'), () => {
      st.showCreate = false;
      st.error = '';
      paint();
    }),
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = validName(nameInput.value);
    const maxPlayers = Number(maxSelect.value);
    if (!name || ![1, 2, 3, 4, 5].includes(maxPlayers)) {
      st.error = t('ui.lobby.error.invalid');
      paint();
      return;
    }
    if (!sendMessage({ type: 'lobby:create', name, maxPlayers, mode: modeSelect.value })) {
      st.error = t('ui.lobby.error.connection_lost');
      paint();
      return;
    }
    st.error = '';
    st.showCreate = false;
    paint();
  });

  return form;
}

/**
 * @param {LobbySummary} entry
 * @returns {HTMLFormElement}
 */
function buildJoinForm(entry) {
  const st = state;
  if (!st) return document.createElement('form');
  const form = document.createElement('form');
  form.className = 'lobby-create-form lobby-join-form';

  const target = document.createElement('p');
  target.className = 'lobby-join-target';
  target.textContent = entry.hostName;

  const nameInput = buildNameInput();

  form.append(
    target,
    field(t('ui.lobby.join.name'), nameInput),
    formActions(t('ui.lobby.button.join'), () => {
      st.joiningId = null;
      st.error = '';
      paint();
    }),
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = validName(nameInput.value);
    if (!name) {
      st.error = t('ui.lobby.error.invalid');
      paint();
      return;
    }
    if (!sendMessage({ type: 'lobby:join', lobbyId: entry.id, name })) {
      st.error = t('ui.lobby.error.connection_lost');
      paint();
      return;
    }
    st.error = '';
    paint();
  });

  return form;
}

/**
 * Join form on the lobby list: paste an invite link or the short room code.
 * @param {LobbyState} st
 * @param {boolean} online
 * @returns {HTMLFormElement}
 */
function buildInviteJoin(st, online) {
  const form = document.createElement('form');
  form.className = 'lobby-create-form lobby-invite-join';
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'lobby-input lobby-invite-input';
  input.placeholder = t('ui.lobby.invite.placeholder');
  input.title = t('ui.lobby.invite.placeholder');
  input.setAttribute('aria-label', t('ui.lobby.invite.join_label'));
  const joinBtn = document.createElement('button');
  joinBtn.type = 'submit';
  joinBtn.className = 'btn lobby-invite-join-btn';
  joinBtn.textContent = t('ui.lobby.button.join');
  joinBtn.title = t('ui.lobby.invite.join_hint');
  joinBtn.disabled = !online;
  form.append(field(t('ui.lobby.invite.join_label'), input), joinBtn);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const lobbyRef = inviteRefFromInput(input.value);
    if (!lobbyRef) {
      st.error = t('ui.lobby.error.invalid');
      paint();
      return;
    }
    const name = validName(st.characterName);
    if (!name) {
      st.error = t('ui.lobby.error.invalid');
      paint();
      return;
    }
    if (!sendMessage({ type: 'lobby:join', lobbyId: lobbyRef, name })) {
      st.error = t('ui.lobby.error.connection_lost');
      paint();
      return;
    }
    st.error = '';
    paint();
  });
  return form;
}

/**
 * Invite block inside the waiting room: short code + LAN link + copy buttons.
 * @param {LobbyRoom} lobby
 * @returns {HTMLElement}
 */
function buildInviteBox(lobby) {
  const st = state;
  const box = document.createElement('div');
  box.className = 'lobby-invite';
  if (!st) return box;

  const title = document.createElement('p');
  title.className = 'lobby-invite-title';
  title.textContent = t('ui.lobby.invite.title');

  const status = document.createElement('span');
  status.className = 'lobby-invite-status';
  status.setAttribute('role', 'status');
  /** @param {boolean} ok */
  const showStatus = (ok) => {
    status.textContent = t(ok ? 'ui.lobby.invite.copied' : 'ui.lobby.invite.copy_failed');
  };

  const codeRow = document.createElement('div');
  codeRow.className = 'lobby-invite-row';
  const codeLabel = document.createElement('span');
  codeLabel.className = 'lobby-invite-label';
  codeLabel.textContent = t('ui.lobby.invite.code');
  const code = document.createElement('code');
  code.className = 'lobby-invite-code-value';
  code.textContent = inviteCodeOf(lobby.id);
  code.title = t('ui.lobby.invite.code_hint');
  const codeBtn = document.createElement('button');
  codeBtn.type = 'button';
  codeBtn.className = 'btn btn-secondary lobby-invite-copy-code';
  codeBtn.textContent = t('ui.lobby.invite.copy_code');
  codeBtn.addEventListener('click', () => {
    void copyToClipboard(inviteCodeOf(lobby.id)).then(showStatus);
  });
  codeRow.append(codeLabel, code, codeBtn);
  box.append(title, codeRow);

  const link = inviteLinkFor(lobby.id, st.network);
  if (link) {
    const linkRow = document.createElement('div');
    linkRow.className = 'lobby-invite-row';
    const linkInput = document.createElement('input');
    linkInput.type = 'text';
    linkInput.readOnly = true;
    linkInput.className = 'lobby-input lobby-invite-link';
    linkInput.value = link;
    linkInput.title = link;
    linkInput.setAttribute('aria-label', t('ui.lobby.invite.link'));
    linkInput.addEventListener('focus', () => linkInput.select());
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn lobby-invite-copy-link';
    copyBtn.textContent = t('ui.lobby.invite.copy_link');
    copyBtn.addEventListener('click', () => {
      void copyToClipboard(link).then(showStatus);
    });
    linkRow.append(linkInput, copyBtn);
    box.append(linkRow, status);
  } else {
    const warning = document.createElement('p');
    warning.className = 'lobby-invite-warning';
    warning.textContent = t('ui.lobby.invite.lan_disabled');
    box.append(warning, status);
  }
  if (st.inviteFeedback) {
    const feedback = document.createElement('p');
    feedback.className = 'lobby-invite-feedback';
    feedback.textContent = st.inviteFeedback;
    box.append(feedback);
  }
  return box;
}

/**
 * @param {LobbySummary} entry
 * @param {boolean} online
 * @returns {HTMLElement}
 */
function buildCard(entry, online) {
  const st = state;
  const card = document.createElement('div');
  if (!st) return card;
  const own = st.characterName && entry.hostName === st.characterName;
  card.className = `lobby-card${own ? ' host' : ''}`;
  card.title = t('ui.lobby.hint.room');

  const head = document.createElement('div');
  head.className = 'lobby-card-head';
  const hostName = document.createElement('span');
  hostName.className = 'lobby-card-host';
  hostName.textContent = entry.hostName;
  const mode = document.createElement('span');
  mode.className = 'lobby-card-mode';
  mode.textContent = modeLabel(entry.mode);
  mode.title = t('ui.lobby.hint.mode');
  head.append(hostName, mode);

  const meta = document.createElement('p');
  meta.className = 'lobby-card-meta';
  meta.textContent = `${entry.playersCount}/${entry.maxPlayers} · ${statusLabel(entry.status)}`;

  const joinBtn = document.createElement('button');
  joinBtn.type = 'button';
  joinBtn.className = 'btn btn-secondary lobby-card-join';
  joinBtn.textContent = t('ui.lobby.button.join');
  joinBtn.title = t('ui.lobby.button.join');
  joinBtn.disabled = !online;
  joinBtn.addEventListener('click', () => {
    st.joiningId = entry.id;
    st.showCreate = false;
    st.error = '';
    paint();
  });

  card.append(head, meta, joinBtn);
  return card;
}

/**
 * @param {HTMLElement} parent
 * @param {boolean} online
 */
function renderLobbyList(parent, online) {
  const st = state;
  if (!st) return;
  const toolbar = document.createElement('div');
  toolbar.className = 'screen-buttons lobby-toolbar';

  const createBtn = document.createElement('button');
  createBtn.type = 'button';
  createBtn.className = 'btn lobby-create-btn';
  createBtn.title = t('ui.lobby.hint.create');
  const plus = document.createElement('span');
  plus.className = 'lobby-btn-icon lobby-btn-plus';
  plus.textContent = '+';
  createBtn.append(plus, document.createTextNode(t('ui.lobby.button.create')));
  createBtn.disabled = !online;
  createBtn.addEventListener('click', () => {
    st.showCreate = !st.showCreate;
    st.joiningId = null;
    st.error = '';
    paint();
  });

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'btn btn-secondary lobby-refresh-btn';
  refreshBtn.title = t('ui.lobby.hint.refresh');
  refreshBtn.append(
    spriteIcon(['/assets/icons/ui/action_refresh.png'], '↻', 'lobby-btn-icon'),
    document.createTextNode(t('ui.lobby.button.refresh')),
  );
  refreshBtn.disabled = !online;
  refreshBtn.addEventListener('click', () => {
    st.error = '';
    if (!sendMessage({ type: 'lobby:list' })) fetchList();
  });

  toolbar.append(createBtn, refreshBtn);
  parent.append(toolbar, buildInviteJoin(st, online));

  if (st.showCreate) parent.append(buildCreateForm());

  const list = document.createElement('div');
  list.className = 'lobby-list';
  for (const entry of st.list) list.append(buildCard(entry, online));

  if (st.list.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'lobby-empty';
    empty.textContent = t('ui.lobby.empty');
    parent.append(list, empty);
  } else {
    parent.append(list);
  }

  if (st.joiningId) {
    const entry = st.list.find((item) => item.id === st.joiningId);
    if (entry) parent.append(buildJoinForm(entry));
  }
}

/**
 * @param {HTMLElement} parent
 * @param {boolean} online
 */
function renderRoom(parent, online) {
  const st = state;
  const lobby = st?.lobby;
  if (!st || !lobby) return;
  const room = document.createElement('div');
  room.className = 'lobby-room';

  const host = lobby.players.find((player) => player.isHost);
  const info = document.createElement('div');
  info.className = 'lobby-room-info';
  const title = document.createElement('h3');
  title.className = 'lobby-room-title';
  title.textContent = host?.name ?? '';
  const id = document.createElement('p');
  id.className = 'lobby-room-id';
  id.textContent = lobby.id;
  id.title = `${t('ui.lobby.session.id')}: ${lobby.id}`;
  const meta = document.createElement('p');
  meta.className = 'lobby-room-meta';
  meta.title = t('ui.lobby.hint.mode');
  meta.textContent = `${modeLabel(lobby.mode)} · ${statusLabel(lobby.status)} · ${lobby.players.length}/${lobby.maxPlayers}`;
  info.append(title, id, meta);

  const players = document.createElement('div');
  players.className = 'lobby-players';
  const playersTitle = document.createElement('p');
  playersTitle.className = 'lobby-players-title';
  playersTitle.textContent = t('ui.lobby.players');
  players.append(playersTitle);

  for (const player of lobby.players) {
    const row = document.createElement('div');
    row.className = `lobby-player${player.ready ? ' ready' : ''}${player.isHost ? ' host' : ''}`;
    if (player.isHost) {
      const crown = document.createElement('span');
      crown.className = 'lobby-player-crown';
      crown.textContent = '👑';
      crown.title = t('ui.lobby.player.host');
      row.append(crown);
    }
    const name = document.createElement('span');
    name.className = 'lobby-player-name';
    name.textContent = player.name;
    const ready = document.createElement('span');
    ready.className = 'lobby-player-ready';
    ready.title = t('ui.lobby.hint.ready');
    ready.textContent = `${player.ready ? '✅' : '❌'} ${t(
      player.ready ? 'ui.lobby.player.ready' : 'ui.lobby.player.not_ready',
    )}`;
    row.append(name, ready);
    players.append(row);
  }

  const actions = document.createElement('div');
  actions.className = 'lobby-actions';
  const me = lobby.players.find((player) => player.playerId === st.playerId);

  const readyBtn = document.createElement('button');
  readyBtn.type = 'button';
  readyBtn.className = 'btn';
  readyBtn.textContent = t(
    me?.ready ? 'ui.lobby.button.not_ready' : 'ui.lobby.button.ready',
  );
  readyBtn.disabled = !online;
  readyBtn.addEventListener('click', () => {
    if (!sendMessage({ type: 'lobby:ready', ready: !me?.ready })) {
      st.error = t('ui.lobby.error.connection_lost');
      paint();
    }
  });

  const leaveBtn = document.createElement('button');
  leaveBtn.type = 'button';
  leaveBtn.className = 'btn btn-secondary';
  leaveBtn.textContent = t('ui.lobby.button.leave');
  leaveBtn.disabled = !online;
  leaveBtn.addEventListener('click', () => {
    if (!sendMessage({ type: 'lobby:leave' })) {
      st.error = t('ui.lobby.error.connection_lost');
      paint();
    }
  });

  if (!lobby.session) actions.append(readyBtn);
  actions.append(leaveBtn);

  if (
    me?.isHost &&
    lobby.status === 'waiting' &&
    lobby.players.length > 0 &&
    lobby.players.every((player) => player.ready)
  ) {
    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'btn lobby-start-btn';
    startBtn.textContent = t('ui.lobby.button.start');
    startBtn.disabled = !online;
    startBtn.addEventListener('click', () => {
      if (!sendMessage({ type: 'lobby:start' })) {
        st.error = t('ui.lobby.error.connection_lost');
        paint();
      }
    });
    actions.append(startBtn);
  }

  if (lobby.session) actions.querySelector('.lobby-start-btn')?.remove();

  if (lobby.session && me?.isHost) {
    const battleBtn = document.createElement('button');
    battleBtn.type = 'button';
    battleBtn.className = 'btn lobby-battle-btn';
    battleBtn.textContent = t('ui.lobby.button.battle');
    battleBtn.title = t(
      lobby.mode === 'pvp'
        ? 'ui.lobby.hint.battle_pvp'
        : 'ui.lobby.hint.battle_coop',
    );
    battleBtn.disabled = !online;
    battleBtn.addEventListener('click', () => {
      if (!sendMessage({ type: 'lobby:battle:start' })) {
        st.error = t('ui.lobby.error.connection_lost');
        paint();
      }
    });
    actions.append(battleBtn);
  }

  if (lobby.session) room.append(renderSession(lobby.session));
  room.append(info, players, actions);
  if (lobby.status === 'waiting') room.append(buildInviteBox(lobby));
  parent.append(room);
}

/**
 * @param {LobbySessionView} session
 * @returns {HTMLElement}
 */
function renderSession(session) {
  const box = document.createElement('div');
  box.className = 'lobby-session';
  const lobbyRef = state?.lobby;
  if (lobbyRef?.mode === 'pvp') {
    const split = document.createElement('p');
    split.className = 'lobby-session-pvp';
    split.textContent = t('ui.lobby.session.pvp_split');
    box.append(split);
  }

  const title = document.createElement('h3');
  title.className = 'lobby-session-title';
  title.textContent = t('ui.lobby.session.title');

  const id = document.createElement('p');
  id.className = 'lobby-session-id';
  id.textContent = `${t('ui.lobby.session.id')}: ${session.id}`;

  const started = document.createElement('p');
  started.className = 'lobby-session-started';
  started.textContent = t('ui.lobby.session.started');

  const eventTitle = document.createElement('p');
  eventTitle.className = 'lobby-session-event-label';
  eventTitle.textContent = t('ui.lobby.session.event');

  const event = session.event;
  const eventBox = document.createElement('div');
  eventBox.className = `lobby-session-event ${event ? `tone-${event.tone}` : 'empty'}`;
  if (event) {
    const name = document.createElement('strong');
    name.textContent = t(event.nameKey);
    const desc = document.createElement('span');
    desc.textContent = t(event.descriptionKey ?? '');
    eventBox.append(name, desc);
    if (event.mineBoss) {
      const alert = document.createElement('span');
      alert.className = 'lobby-session-mine-boss';
      alert.textContent = t('ui.lobby.session.mine_boss', {
        mine: t(event.mineBoss.dungeonNameKey),
      });
      eventBox.append(alert);
    }
  } else {
    eventBox.textContent = t('ui.lobby.session.event_none');
  }

  const roster = document.createElement('p');
  roster.className = 'lobby-session-roster';
  roster.textContent = `${t('ui.lobby.session.players')}: ${session.players
    .map((player) => `${player.name}${player.isHost ? ' 👑' : ''}`)
    .join(' · ')}`;

  box.append(title, id, started, eventTitle, eventBox, roster);

  if (session.history.length > 1) {
    const historyTitle = document.createElement('p');
    historyTitle.className = 'lobby-session-event-label';
    historyTitle.textContent = t('ui.lobby.session.history');
    const history = document.createElement('p');
    history.className = 'lobby-session-history';
    history.textContent = session.history
      .slice(1, 4)
      .map((entry) => t(entry.nameKey))
      .join(' · ');
    box.append(historyTitle, history);
  }

  return box;
}

function paint() {
  const uiRef = ui;
  const st = state;
  if (!uiRef || !st) return;
  const status = getStatus();

  uiRef.connection.className = `lobby-connection ${status.online ? 'online' : 'offline'}`;
  uiRef.connectionLabel.textContent = t(
    status.online ? 'ui.lobby.connection.online' : 'ui.lobby.connection.offline',
  );

  uiRef.errorEl.replaceChildren();
  if (status.state === 'lost') {
    uiRef.errorEl.append(document.createTextNode(t('ui.lobby.error.connection_lost')));
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn-secondary lobby-reconnect-btn';
    retry.textContent = t('ui.lobby.error.reconnect');
    retry.addEventListener('click', () => {
      st.error = '';
      if (st.lobby) resetLobby();
      reconnectLobby();
    });
    uiRef.errorEl.append(document.createTextNode(' '), retry);
  } else if (st.error) {
    uiRef.errorEl.textContent = st.error;
  }

  uiRef.content.replaceChildren();
  if (st.lobby) renderRoom(uiRef.content, status.online);
  else renderLobbyList(uiRef.content, status.online);
}

async function fetchList() {
  const { status, data } = await getLobbies();
  if (!state) return;
  if (status === 200 && data) {
    state.list = (data.lobbies ?? []).map(toSummary);
  } else {
    state.error = t('ui.error.data');
  }
  paint();
}

async function fetchNetwork() {
  const { status, data } = await getLobbyNetwork();
  if (!state) return;
  if (status === 200 && data) state.network = data;
  paint();
}

/** @param {unknown} code @returns {string} */
function lobbyErrorText(code) {
  return typeof code === 'string' && KNOWN_ERRORS.has(code)
    ? t(`ui.lobby.error.${code}`)
    : t('ui.error.data');
}

function tryAutoJoin() {
  const st = state;
  if (!st || st.lobby || st.autoJoinAttempted || !st.pendingInvite) return;
  if (!getStatus().online) return;
  st.autoJoinAttempted = true;
  const lobbyRef = inviteRefFromInput(st.pendingInvite);
  const name = validName(st.characterName);
  if (!lobbyRef || !name) return;
  if (sendMessage({ type: 'lobby:join', lobbyId: lobbyRef, name })) {
    st.error = '';
  }
}

/** Right-click invite from "Players nearby": open a room first, then invite. */
function tryCreateForTarget() {
  const st = state;
  if (!st || st.lobby || !st.pendingTarget || st.createAttempted) return;
  if (!getStatus().online) return;
  const name = validName(st.characterName);
  if (!name) return;
  st.createAttempted = true;
  if (sendMessage({ type: 'lobby:create', name, maxPlayers: 5, mode: 'coop' })) {
    st.error = '';
  }
}

async function sendPendingTargetInvite() {
  const st = state;
  const target = st?.pendingTarget ?? null;
  if (!st || !target) return;
  st.pendingTarget = null;
  const res = await inviteLobbyPlayer(target.characterId).catch(() => ({
    status: 0,
    data: null,
  }));
  if (!state) return;
  if (res.status === 200) {
    st.inviteFeedback = t('ui.lobby.invite.sent', {
      name: target.name || t('ui.location.players.lan'),
    });
  } else {
    st.inviteFeedback = lobbyErrorText(res.data?.error);
  }
  paint();
}

/** @param {any} event */
function handleEvent(event) {
  if (!state || !event) return;
  switch (event.type) {
    case 'lobby:created':
      if (!event.lobby) return;
      state.lobby = event.lobby;
      state.playerId = event.lobby.hostPlayerId;
      state.showCreate = false;
      state.error = '';
      state.pendingInvite = null;
      clearInviteFromUrl();
      void sendPendingTargetInvite();
      break;
    case 'lobby:joined':
      if (!event.lobby) return;
      state.lobby = event.lobby;
      state.playerId = event.playerId ?? null;
      state.joiningId = null;
      state.error = '';
      state.pendingInvite = null;
      clearInviteFromUrl();
      break;
    case 'lobby:update':
      // Only the room we belong to; other rooms are not broadcast to us.
      if (!event.lobby || !state.lobby || event.lobby.id !== state.lobby.id) return;
      state.lobby = event.lobby;
      break;
    case 'lobby:started':
      if (!event.lobby) return;
      state.lobby = event.lobby;
      state.error = '';
      break;
    case 'lobby:event':
      if (!state.lobby || event.lobbyId !== state.lobby.id) return;
      state.lobby = { ...state.lobby, session: event.session };
      break;
    case 'lobby:battle':
      if (!event.battleId) return;
      if (state.onBattle) state.onBattle(event.battleId);
      return;
    case 'lobby:left':
      resetLobby();
      fetchList();
      break;
    case 'lobby:list':
      state.list = (event.lobbies ?? []).map(toSummary);
      break;
    default:
      // pong and unknown events do not change the screen.
      return;
  }
  paint();
}

/** @param {any} payload */
function handleError(payload) {
  if (!state) return;
  const code = payload?.error;
  state.pendingInvite = null;
  state.pendingTarget = null;
  state.error = lobbyErrorText(code);
  paint();
}

/** @param {any} status */
function handleStatus(status) {
  if (!state) return;
  if (status.online) {
    if (state.hadOnline) {
      // Reconnect: the server issued a new playerId and dropped membership.
      resetLobby();
      state.list = [];
      fetchList();
      fetchNetwork();
    } else {
      state.hadOnline = true;
      fetchList();
      fetchNetwork();
    }
    tryAutoJoin();
    tryCreateForTarget();
  }
  paint();
}

/** True when this client is currently inside an open lobby room. */
export function hasLobbyRoom() {
  return Boolean(state?.lobby);
}

function subscribe() {
  if (unsubscribers.length > 0) return;
  unsubscribers = [
    onEvent(handleEvent),
    onError(handleError),
    onStatus(handleStatus),
  ];
}

/**
 * options: { character, onBack(), onCharacterUpdated(character) }
 * @param {HTMLElement} root
 * @param {LobbyOptions} [options]
 */
export function renderLobby(root, options = {}) {
  const characterName = options.character?.name ?? '';
  if (!state) state = createState(characterName);
  state.characterName = characterName;
  state.onBattle = options.onBattle ?? null;
  const inviteId = inviteRefFromInput(options.inviteId ?? '');
  if (inviteId) {
    state.pendingInvite = inviteId;
    state.autoJoinAttempted = false;
  }
  if (options.inviteTarget) {
    state.pendingTarget = options.inviteTarget;
    state.createAttempted = false;
  }

  ui = buildShell(root);
  subscribe();
  connectLobby();
  paint();
  tryAutoJoin();
  tryCreateForTarget();
}

/** Closes the socket and forgets the screen state (called when leaving). */
export function disposeLobbyScreen() {
  for (const off of unsubscribers) off();
  unsubscribers = [];
  disconnectLobby();
  state = null;
  ui = null;
}
