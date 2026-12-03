// v0.3-LANa1b: LAN lobby screen. Create/join/list/ready/leave plus the
// connection indicator and the manual reconnect affordance. The server owns all
// lobby state (LANa1a); this module only renders LobbyView payloads.

import { getLobbies } from '../api.js';
import { t } from '../i18n.js';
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

const KNOWN_ERRORS = new Set([
  'not_found',
  'full',
  'already_in_lobby',
  'not_host',
  'invalid',
]);

let state = null;
let ui = null;
let unsubscribers = [];
let screenOptions = {};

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
  };
}

function resetLobby() {
  if (!state) return;
  state.lobby = null;
  state.playerId = null;
  state.joiningId = null;
  state.showCreate = false;
  state.error = '';
}

// The WS `lobby:list` event carries full LobbyView objects while GET /api/lobby
// returns summaries; the list renderer consumes one shape.
function toSummary(entry) {
  if (Array.isArray(entry.players)) {
    const host = entry.players.find((player) => player.isHost);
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

function modeLabel(mode) {
  return t(`ui.lobby.create.mode.${mode}`);
}

function statusLabel(status) {
  return t(`ui.lobby.status.${status}`);
}

function buildShell(root) {
  const wrap = document.createElement('div');
  wrap.className = 'lobby-screen';

  const head = document.createElement('div');
  head.className = 'lobby-head';

  const title = document.createElement('h2');
  title.className = 'lobby-title';
  title.textContent = t('ui.lobby.title');

  const connection = document.createElement('span');
  connection.className = 'lobby-connection offline';
  const dot = document.createElement('span');
  dot.className = 'lobby-connection-dot';
  const connectionLabel = document.createElement('span');
  connectionLabel.className = 'lobby-connection-label';
  connection.append(dot, connectionLabel);

  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'btn btn-secondary';
  backBtn.textContent = t('ui.lobby.button.back');
  backBtn.addEventListener('click', () => screenOptions.onBack?.());
  buttons.append(backBtn);

  head.append(title, connection, buttons);

  const errorEl = document.createElement('p');
  errorEl.className = 'lobby-error';

  const content = document.createElement('div');
  content.className = 'lobby-content';

  wrap.append(head, errorEl, content);
  root.replaceChildren(wrap);
  return { connection, connectionLabel, errorEl, content };
}

function field(labelText, control) {
  const label = document.createElement('label');
  label.className = 'lobby-field';
  const span = document.createElement('span');
  span.className = 'lobby-field-label';
  span.textContent = labelText;
  label.append(span, control);
  return label;
}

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

function buildNameInput() {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'lobby-input lobby-name-input';
  input.maxLength = 32;
  input.required = true;
  input.value = state.characterName ?? '';
  return input;
}

function validName(value) {
  const name = value.trim();
  return name.length >= 1 && name.length <= 32 ? name : null;
}

function buildCreateForm() {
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
      state.showCreate = false;
      state.error = '';
      paint();
    }),
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = validName(nameInput.value);
    const maxPlayers = Number(maxSelect.value);
    if (!name || ![1, 2, 3, 4, 5].includes(maxPlayers)) {
      state.error = t('ui.lobby.error.invalid');
      paint();
      return;
    }
    if (!sendMessage({ type: 'lobby:create', name, maxPlayers, mode: modeSelect.value })) {
      state.error = t('ui.lobby.error.connection_lost');
      paint();
      return;
    }
    state.error = '';
    state.showCreate = false;
    paint();
  });

  return form;
}

function buildJoinForm(entry) {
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
      state.joiningId = null;
      state.error = '';
      paint();
    }),
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = validName(nameInput.value);
    if (!name) {
      state.error = t('ui.lobby.error.invalid');
      paint();
      return;
    }
    if (!sendMessage({ type: 'lobby:join', lobbyId: entry.id, name })) {
      state.error = t('ui.lobby.error.connection_lost');
      paint();
      return;
    }
    state.error = '';
    paint();
  });

  return form;
}

function buildCard(entry, online) {
  const card = document.createElement('div');
  const own = state.characterName && entry.hostName === state.characterName;
  card.className = `lobby-card${own ? ' host' : ''}`;

  const head = document.createElement('div');
  head.className = 'lobby-card-head';
  const hostName = document.createElement('span');
  hostName.className = 'lobby-card-host';
  hostName.textContent = entry.hostName;
  const mode = document.createElement('span');
  mode.className = 'lobby-card-mode';
  mode.textContent = modeLabel(entry.mode);
  head.append(hostName, mode);

  const meta = document.createElement('p');
  meta.className = 'lobby-card-meta';
  meta.textContent = `${entry.playersCount}/${entry.maxPlayers} · ${statusLabel(entry.status)}`;

  const joinBtn = document.createElement('button');
  joinBtn.type = 'button';
  joinBtn.className = 'btn btn-secondary lobby-card-join';
  joinBtn.textContent = t('ui.lobby.button.join');
  joinBtn.disabled = !online;
  joinBtn.addEventListener('click', () => {
    state.joiningId = entry.id;
    state.showCreate = false;
    state.error = '';
    paint();
  });

  card.append(head, meta, joinBtn);
  return card;
}

function renderLobbyList(parent, online) {
  const toolbar = document.createElement('div');
  toolbar.className = 'screen-buttons lobby-toolbar';

  const createBtn = document.createElement('button');
  createBtn.type = 'button';
  createBtn.className = 'btn';
  createBtn.textContent = t('ui.lobby.button.create');
  createBtn.disabled = !online;
  createBtn.addEventListener('click', () => {
    state.showCreate = !state.showCreate;
    state.joiningId = null;
    state.error = '';
    paint();
  });

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'btn btn-secondary';
  refreshBtn.textContent = t('ui.lobby.button.refresh');
  refreshBtn.disabled = !online;
  refreshBtn.addEventListener('click', () => {
    state.error = '';
    if (!sendMessage({ type: 'lobby:list' })) fetchList();
  });

  toolbar.append(createBtn, refreshBtn);
  parent.append(toolbar);

  if (state.showCreate) parent.append(buildCreateForm());

  const list = document.createElement('div');
  list.className = 'lobby-list';
  for (const entry of state.list) list.append(buildCard(entry, online));

  if (state.list.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'lobby-empty';
    empty.textContent = t('ui.lobby.empty');
    parent.append(list, empty);
  } else {
    parent.append(list);
  }

  if (state.joiningId) {
    const entry = state.list.find((item) => item.id === state.joiningId);
    if (entry) parent.append(buildJoinForm(entry));
  }
}

function renderRoom(parent, online) {
  const lobby = state.lobby;
  const room = document.createElement('div');
  room.className = 'lobby-room';

  const host = lobby.players.find((player) => player.isHost);
  const info = document.createElement('div');
  info.className = 'panel lobby-room-info';
  const title = document.createElement('h3');
  title.className = 'lobby-room-title';
  title.textContent = host?.name ?? '';
  const id = document.createElement('p');
  id.className = 'lobby-room-id';
  id.textContent = lobby.id;
  const meta = document.createElement('p');
  meta.className = 'lobby-room-meta';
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
    ready.textContent = `${player.ready ? '✅' : '❌'} ${t(
      player.ready ? 'ui.lobby.player.ready' : 'ui.lobby.player.not_ready',
    )}`;
    row.append(name, ready);
    players.append(row);
  }

  const actions = document.createElement('div');
  actions.className = 'lobby-actions';
  const me = lobby.players.find((player) => player.playerId === state.playerId);

  const readyBtn = document.createElement('button');
  readyBtn.type = 'button';
  readyBtn.className = 'btn';
  readyBtn.textContent = t(
    me?.ready ? 'ui.lobby.button.not_ready' : 'ui.lobby.button.ready',
  );
  readyBtn.disabled = !online;
  readyBtn.addEventListener('click', () => {
    if (!sendMessage({ type: 'lobby:ready', ready: !me?.ready })) {
      state.error = t('ui.lobby.error.connection_lost');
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
      state.error = t('ui.lobby.error.connection_lost');
      paint();
    }
  });

  if (!lobby.session) actions.append(readyBtn);
  actions.append(leaveBtn);

  if (
    me?.isHost &&
    lobby.status === 'waiting' &&
    lobby.mode === 'coop' &&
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
        state.error = t('ui.lobby.error.connection_lost');
        paint();
      }
    });
    actions.append(startBtn);
  }

  if (lobby.session) actions.querySelector('.lobby-start-btn')?.remove();

  if (lobby.session) room.append(renderSession(lobby.session));
  room.append(info, players, actions);
  parent.append(room);
}

function renderSession(session) {
  const box = document.createElement('div');
  box.className = 'panel lobby-session';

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
    desc.textContent = t(event.descriptionKey);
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
  if (!ui || !state) return;
  const status = getStatus();

  ui.connection.className = `lobby-connection ${status.online ? 'online' : 'offline'}`;
  ui.connectionLabel.textContent = t(
    status.online ? 'ui.lobby.connection.online' : 'ui.lobby.connection.offline',
  );

  ui.errorEl.replaceChildren();
  if (status.state === 'lost') {
    ui.errorEl.append(document.createTextNode(t('ui.lobby.error.connection_lost')));
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn-secondary lobby-reconnect-btn';
    retry.textContent = t('ui.lobby.error.reconnect');
    retry.addEventListener('click', () => {
      state.error = '';
      if (state.lobby) resetLobby();
      reconnectLobby();
    });
    ui.errorEl.append(document.createTextNode(' '), retry);
  } else if (state.error) {
    ui.errorEl.textContent = state.error;
  }

  ui.content.replaceChildren();
  if (state.lobby) renderRoom(ui.content, status.online);
  else renderLobbyList(ui.content, status.online);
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

function handleEvent(event) {
  if (!state || !event) return;
  switch (event.type) {
    case 'lobby:created':
      if (!event.lobby) return;
      state.lobby = event.lobby;
      state.playerId = event.lobby.hostPlayerId;
      state.showCreate = false;
      state.error = '';
      break;
    case 'lobby:joined':
      if (!event.lobby) return;
      state.lobby = event.lobby;
      state.playerId = event.playerId ?? null;
      state.joiningId = null;
      state.error = '';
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

function handleError(payload) {
  if (!state) return;
  const code = payload?.error;
  state.error = KNOWN_ERRORS.has(code)
    ? t(`ui.lobby.error.${code}`)
    : t('ui.error.data');
  paint();
}

function handleStatus(status) {
  if (!state) return;
  if (status.online) {
    if (state.hadOnline) {
      // Reconnect: the server issued a new playerId and dropped membership.
      resetLobby();
      state.list = [];
      fetchList();
    } else {
      state.hadOnline = true;
      fetchList();
    }
  }
  paint();
}

function subscribe() {
  if (unsubscribers.length > 0) return;
  unsubscribers = [
    onEvent(handleEvent),
    onError(handleError),
    onStatus(handleStatus),
  ];
}

// options: { character, onBack(), onCharacterUpdated(character) }
export function renderLobby(root, options = {}) {
  screenOptions = options;
  const characterName = options.character?.name ?? '';
  if (!state) state = createState(characterName);
  state.characterName = characterName;

  ui = buildShell(root);
  subscribe();
  connectLobby();
  paint();
}

/** Closes the socket and forgets the screen state (called when leaving). */
export function disposeLobbyScreen() {
  for (const off of unsubscribers) off();
  unsubscribers = [];
  disconnectLobby();
  state = null;
  ui = null;
  screenOptions = {};
}
