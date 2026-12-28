// v0.61: the per-character push channel. The battle socket only exists on the
// battle screen, so outside a fight the client used to learn about the world
// from 15-second polls. This module keeps one /ws/player socket alive while a
// character is loaded and reports interlude offers.
//
// The socket carries no game state: the answer still travels over REST, where
// the normal auth hook and character context run.

/** @typedef {{ id: number, templateId: string, titleKey: string, bodyKey: string, artId: string, createdAt: string, expiresAt: string, expiresInMs: number, choices: Array<{ id: string, labelKey: string, hintKey: string, available: boolean, reason: string | null }> }} InterludeOffer */
/** @typedef {{ lobbyId: string, inviteCode: string, hostName: string, fromCharacterId: number, fromName: string, mode: 'coop' | 'pvp', maxPlayers: number, playersCount: number }} LobbyInvite */
/** @typedef {{ inventoryId: number, itemId: string, qty: number, nameKey: string, iconImage?: string | null }} TradeItemView */
/** @typedef {{ characterId: number, name: string, items: TradeItemView[], money: number, ready: boolean }} TradeSideView */
/** @typedef {{ id: string, sides: TradeSideView[], expiresAt: string }} TradeSession */
/** @typedef {{ tradeId: string, status: 'accepted' | 'declined' | 'expired' | 'failed', byName?: string, reason?: string }} TradeResult */

/** @type {WebSocket | null} */
let socket = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let reconnectTimer = null;
/** @type {number} */
let reconnectDelay = 3000;
/** @type {boolean} */
let wanted = false;
/** @type {Array<(offer: InterludeOffer) => void>} */
const listeners = [];

/** @type {Array<(invite: LobbyInvite) => void>} */
const inviteListeners = [];

/** @type {Array<(session: TradeSession) => void>} */
const tradeUpdateListeners = [];

/** @type {Array<(result: TradeResult) => void>} */
const tradeResultListeners = [];

/** @typedef {{ id: number|null, channel: 'local'|'faction', locationId?: string|null, factionId?: string|null, fromCharacterId: number|null, fromName?: string|null, fromNameKey?: string|null, body?: string|null, createdAt: string, bot?: { template: string, params: Record<string, string|number> } | null, link?: { characterId?: number, name?: string } | null }} ChatMessage */
/** @type {Array<(message: ChatMessage) => void>} */
const chatListeners = [];

/**
 * @param {(message: ChatMessage) => void} handler
 * @returns {() => void} unsubscribe
 */
export function onChat(handler) {
  chatListeners.push(handler);
  return () => {
    const index = chatListeners.indexOf(handler);
    if (index >= 0) chatListeners.splice(index, 1);
  };
}

/**
 * @param {(offer: InterludeOffer) => void} handler
 * @returns {() => void} unsubscribe
 */
export function onInterlude(handler) {
  listeners.push(handler);
  return () => {
    const index = listeners.indexOf(handler);
    if (index >= 0) listeners.splice(index, 1);
  };
}

/**
 * @param {(invite: LobbyInvite) => void} handler
 * @returns {() => void} unsubscribe
 */
export function onLobbyInvite(handler) {
  inviteListeners.push(handler);
  return () => {
    const index = inviteListeners.indexOf(handler);
    if (index >= 0) inviteListeners.splice(index, 1);
  };
}

/**
 * @param {(session: TradeSession) => void} handler
 * @returns {() => void}
 */
export function onTradeUpdate(handler) {
  tradeUpdateListeners.push(handler);
  return () => {
    const index = tradeUpdateListeners.indexOf(handler);
    if (index >= 0) tradeUpdateListeners.splice(index, 1);
  };
}

/**
 * @param {(result: TradeResult) => void} handler
 * @returns {() => void}
 */
export function onTradeResult(handler) {
  tradeResultListeners.push(handler);
  return () => {
    const index = tradeResultListeners.indexOf(handler);
    if (index >= 0) tradeResultListeners.splice(index, 1);
  };
}

/** @param {TradeSession} session */
function emitTradeUpdate(session) {
  for (const listener of tradeUpdateListeners) {
    try {
      listener(session);
    } catch (error) {
      console.error('[player-events] trade update listener failed', error);
    }
  }
}

/** @param {TradeResult} result */
function emitTradeResult(result) {
  for (const listener of tradeResultListeners) {
    try {
      listener(result);
    } catch (error) {
      console.error('[player-events] trade result listener failed', error);
    }
  }
}

/**
 * @param {InterludeOffer} offer
 */
function emit(offer) {
  for (const listener of listeners) {
    try {
      listener(offer);
    } catch (error) {
      console.error('[player-events] listener failed', error);
    }
  }
}

/** @param {LobbyInvite} invite */
function emitLobbyInvite(invite) {
  for (const listener of inviteListeners) {
    try {
      listener(invite);
    } catch (error) {
      console.error('[player-events] invite listener failed', error);
    }
  }
}

function socketUrl() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/player`;
}

function connect() {
  if (!wanted || socket) return;
  const ws = new WebSocket(socketUrl());
  socket = ws;
  ws.addEventListener('open', () => {
    reconnectDelay = 3000;
  });
  ws.addEventListener('message', (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (message?.type === 'interlude' && message.offer) {
      emit(message.offer);
    }
    if (message?.type === 'lobby:invite' && message.invite) {
      emitLobbyInvite(message.invite);
    }
    if (message?.type === 'trade:update' && message.session) {
      emitTradeUpdate(message.session);
    }
    if (message?.type === 'trade:result' && message.result) {
      emitTradeResult(message.result);
    }
    if (message?.type === 'chat' && message.message) {
      for (const handler of chatListeners) handler(message.message);
    }
  });
  ws.addEventListener('close', () => {
    socket = null;
    if (!wanted) return;
    reconnectTimer = setTimeout(connect, reconnectDelay);
    reconnectDelay = Math.min(30_000, reconnectDelay * 2);
  });
  ws.addEventListener('error', () => {
    // `close` follows and owns the retry.
  });
}

export function startPlayerEvents() {
  if (wanted) return;
  wanted = true;
  connect();
}

export function stopPlayerEvents() {
  wanted = false;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (socket) {
    const current = socket;
    socket = null;
    current.close(1000, 'client_stop');
  }
  reconnectDelay = 3000;
}

/** Exposed for tests: the raw socket state, not the game state. */
export function playerEventsState() {
  return {
    wanted,
    connected: socket?.readyState === WebSocket.OPEN,
    listeners: listeners.length,
  };
}
