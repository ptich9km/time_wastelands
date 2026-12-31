// fetch wrapper for the server API.

// v1.80: an earned, unspent pass lives in sessionStorage so a reload neither
// wastes the task the child already solved nor forgets that one is owed (the
// boot resume asks the server, see main.js). Per-tab, so a second window on the
// same save still solves its own task.
const PC_PASS_KEY = 'tw_pc_pass';

/** @returns {string | null} */
export function peekParentalPass() {
  try {
    return sessionStorage.getItem(PC_PASS_KEY);
  } catch {
    return null;
  }
}

/** @param {string | null} token @returns {void} */
export function setParentalPass(token) {
  try {
    if (token) sessionStorage.setItem(PC_PASS_KEY, token);
    else sessionStorage.removeItem(PC_PASS_KEY);
  } catch {
    // Storage can be unavailable (private mode); the gate still works per request.
  }
}

/**
 * @param {RequestInit} init
 * @param {string | null} token
 * @returns {RequestInit}
 */
function withPassHeader(init, token) {
  if (!token) return init;
  return { ...init, headers: { ...(init.headers ?? {}), 'X-Parental-Pass': token } };
}

/**
 * fetch() wrapper for gated endpoints: on 403 parental_control_required it
 * runs the blocking mini-game overlay (lazy import — no static cycle with
 * overlay -> i18n) and retries once with the X-Parental-Pass pass header.
 * @param {string} path
 * @param {RequestInit} [init]
 * @returns {Promise<Response>}
 */
export async function gatedFetch(path, init = {}) {
  const held = peekParentalPass();
  const res = await fetch(path, withPassHeader(init, held));
  if (res.status !== 403) {
    // The server spends the pass on a successful gated action, so drop the copy.
    if (held && res.ok) setParentalPass(null);
    return res;
  }
  const data = await res.clone().json().catch(() => null);
  if (data?.error !== 'parental_control_required') return res;
  setParentalPass(null);
  const { resolveParentalGate } = await import('./screens/parental-control/overlay.js');
  const pass = await resolveParentalGate();
  if (!pass) return fetch(path, init);
  const retried = await fetch(path, withPassHeader(init, pass));
  // Keep the token only when the action could not run at all (409+), so the
  // next gated request does not demand a second task for nothing.
  setParentalPass(retried.ok ? null : pass);
  return retried;
}

/**
 * Parental-control state, read by the boot resume.
 * @returns {Promise<{ status: number, data: any }>}
 */
export async function getParentalStatus() {
  const res = await fetch('/api/parental-control/status');
  const data = res.ok ? await res.json().catch(() => null) : null;
  return { status: res.status, data };
}

export async function getHealth() {
  const res = await fetch('/health');
  if (!res.ok) throw new Error(`GET /health: ${res.status}`);
  return res.json();
}

/**
 * @param {string} lang
 */
export async function getDictionary(lang) {
  const res = await fetch(`/api/i18n/${lang}`);
  if (!res.ok) throw new Error(`GET /api/i18n/${lang}: ${res.status}`);
  return res.json();
}

// Returns { status, data } — the status distinguishes 404 from network errors.
export async function getCharacter() {
  const res = await fetch('/api/character');
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * v1.83: move the unclaimed territory income into the balance. The server runs
 * the same watched-time accrual first, so the collected amount matches what the
 * character sheet showed.
 * @returns {Promise<{ status: number, data: { character: any, collected: number, territory: any } | null }>}
 */
export async function collectTerritoryIncome() {
  const res = await fetch('/api/character/territory/collect', { method: 'POST' });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} stat
 * @param {number} amount
 */
export async function spendStatPoint(stat, amount = 1) {
  const res = await fetch('/api/character/stats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stat, amount }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} mode
 */
export async function respecCharacter(mode) {
  const res = await fetch('/api/character/respec', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} name
 */
export async function createCharacter(name) {
  const res = await fetch('/api/character', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, newGame: true }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.4: accounts, character selection and deletion. The session lives in an
// HttpOnly cookie, so same-origin fetch sends it automatically.
export async function getAuthMe() {
  const res = await fetch('/api/auth/me');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} login
 * @param {string} password
 */
export async function authLogin(login, password) {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} login
 * @param {string} password
 */
export async function authRegister(login, password) {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function authLogout() {
  const res = await fetch('/api/auth/logout', { method: 'POST' });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function getCharacters() {
  const res = await fetch('/api/characters');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} name
 * @param {string} gender
 * @param {Record<string, number>} stats
 * @param {string} portrait
 * @param {string | null} customPortrait
 */
export async function createAccountCharacter(name, gender, stats, portrait, customPortrait) {
  const res = await fetch('/api/characters', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, gender, stats, portrait, customPortrait }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string | number} id
 */
export async function selectCharacter(id) {
  const res = await fetch(`/api/characters/${encodeURIComponent(id)}/select`, {
    method: 'POST',
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string | number} id
 */
export async function deleteCharacter(id) {
  const res = await fetch(`/api/characters/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// Stage 06b-fix: out-of-battle recovery.
export async function rest() {
  const res = await fetch('/api/character/rest', { method: 'POST' });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function heal() {
  const res = await fetch('/api/character/heal', { method: 'POST' });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// Returns { status, data } — the status distinguishes 403/404 from errors.
export async function getWorld() {
  const res = await fetch('/api/world');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} id
 */
export async function getLocation(id) {
  const res = await fetch(`/api/location/${encodeURIComponent(id)}`);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * v0.89: choose the favourite city the character has settled in.
 * @param {string} locationId
 */
export async function setHomeCity(locationId) {
  const res = await fetch('/api/city/home', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ locationId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * v0.89: start a city crime patrol battle.
 * @param {string} cityId
 * @param {string} lang
 */
export async function patrolCity(cityId, lang = 'ru') {
  const res = await fetch(`/api/city/${encodeURIComponent(cityId)}/patrol`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/** v0.89: read (and acknowledge) the mayor's once-per-day city report. */
export async function getCityReport() {
  const res = await fetch('/api/city/report');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.21: procedural points of interest on ordinary locations.
/**
 * @param {string} poiId
 * @param {string} lang
 */
export async function searchPoi(poiId, lang) {
  const res = await gatedFetch(`/api/pois/${encodeURIComponent(poiId)}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function getTeleports() {
  const res = await fetch('/api/teleports');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} routeId
 */
export async function teleport(routeId) {
  const res = await gatedFetch('/api/teleport', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ routeId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} to
 * @param {string} lang
 */
export async function travel(to, lang) {
  const query = lang ? `?lang=${encodeURIComponent(lang)}` : '';
  const res = await gatedFetch(`/api/travel${query}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to, lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// Returns { status, data } — status 404 when the battle does not exist.
/**
 * @param {string} id
 */
export async function getBattle(id) {
  const res = await fetch(`/api/battle/${encodeURIComponent(id)}`);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function getActiveBattle() {
  const res = await fetch('/api/battle/active');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string[]} mobIds
 */
export async function startBattle(mobIds) {
  const res = await gatedFetch('/api/battle/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mobIds }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.48: assault the local strategic garrison.
/**
 * @param {string} locationId
 */
export async function attackGarrison(locationId) {
  const res = await gatedFetch(
    `/api/location/${encodeURIComponent(locationId)}/garrison/attack`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    },
  );
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * v1.72: opens the next city-siege room after a won wave.
 * @param {string} locationId
 */
export async function nextSiegeRoom(locationId) {
  const res = await gatedFetch(
    `/api/location/${encodeURIComponent(locationId)}/garrison/next`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    },
  );
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// Stage 5d: battle actions and highlight sets.
/**
 * @param {string | number} id
 * @param {string} side
 * @param {string} lang
 */
export async function joinBattle(id, side, lang) {
  const res = await gatedFetch(`/api/battle/${id}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ side, lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string | number} id
 * @param {Record<string, unknown>} action
 * @param {string} lang
 */
export async function postBattleAction(id, action, lang) {
  const res = await fetch(`/api/battle/${encodeURIComponent(id)}/action?lang=${encodeURIComponent(lang)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string | number} id
 * @param {Record<string, unknown>[]} actions
 * @param {string} lang
 */
export async function postBattleActions(id, actions, lang) {
  const res = await fetch(`/api/battle/${encodeURIComponent(id)}/actions?lang=${encodeURIComponent(lang)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actions, lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function getAbilities() {
  const res = await fetch('/api/abilities');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string | number} id
 * @param {string} action
 * @param {string | null} itemId
 */
export async function getBattleHighlight(id, action, itemId = null) {
  const query = new URLSearchParams({ action });
  if (itemId) query.set('itemId', itemId);
  const res = await fetch(
    `/api/battle/${encodeURIComponent(id)}/highlight?${query.toString()}`,
  );
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// Stage 5d-fix: leave the battle without resolving it (no HP/XP/loot).
/**
 * @param {string | number} id
 * @param {string} participantId
 * @param {string} lang
 */
export async function postBattleSkip(id, participantId, lang) {
  const res = await fetch(`/api/battle/${id}/skip?lang=${encodeURIComponent(lang)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ participantId, lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * v0.96: ask the server to resolve an expired PvP round timer.
 * @param {string | number} id
 * @param {string} lang
 */
export async function postBattleTimeout(id, lang) {
  const res = await fetch(`/api/battle/${id}/timeout?lang=${encodeURIComponent(lang)}`, {
    method: 'POST',
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string | number} id
 * @param {string} lang
 */
export async function postBattleLeave(id, lang) {
  const res = await fetch(`/api/battle/${id}/leave?lang=${encodeURIComponent(lang)}`, {
    method: 'POST',
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string | number} id
 * @param {string} lang
 */
export async function postBattleAbandon(id, lang) {
  const res = await fetch(`/api/battle/${encodeURIComponent(id)}/abandon?lang=${encodeURIComponent(lang)}`, {
    method: 'POST',
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function getInventory() {
  const res = await fetch('/api/inventory');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {number} inventoryId
 */
export async function equipItem(inventoryId) {
  const res = await fetch('/api/inventory/equip', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {number} inventoryId
 */
export async function unequipItem(inventoryId) {
  const res = await fetch('/api/inventory/unequip', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.22: discard a stack or part of it. Dropped items are not placed on the map.
/**
 * @param {number} inventoryId
 * @param {number} qty
 */
export async function dropItem(inventoryId, qty) {
  const res = await fetch('/api/inventory/drop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId, qty }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {number} inventoryId
 */
export async function discardBoundItem(inventoryId) {
  const res = await fetch('/api/inventory/discard-bound', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {number} inventoryId
 * @param {number} [qty] v1.88: how many units of the stack to salvage (default 1)
 */
export async function dismantleItem(inventoryId, qty) {
  const res = await fetch('/api/inventory/dismantle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId, ...(qty && qty > 1 ? { qty } : {}) }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {number} inventoryId
 */
export async function repairItem(inventoryId) {
  const res = await fetch('/api/inventory/repair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {number} inventoryId
 * @param {string} stat
 * @param {string} [variant]
 */
export async function upgradeItem(inventoryId, stat, variant) {
  const res = await fetch('/api/inventory/upgrade', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId, stat, ...(variant ? { variant } : {}) }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {number} inventoryId
 * @param {number} slot
 * @param {string | null} material
 * @param {string | null} zone
 */
export async function setArmorPlate(inventoryId, slot, material, zone) {
  const res = await fetch('/api/inventory/armor-plates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId, slot, material, zone }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {number} inventoryId
 */
export async function useItem(inventoryId) {
  const res = await fetch('/api/inventory/use', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// Stage 8: shops and NPCs.
/**
 * @param {string} shopId
 */
export async function getShop(shopId) {
  const res = await fetch(`/api/shop/${encodeURIComponent(shopId)}`);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} shopId
 * @param {string} itemId
 * @param {number} qty
 */
export async function buyItem(shopId, itemId, qty = 1) {
  const res = await fetch(`/api/shop/${encodeURIComponent(shopId)}/buy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId, qty }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} shopId
 * @param {number} inventoryId
 * @param {number} [qty]
 */
export async function sellItem(shopId, inventoryId, qty = 1) {
  const res = await fetch(`/api/shop/${encodeURIComponent(shopId)}/sell`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId, qty }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.5: attack a faction patrol met on the road.
/**
 * @param {string} npcId
 * @param {string} lang
 */
export async function attackFactionNpc(npcId, lang) {
  const res = await gatedFetch('/api/faction/attack', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ npcId, lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.5: attack a generated location actor.
// v0.34: advanced agent trade.
/**
 * @param {string} agentId
 */
export async function getAgentTrade(agentId) {
  const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/trade`);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} agentId
 * @param {string} itemId
 */
export async function buyAgentTrade(agentId, itemId) {
  const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/trade/buy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string|number} agentId
 * @param {number} inventoryId
 * @param {number} [qty]
 */
export async function sellAgentTrade(agentId, inventoryId, qty = 1) {
  const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/trade/sell`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId, qty }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string|number} actorId
 */
export async function getActorTrade(actorId) {
  const res = await fetch(`/api/actors/${encodeURIComponent(actorId)}/trade`);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string|number} actorId
 * @param {string} itemId
 */
export async function buyActorTrade(actorId, itemId) {
  const res = await fetch(`/api/actors/${encodeURIComponent(actorId)}/trade/buy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string|number} actorId
 * @param {number} inventoryId
 * @param {number} [qty]
 */
export async function sellActorTrade(actorId, inventoryId, qty = 1) {
  const res = await fetch(`/api/actors/${encodeURIComponent(actorId)}/trade/sell`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId, qty }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.34: shop lots and buy orders.
/**
 * @param {string} shopId
 * @param {string} itemId
 */
export async function getShopLots(shopId, itemId) {
  const res = await fetch(
    `/api/shop/${encodeURIComponent(shopId)}/lots?itemId=${encodeURIComponent(itemId)}`,
  );
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} shopId
 */
export async function getShopOrders(shopId) {
  const res = await fetch(`/api/shop/${encodeURIComponent(shopId)}/orders`);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} shopId
 * @param {string} itemId
 * @param {number} qty
 * @param {number} price
 */
export async function createShopOrder(shopId, itemId, qty, price) {
  const res = await fetch(`/api/shop/${encodeURIComponent(shopId)}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId, qty, price }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} shopId
 * @param {string} orderId
 */
export async function cancelShopOrder(shopId, orderId) {
  const res = await fetch(
    `/api/shop/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(orderId)}`,
    { method: 'DELETE' },
  );
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.33: attack a simulated player (world agent).
/**
 * @param {string} agentId
 * @param {string} lang
 */
export async function attackWorldAgent(agentId, lang) {
  const res = await gatedFetch(`/api/agents/${encodeURIComponent(agentId)}/attack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} actorId
 * @param {string} lang
 */
export async function attackLocationActor(actorId, lang) {
  const res = await gatedFetch(`/api/actors/${encodeURIComponent(actorId)}/attack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.6 economy: intercept a caravan carrying an unsold high-tier offer.
/**
 * @param {string} caravanId
 * @param {string} lang
 */
export async function attackCaravan(caravanId, lang) {
  const res = await gatedFetch(`/api/caravans/${encodeURIComponent(caravanId)}/attack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.2-B1b: perk tree and taking a perk.
export async function getPerks() {
  const res = await fetch('/api/perks');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} perkId
 */
export async function takePerk(perkId) {
  const res = await fetch('/api/perks/take', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ perkId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.2-B2b: profession catalog and the one-time choice.
export async function getProfession() {
  const res = await fetch('/api/profession');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} professionId
 */
export async function chooseProfession(professionId) {
  const res = await fetch('/api/profession/choose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ professionId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} professionId
 */
export async function changeProfession(professionId) {
  const res = await fetch('/api/profession/change', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ professionId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} npcId
 * @param {string} lang
 */
export async function getNpc(npcId, lang) {
  const query = lang ? `?lang=${encodeURIComponent(lang)}` : '';
  const res = await fetch(`/api/npc/${encodeURIComponent(npcId)}${query}`);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} npcId
 */
export async function beggar(npcId) {
  const res = await fetch(`/api/npc/${encodeURIComponent(npcId)}/beggar`, {
    method: 'POST',
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.2-C1b: quest log, starting and claiming quests.
export async function getQuests() {
  const res = await fetch('/api/quests');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} questId
 * @param {string} [choiceId]
 */
export async function startQuest(questId, choiceId) {
  const res = await fetch('/api/quests/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questId, ...(choiceId ? { choiceId } : {}) }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} questId
 */
export async function abandonQuest(questId) {
  const res = await fetch('/api/quests/abandon', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} questId
 */
export async function claimQuest(questId) {
  const res = await fetch('/api/quests/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.2-C2b-fix: public dungeon catalog (no mobs, no loot). The in-memory cache
// lives in dungeon-catalog.js so every screen shares one request.
export async function getDungeons() {
  const res = await fetch('/api/dungeons');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.2-C2b: dungeon UI. The server returns JSON null for "no active run".
export async function getDungeonCurrent() {
  const res = await fetch('/api/dungeon/current');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} dungeonId
 */
export async function enterDungeon(dungeonId) {
  const res = await gatedFetch('/api/dungeon/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dungeonId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} lang
 */
export async function dungeonNext(lang) {
  const res = await gatedFetch('/api/dungeon/next', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function dungeonExit() {
  const res = await gatedFetch('/api/dungeon/exit', { method: 'POST' });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {number} room
 * @param {string} lang
 */
export async function dungeonMove(room, lang) {
  const res = await gatedFetch('/api/dungeon/move', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ room, lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function dungeonRetreat() {
  const res = await gatedFetch('/api/dungeon/retreat', { method: 'POST' });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.6: scenario-master activities (side rail + joinable solo battle).
export async function getActivities() {
  const res = await fetch('/api/activities');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string | number} id
 * @param {string} lang
 */
export async function joinActivity(id, lang) {
  const res = await gatedFetch(`/api/activities/${id}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.6: read-only world chronicle (events, bosses, battles, GM feed).
/** v0.96: server-wide leaderboard sorted by experience, kill rate or economy. */
/**
 * @param {string} [sort]
 */
export async function getLeaderboard(sort = 'experience') {
  const res = await fetch(`/api/leaderboard?sort=${encodeURIComponent(sort)}`);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/** v1.76: character achievements with lazy unlock + progress. */
export async function getAchievements() {
  const res = await fetch('/api/achievements');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v1.90: player chat (local and faction channels).
/** @param {string} channel @param {number} [limit] */
export async function getChat(channel, limit = 50) {
  const params = new URLSearchParams({ channel, limit: String(limit) });
  const res = await fetch(`/api/chat?${params.toString()}`);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/** @param {string} channel @param {string} body */
export async function sendChat(channel, body) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel, body }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function getFeed() {
  const res = await fetch('/api/feed');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function getDungeonBattle() {
  const res = await fetch('/api/dungeon/battle');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.6: enlistment-office operations.
export async function getMissions() {
  const res = await fetch('/api/missions');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} offerId
 */
export async function missionStoreBuy(offerId) {
  const res = await fetch('/api/missions/store/buy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ offerId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {number} offerId
 */
export async function missionBlueprintBuy(offerId) {
  const res = await fetch('/api/missions/blueprints/buy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ offerId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} missionId
 */
export async function missionAccept(missionId) {
  const res = await gatedFetch('/api/missions/accept', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ missionId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} lang
 */
export async function missionNext(lang) {
  const res = await gatedFetch('/api/missions/next', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function missionExit() {
  const res = await gatedFetch('/api/missions/exit', { method: 'POST' });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.2-C6a: workbench - recipe list with availability and the craft action.
export async function getCraft() {
  const res = await fetch('/api/craft');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} recipeId
 * @param {number} [qty] v1.88: batch size for an instant recipe (default 1)
 */
export async function craftItem(recipeId, qty) {
  const res = await fetch('/api/craft', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipeId, ...(qty && qty > 1 ? { qty } : {}) }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.3: claim a finished real-time craft job.
export async function claimCraft() {
  const res = await fetch('/api/craft/claim', { method: 'POST' });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v1.99.3: blueprint index for recipe-scroll tooltips (what it makes, its
// class, level gate and inputs). One small i18n-key payload, cached by callers.
export async function getBlueprints() {
  const res = await fetch('/api/craft/blueprints');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.26: buy a recipe at the workshop (was a trainer NPC route).
/**
 * @param {string} recipeId
 */
export async function trainRecipe(recipeId) {
  const res = await fetch('/api/craft/train', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipeId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.3-LANa1b: public LAN lobby list (no IPs, names and counts only).
export async function getLobbies() {
  const res = await fetch('/api/lobby');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v1.20: host LAN URLs for the lobby invite link.
export async function getLobbyNetwork() {
  const res = await fetch('/api/lobby/network');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v1.22: invite a nearby real player to the sender's open lobby room.
/**
 * @param {number} characterId
 */
export async function inviteLobbyPlayer(characterId) {
  const res = await fetch('/api/lobby/invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ characterId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v1.24: shared player-to-player trade window.
/** @param {number} toCharacterId */
export async function openTrade(toCharacterId) {
  const res = await fetch('/api/trade/open', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ toCharacterId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} tradeId
 * @param {Array<{ inventoryId: number, qty: number }>} items
 * @param {number} money
 */
export async function updateTradeSelection(tradeId, items, money) {
  const res = await fetch(`/api/trade/${encodeURIComponent(tradeId)}/selection`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items, money }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/** @param {string} tradeId */
export async function confirmTrade(tradeId) {
  const res = await fetch(`/api/trade/${encodeURIComponent(tradeId)}/confirm`, {
    method: 'POST',
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/** @param {string} tradeId */
export async function declineTrade(tradeId) {
  const res = await fetch(`/api/trade/${encodeURIComponent(tradeId)}/decline`, {
    method: 'POST',
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}


// v0.5: faction membership and faction quest givers.
export async function getFactionState() {
  const res = await fetch('/api/faction');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} factionId
 */
export async function joinFaction(factionId) {
  const res = await fetch('/api/faction/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ factionId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.32: buy a one-use faction blueprint for front tokens.
/**
 * @param {string} itemId
 */
export async function buyFactionBlueprint(itemId) {
  const res = await fetch('/api/faction/blueprints/buy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

export async function leaveFaction() {
  const res = await fetch('/api/faction/leave', { method: 'POST' });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v1.51: city library one-use blueprints for level 1-6 weapons and armor.
export async function getLibraryState() {
  const res = await fetch('/api/library');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} itemId
 */
export async function buyLibraryBlueprint(itemId) {
  const res = await fetch('/api/library/blueprints/buy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.98: Integral research laboratory blueprints.
export async function getLabState() {
  const res = await fetch('/api/lab');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

/**
 * @param {string} itemId
 */
export async function buyLabBlueprint(itemId) {
  const res = await fetch('/api/lab/blueprints/buy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId }),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// v0.6-LAN3: bank storage.
export async function getBank() {
  const res = await fetch('/api/bank');
  return { status: res.status, data: await res.json().catch(() => null) };
}

/**
 * @param {number} inventoryId
 * @param {number} qty
 */
export async function depositBankItem(inventoryId, qty) {
  const res = await fetch('/api/bank/deposit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inventoryId, qty }),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

/**
 * @param {number} bankId
 * @param {number} qty
 */
export async function withdrawBankItem(bankId, qty) {
  const res = await fetch('/api/bank/withdraw', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bankId, qty }),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

// v0.6-LAN3: contract board.
export async function getContracts() {
  const res = await fetch('/api/contracts');
  return { status: res.status, data: await res.json().catch(() => null) };
}

/**
 * @param {string} contractId
 */
export async function acceptContract(contractId) {
  const res = await fetch('/api/contracts/accept', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contractId }),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

/**
 * @param {string} contractId
 */
export async function claimContract(contractId) {
  const res = await fetch('/api/contracts/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contractId }),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

/**
 * @param {string} contractId
 */
export async function abandonContract(contractId) {
  const res = await fetch('/api/contracts/abandon', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contractId }),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

// v0.61: interlude cards. The read endpoint may materialise the next offer;
// the choice endpoint is the only way to answer one.
export async function getCurrentInterlude() {
  const res = await fetch('/api/interludes/current');
  return { status: res.status, data: await res.json().catch(() => null) };
}

/**
 * @param {number} id
 * @param {string} choiceId
 * @param {string} lang
 */
export async function chooseInterlude(id, choiceId, lang) {
  const res = await fetch(`/api/interludes/${id}/choose`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ choiceId, lang }),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

/**
 * @param {number} id
 */
export async function declineInterlude(id) {
  const res = await fetch(`/api/interludes/${id}/decline`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

// v0.63: procedural expeditions.
export async function getExpeditions() {
  const res = await fetch('/api/expeditions');
  return { status: res.status, data: await res.json().catch(() => null) };
}

/**
 * @param {string} offerId
 * @param {string} lang
 */
export async function startExpedition(offerId, lang) {
  const res = await gatedFetch('/api/expeditions/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ offerId, lang }),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

/**
 * @param {string} lang
 */
export async function nextExpeditionRoom(lang) {
  const res = await gatedFetch('/api/expeditions/next', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang }),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

export async function exitExpedition() {
  const res = await fetch('/api/expeditions/exit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}
