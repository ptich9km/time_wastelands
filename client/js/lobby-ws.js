// v0.3-LANa1b: WebSocket transport for the LAN lobby. One shared socket per
// tab; the screen subscribes to events/status. Reconnects never restore lobby
// membership because the server drops it on disconnect — the screen resets its
// lobby view when the connection comes back.

const MAX_RECONNECTS = 5;
const RECONNECT_DELAY_MS = 2000;
const PING_INTERVAL_MS = 30_000;

/**
 * @typedef {'offline' | 'reconnecting' | 'online' | 'lost'} LobbyConnectionState
 * @typedef {{ state: LobbyConnectionState, online: boolean }} LobbyConnectionStatus
 * @typedef {(status: LobbyConnectionStatus) => void} StatusHandler
 * @typedef {(event: any) => void} EventHandler
 * @typedef {(error: { error?: string }) => void} ErrorHandler
 */

/** @type {WebSocket | null} */
let socket = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let reconnectTimer = null;
let reconnectAttempts = 0;
/** @type {ReturnType<typeof setInterval> | null} */
let pingTimer = null;
let manualClose = false;

/** @type {Set<EventHandler>} */
const eventHandlers = new Set();
/** @type {Set<ErrorHandler>} */
const errorHandlers = new Set();
/** @type {Set<StatusHandler>} */
const statusHandlers = new Set();

/** @type {LobbyConnectionStatus} */
let status = { state: 'offline', online: false };

/** @param {LobbyConnectionState} state */
function setStatus(state) {
  status = { state, online: state === 'online' };
  for (const handler of [...statusHandlers]) handler(status);
}

function stopPing() {
  if (pingTimer !== null) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
}

function startPing() {
  stopPing();
  pingTimer = setInterval(() => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'ping' }));
    }
  }, PING_INTERVAL_MS);
}

/** @param {any} event */
function emitEvent(event) {
  for (const handler of [...eventHandlers]) handler(event);
}

/** @param {{ error?: string }} payload */
function emitError(payload) {
  for (const handler of [...errorHandlers]) handler(payload);
}

function scheduleReconnect() {
  if (manualClose) return;
  if (reconnectAttempts >= MAX_RECONNECTS) {
    setStatus('lost');
    return;
  }
  reconnectAttempts += 1;
  setStatus('reconnecting');
  if (reconnectTimer !== null) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    openSocket();
  }, RECONNECT_DELAY_MS);
}

function openSocket() {
  if (
    socket &&
    (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  /** @type {WebSocket} */
  let ws;
  try {
    ws = new WebSocket(`${scheme}//${location.host}/ws/lobby`);
  } catch {
    scheduleReconnect();
    return;
  }
  socket = ws;
  setStatus(reconnectAttempts > 0 ? 'reconnecting' : 'offline');

  ws.onopen = () => {
    if (socket !== ws) return;
    reconnectAttempts = 0;
    startPing();
    setStatus('online');
  };

  ws.onmessage = (event) => {
    let message;
    try {
      message = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') return;
    emitEvent(message);
    if (message.type === 'lobby:error') emitError(message);
  };

  ws.onclose = (event) => {
    if (socket !== ws) return;
    socket = null;
    stopPing();
    if (manualClose) {
      setStatus('offline');
      return;
    }
    // 4001 = the server dropped a silent client (60 s without ping). Retrying
    // automatically would recreate the same dead session, so ask the user.
    if (event.code === 4001) {
      setStatus('lost');
      return;
    }
    scheduleReconnect();
  };
}

/** Opens the shared lobby socket if it is not open yet. */
export function connectLobby() {
  manualClose = false;
  openSocket();
}

/**
 * Manual "reconnect" after the socket was lost. A new server-side playerId is
 * issued, so lobby membership must be treated as gone.
 */
export function reconnectLobby() {
  manualClose = false;
  reconnectAttempts = 0;
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  stopPing();
  if (socket) {
    socket.onclose = null;
    socket.close(1000);
    socket = null;
  }
  openSocket();
}

/** Closes the socket and drops all screen subscriptions. */
export function disconnectLobby() {
  manualClose = true;
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  reconnectAttempts = 0;
  stopPing();
  if (socket) {
    socket.onclose = null;
    socket.close(1000);
    socket = null;
  }
  setStatus('offline');
  eventHandlers.clear();
  errorHandlers.clear();
  statusHandlers.clear();
}

/**
 * Sends one protocol message.
 * @param {Record<string, unknown>} message
 * @returns {boolean} false when the socket is not open.
 */
export function sendMessage(message) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(message));
  return true;
}

/** @returns {LobbyConnectionStatus} */
export function getStatus() {
  return status;
}

/**
 * Subscribes to every parsed server event.
 * @param {EventHandler} handler
 * @returns {() => void}
 */
export function onEvent(handler) {
  eventHandlers.add(handler);
  return () => eventHandlers.delete(handler);
}

/**
 * Subscribes to `lobby:error` payloads only.
 * @param {ErrorHandler} handler
 * @returns {() => void}
 */
export function onError(handler) {
  errorHandlers.add(handler);
  return () => errorHandlers.delete(handler);
}

/**
 * Subscribes to connection state changes and fires once with the current one.
 * @param {StatusHandler} handler
 * @returns {() => void}
 */
export function onStatus(handler) {
  statusHandlers.add(handler);
  handler(status);
  return () => statusHandlers.delete(handler);
}
