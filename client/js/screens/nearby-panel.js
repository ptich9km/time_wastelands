// v0.7: compact "Players nearby" panel in the shared right rail.
// Real LAN players can be helped if they are already fighting on the ally
// side; generated stubs can be attacked from here.

import {
  attackLocationActor,
  attackWorldAgent,
  buyActorTrade,
  buyAgentTrade,
  getActorTrade,
  getAgentTrade,
  getFactionState,
  getLocation,
  joinBattle,
  sellActorTrade,
  sellAgentTrade,
} from '../api.js';
import { getLang, t } from '../i18n.js';
import { spriteIcon } from '../icons.js';
import { professionIconElement } from '../profession-icons.js';
import { ensureRightRail } from './right-rail.js';
import { buildCityPanel } from './city-panel.js';

/**
 * @typedef {object} NearbyActor
 * @property {string} id
 * @property {number} [level]
 * @property {number} [hp]
 * @property {number} [hpMax]
 * @property {boolean} [isPlayer]
 * @property {boolean} [isLan]
 * @property {boolean} [isAgent]
 * @property {boolean} [advanced]
 * @property {boolean} [outlaw]
 * @property {boolean} [bounty]
 * @property {number | null} [bountyReward]
 * @property {string} [factionId]
 * @property {string} [factionNameKey]
 * @property {string} [archetype]
 * @property {string} [profession]
 * @property {'raider' | 'corsair' | 'trader' | 'miner'} [role]
 * @property {boolean} [trade]
 * @property {string} [name]
 * @property {string} [nameKey]
 * @property {string} [icon]
 */

/**
 * @typedef {object} NearbyLocation
 * @property {string} id
 * @property {string} type
 * @property {NearbyActor[]} [actors]
 * @property {NearbyActor[]} [lanPlayers]
 * @property {NearbyActor[]} [agents]
 * @property {NearbyActor | null} [player]
 * @property {any[]} [activeBattles]
 * @property {any} [activeBattle]
 * @property {string | null} [activeControllerId]
 * @property {string | null} [controllingFaction]
 * @property {number} [garrison]
 * @property {number} [unrest]
 * @property {boolean} [freeCity]
 * @property {any} [event]
 * @property {any} [caravan]
 * @property {any[]} [caravans]
 * @property {any} [activeMissionRun]
 * @property {any} [mineBoss]
 * @property {boolean} [contractBoard]
 * @property {boolean} [missionOffice]
 * @property {string[]} [npcIds]
 * @property {string} [shopId]
 * @property {number} [dangerLevel]
 * @property {number} [effectiveDangerLevel]
 * @property {any} [city]
 */

/**
 * @typedef {object} NearbyOptions
 * @property {(locationId: string) => void} [onOpenLocation]
 * @property {(battleId: string) => void} [onBattle]
 * @property {(character: any) => void} [onCharacterUpdated]
 * @property {() => void} [onInventoryChanged]
 * @property {(actor: NearbyActor) => Promise<{ ok: boolean, message?: string } | void> | { ok: boolean, message?: string } | void} [onInvitePlayer]
 * @property {(actor: NearbyActor) => Promise<{ ok: boolean, message?: string } | void> | { ok: boolean, message?: string } | void} [onTradePlayer]
 * @property {number} [refreshMs]
 */

/** @type {HTMLElement | null} */
let panelEl = null;
/** @type {HTMLElement | null} */
let tooltipEl = null;
/** @type {HTMLElement | null} */
let contextMenuEl = null;
/** @type {(() => void) | null} */
let closeMenuCleanup = null;
let generation = 0;

// v0.37-fix: the panel refreshes itself so a simulated player or a real LAN
// character that walks in appears without a screen change.
export const NEARBY_REFRESH_MS = 3_000;
/** @type {ReturnType<typeof setInterval> | null} */
let refreshTimer = null;
/** @type {string | null} */
let currentLocId = null;
/** @type {NearbyOptions} */
let currentOptions = {};
let lastSignature = '';
// Expanded state survives an automatic repaint; a new location resets it.
let expanded = false;

export function disposeNearbyPanel() {
  generation += 1;
  stopNearbyRefresh();
  currentLocId = null;
  currentOptions = {};
  lastSignature = '';
  expanded = false;
  panelEl?.remove();
  panelEl = null;
  tooltipEl?.remove();
  tooltipEl = null;
  closeNearbyMenu();
}

function stopNearbyRefresh() {
  if (refreshTimer !== null) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
}

/** Everything the panel shows, hashed cheaply so a poll can skip repaints. */
/**
 * @param {NearbyLocation} loc
 * @returns {string}
 */
function nearbySignature(loc) {
  const people = [
    loc.player,
    ...(loc.lanPlayers ?? []),
    ...(loc.agents ?? []),
    ...(loc.actors ?? []),
  ]
    .filter((actor) => actor !== null && actor !== undefined)
    .map((actor) =>
      [
        actor.id,
        actor.level ?? '',
        actor.hp ?? '',
        actor.hpMax ?? '',
        actor.isPlayer ? 'p' : '',
        actor.isLan ? 'l' : '',
        actor.isAgent ? 'a' : '',
        actor.advanced ? 'v' : '',
        actor.outlaw ? 'o' : '',
        actor.factionId ?? '',
        actor.role ?? '',
        actor.trade ? 't' : '',
        actor.archetype ?? '',
      ].join(':'),
    )
    .join('|');
  const battles = JSON.stringify(loc.activeBattles ?? loc.activeBattle ?? null);
  const brief = JSON.stringify([
    loc.activeControllerId ?? loc.controllingFaction ?? null,
    loc.garrison ?? 0,
    loc.unrest ?? 0,
    loc.event?.id ?? null,
    loc.caravan ?? null,
    loc.activeMissionRun ?? null,
    loc.mineBoss ?? null,
  ]);
  const city = JSON.stringify(loc.city ?? null);
  return `${people}#${battles}#${brief}#${city}`;
}

/** @param {string} locId */
async function pollNearby(locId) {
  if (typeof document === 'undefined' || document.hidden) return;
  const res = await getLocation(locId).catch(() => ({ status: 0, data: null }));
  if (locId !== currentLocId) return;
  if (res.status !== 200 || !res.data) return;
  const signature = nearbySignature(res.data);
  if (signature === lastSignature && panelEl?.isConnected) return;
  lastSignature = signature;
  await paintNearbyPanel(res.data, currentOptions);
}

/** @param {string} locId */
function startNearbyRefresh(locId) {
  stopNearbyRefresh();
  const delay = Number(currentOptions.refreshMs) > 0
    ? Number(currentOptions.refreshMs)
    : NEARBY_REFRESH_MS;
  refreshTimer = setInterval(() => {
    if (typeof document === 'undefined') {
      stopNearbyRefresh();
      return;
    }
    if (!panelEl?.isConnected) {
      stopNearbyRefresh();
      return;
    }
    void pollNearby(locId);
  }, delay);
}

function hideTooltip() {
  tooltipEl?.classList.remove('visible');
}

function closeNearbyMenu() {
  contextMenuEl?.remove();
  contextMenuEl = null;
  closeMenuCleanup?.();
  closeMenuCleanup = null;
}

/**
 * Right-click menu for another real LAN player in the nearby list.
 * @param {NearbyActor} actor
 * @param {number} x
 * @param {number} y
 * @param {NearbyOptions} options
 * @param {HTMLElement} errorEl
 */
function openNearbyMenu(actor, x, y, options, errorEl) {
  closeNearbyMenu();
  if (!actor.isLan || (!options.onInvitePlayer && !options.onTradePlayer)) return;
  const menu = document.createElement('div');
  menu.className = 'nearby-context-menu';
  menu.setAttribute('role', 'menu');
  /**
   * @param {string} className
   * @param {string} label
   * @param {(actor: NearbyActor) => Promise<{ ok: boolean, message?: string } | void> | { ok: boolean, message?: string } | void} handler
   */
  const addItem = (className, label, handler) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.setAttribute('role', 'menuitem');
    button.textContent = label;
    button.addEventListener('click', async (event) => {
      event.stopPropagation();
      closeNearbyMenu();
      errorEl.textContent = '';
      const result = await handler(actor);
      if (result && result.message) errorEl.textContent = result.message;
    });
    menu.append(button);
  };
  if (options.onInvitePlayer) {
    addItem(
      'nearby-context-invite',
      t('ui.location.players.invite_party'),
      options.onInvitePlayer,
    );
  }
  if (options.onTradePlayer) {
    addItem(
      'nearby-context-trade',
      t('ui.location.players.trade_offer'),
      options.onTradePlayer,
    );
  }
  menu.style.left = `${Math.max(8, Math.min(window.innerWidth - 190, x))}px`;
  menu.style.top = `${Math.max(8, Math.min(window.innerHeight - 92, y))}px`;
  document.body.append(menu);
  contextMenuEl = menu;

  const onPointer = (/** @type {Event} */ event) => {
    if (contextMenuEl && event.target instanceof Node && contextMenuEl.contains(event.target)) return;
    closeNearbyMenu();
  };
  const onKey = (/** @type {KeyboardEvent} */ event) => {
    if (event.key === 'Escape') closeNearbyMenu();
  };
  document.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('keydown', onKey);
  window.addEventListener('scroll', closeNearbyMenu, true);
  closeMenuCleanup = () => {
    document.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('scroll', closeNearbyMenu, true);
  };
}

function ensureTooltip() {
  if (tooltipEl?.isConnected) return tooltipEl;
  tooltipEl = document.createElement('div');
  tooltipEl.className = 'nearby-tooltip';
  tooltipEl.setAttribute('role', 'tooltip');
  document.body.append(tooltipEl);
  return tooltipEl;
}

/** @param {HTMLElement} list */
function bindTooltip(list) {
  const tooltip = ensureTooltip();
  list.addEventListener('mouseover', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const row = /** @type {HTMLElement | null} */ (
      target ? target.closest('.nearby-row') : null
    );
    const text = row?.dataset.tooltip;
    if (!row || !text) return;
    tooltip.textContent = text;
    tooltip.classList.add('visible');
    const rect = row.getBoundingClientRect();
    const width = tooltip.offsetWidth || 260;
    const height = tooltip.offsetHeight || 80;
    const left = Math.max(
      8,
      Math.min(window.innerWidth - width - 8, rect.left - width - 10),
    );
    const top = rect.top + height > window.innerHeight - 8
      ? Math.max(8, window.innerHeight - height - 8)
      : rect.top;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  });
  list.addEventListener('mouseleave', hideTooltip);
  list.addEventListener('scroll', hideTooltip, { passive: true });
}

/**
 * Nearby role: server-provided when available, with a fallback for older
 * payloads and direct test fixtures.
 * @param {NearbyActor} actor
 * @returns {'raider' | 'corsair' | 'trader' | 'miner' | null}
 */
function actorNearbyRole(actor) {
  if (actor.role) return actor.role;
  if (actor.isAgent) {
    if (actor.archetype === 'killer') return 'raider';
    if (actor.archetype === 'miner') return 'miner';
    if (actor.archetype === 'producer' || actor.profession === 'trader') return 'trader';
    return null;
  }
  if (actor.archetype === 'corsair') return 'corsair';
  if (actor.profession === 'trader') return 'trader';
  if (actor.profession === 'scavenger') return 'miner';
  return null;
}

/**
 * @param {'raider' | 'corsair' | 'trader' | 'miner'} role
 * @returns {string}
 */
function roleLabelKey(role) {
  return `ui.location.players.role.${role}`;
}

/**
 * @param {'raider' | 'corsair' | 'trader' | 'miner'} role
 * @returns {string}
 */
function roleHintKey(role) {
  return `ui.location.role_hint.${role}`;
}

/**
 * @param {NearbyActor} actor
 * @param {'raider' | 'corsair' | 'trader' | 'miner' | null} role
 * @returns {boolean}
 */
function canTradeNearby(actor, role) {
  if (actor.isPlayer || actor.isLan) return false;
  if (typeof actor.trade === 'boolean') return actor.trade;
  return role === 'trader' || role === 'miner' || Boolean(actor.isAgent && actor.advanced);
}

/**
 * @param {NearbyActor} actor
 * @returns {string}
 */
function displayName(actor) {
  if (actor.isPlayer || actor.isLan) return actor.name ?? '';
  return t(actor.nameKey ?? '');
}

/**
 * @param {NearbyLocation} loc
 * @param {NearbyActor} actor
 * @returns {any}
 */
function battleForActor(loc, actor) {
  const battles = loc.activeBattles ?? (loc.activeBattle ? [loc.activeBattle] : []);
  for (const battle of battles) {
    const participant = (battle.participants ?? []).find(
      (/** @type {any} */ entry) =>
        Number(entry.characterId) === Number(actor.id),
    );
    if (participant) return { battle, participant };
  }
  return null;
}

/**
 * @param {NearbyActor} actor
 * @param {NearbyLocation} loc
 * @param {NearbyOptions} options
 * @param {HTMLElement} errorEl
 * @param {Map<string, number>} reputationByFaction
 * @returns {HTMLElement}
 */
function buildRow(actor, loc, options, errorEl, reputationByFaction) {
  const role = actor.isPlayer || actor.isLan ? null : actorNearbyRole(actor);
  const row = document.createElement('div');
  row.className = `actor-row nearby-row${
    actor.isPlayer ? ' actor-self' : ''
  }${actor.isLan ? ' actor-lan-row' : ''}${actor.outlaw ? ' actor-outlaw' : ''}`;

  const badge = document.createElement('span');
  badge.className = 'actor-faction';
  badge.dataset.faction = actor.factionId ?? 'neutral';
  const roleIcon = actor.archetype === 'corsair'
    ? '/assets/icons/roles/corsair.png'
    : null;
  if (roleIcon || (actor.factionId && actor.factionId !== 'neutral')) {
    badge.append(spriteIcon(
      [roleIcon, actor.factionId && actor.factionId !== 'neutral'
        ? `/assets/icons/factions/${actor.factionId}.png`
        : null].filter(Boolean),
      actor.icon ?? '•',
      'actor-faction-icon',
    ));
  } else {
    badge.textContent = actor.icon ?? '•';
  }
  badge.title = t(actor.factionNameKey ?? '');

  const body = document.createElement('div');
  body.className = 'nearby-body';

  const line = document.createElement('div');
  line.className = 'actor-name nearby-name nearby-line';
  // v0.34: green = human player (self or LAN), red = simulated AI player,
  // grey = static NPC. v0.37-fix: every AI player is red at any level; the
  // `advanced` flag only gates agent trade, not visibility in this list.
  const dot = document.createElement('span');
  dot.className = `nearby-dot ${
    actor.isPlayer || actor.isLan
      ? 'dot-online'
      : actor.isAgent
        ? 'dot-advanced'
        : 'dot-npc'
  }`;
  const nameText = document.createElement('span');
  nameText.className = 'nearby-name-text';
  nameText.textContent = displayName(actor);
  nameText.title = displayName(actor);
  line.append(dot, nameText);
  if (actor.isPlayer) {
    const you = document.createElement('span');
    you.className = 'actor-you';
    you.textContent = t('ui.location.players.you');
    line.append(you);
  } else if (actor.isLan) {
    const lan = document.createElement('span');
    lan.className = 'actor-lan';
    lan.textContent = t('ui.location.players.lan');
    line.append(lan);
  } else if (actor.isAgent) {
    const ai = document.createElement('span');
    ai.className = 'actor-agent';
    ai.textContent = t('ui.location.players.agent');
    line.append(ai);
  }
  if (role) {
    const roleTag = document.createElement('span');
    roleTag.className = `nearby-role role-${role}`;
    roleTag.dataset.role = role;
    roleTag.textContent = t(roleLabelKey(role));
    roleTag.title = t(roleHintKey(role));
    line.append(roleTag);
  }
  if (actor.outlaw) {
    const outlaw = document.createElement('span');
    outlaw.className = 'actor-outlaw-label';
    outlaw.textContent = t('ui.location.players.outlaw_short');
    line.append(outlaw);
  }
  if (actor.bounty) {
    const bounty = document.createElement('span');
    bounty.className = 'actor-bounty-label';
    bounty.textContent = t('ui.location.players.bounty_short');
    bounty.dataset.tooltip = t('ui.location.players.bounty', {
      reward: actor.bountyReward ?? 0,
    });
    line.append(bounty);
  }
  const meta = document.createElement('span');
  meta.className = 'actor-meta nearby-meta';
  meta.textContent = t('ui.location.players.meta', { level: actor.level ?? 0 });
  line.append(meta);

  body.append(line);

  const profession = actor.profession
    ? professionIconElement(actor.profession, 'nearby-profession-icon')
    : document.createElement('span');
  profession.classList.add('nearby-profession-slot');
  if (actor.profession) {
    profession.title = t(`profession.${actor.profession}.name`);
  }

  const fighting = actor.isLan ? battleForActor(loc, actor) : null;
  const status = fighting
    ? t('ui.location.players.in_battle')
    : t('ui.location.players.status_ready');
  const reputation = actor.factionId
    ? reputationByFaction.get(actor.factionId)
    : undefined;
  const tooltip = [displayName(actor)];
  tooltip.push(
    reputation === undefined
      ? t(actor.factionNameKey ?? '')
      : `${t(actor.factionNameKey ?? '')} · ${t('ui.location.players.reputation', { rep: reputation })}`,
  );
  if (actor.profession) tooltip.push(t(`profession.${actor.profession}.name`));
  if (role) tooltip.push(`${t(roleLabelKey(role))} — ${t(roleHintKey(role))}`);
  if (actor.outlaw) tooltip.push(t('ui.location.players.outlaw'));
  if (actor.bounty) {
    tooltip.push(t('ui.location.players.bounty', { reward: actor.bountyReward ?? 0 }));
  }
  // v1.22: nearby right-click opens a context menu with party invite / trade.
  if (actor.isLan && (options.onInvitePlayer || options.onTradePlayer)) {
    row.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      hideTooltip();
      openNearbyMenu(actor, event.clientX, event.clientY, options, errorEl);
    });
  }
  tooltip.push(
    `${t('ui.location.players.meta', { level: actor.level ?? 0 })} · ${status}`,
  );
  if (actor.isLan && (options.onInvitePlayer || options.onTradePlayer)) {
    tooltip.push(t('ui.location.players.invite_hint'));
  }
  row.dataset.tooltip = tooltip.join('\n');
  row.setAttribute('aria-label', tooltip.join('. '));

  const action = document.createElement('div');
  action.className = 'nearby-action';

  if (actor.isLan) {
    if (fighting) {
      const inBattle = document.createElement('span');
      inBattle.className = 'nearby-badge';
      inBattle.textContent = t('ui.location.players.in_battle');
      action.append(inBattle);
      if (fighting.battle.canJoin && fighting.participant.side === 'player') {
        const help = document.createElement('button');
        help.type = 'button';
        help.className = 'nearby-icon-btn nearby-help';
        help.title = t('ui.location.players.help');
        help.setAttribute('aria-label', t('ui.location.players.help'));
        help.append(spriteIcon(
          ['/assets/icons/ui/help.png'],
          '🤝',
          'nearby-help-icon',
        ));
        help.addEventListener('click', async () => {
          help.disabled = true;
          errorEl.textContent = '';
          const res = await joinBattle(fighting.battle.id, 'ally', getLang());
          if (res.status === 200 && res.data?.state?.id) {
            options.onBattle?.(res.data.state.id);
            return;
          }
          help.disabled = false;
          errorEl.textContent = t('ui.location.players.help_error');
        });
        action.append(help);
      }
    }
  } else if (!actor.isPlayer) {
    if (canTradeNearby(actor, role)) {
      const trade = document.createElement('button');
      trade.type = 'button';
      trade.className = 'nearby-icon-btn nearby-trade';
      trade.title = t('ui.location.players.trade');
      trade.setAttribute('aria-label', t('ui.location.players.trade'));
      const tradeIcon =
        role === 'miner'
          ? '/assets/icons/professions/scavenger.png'
          : role === 'trader'
            ? '/assets/icons/professions/trader.png'
            : '/assets/icons/ui/stat_money.png';
      trade.append(
        spriteIcon([tradeIcon], '₮', 'nearby-trade-icon'),
      );
      trade.addEventListener('click', () => openNearbyTrade(actor, role, options, errorEl));
      action.append(trade);
    }
    const attack = document.createElement('button');
    attack.type = 'button';
    attack.className = 'nearby-icon-btn actor-attack nearby-attack';
    attack.title = t('ui.location.players.attack');
    attack.setAttribute('aria-label', t('ui.location.players.attack'));
    attack.setAttribute('aria-expanded', 'false');
    const attackIcon = document.createElement('img');
    attackIcon.className = 'nearby-attack-icon';
    attackIcon.src = '/assets/icons/ui/attack.png';
    attackIcon.alt = '';
    attack.append(attackIcon);

    const confirm = document.createElement('div');
    confirm.className = 'actor-confirm nearby-confirm hidden';
    const question = document.createElement('span');
    question.className = 'actor-question';
    question.textContent = t('ui.location.players.confirm', {
      name: displayName(actor),
      faction: t(actor.factionNameKey ?? ''),
      level: actor.level ?? 0,
    });
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn btn-secondary';
    cancel.textContent = t('ui.location.players.cancel');
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'btn btn-danger';
    go.textContent = t('ui.location.players.attack');

    attack.addEventListener('click', () => {
      confirm.classList.remove('hidden');
      attack.classList.add('hidden');
      attack.setAttribute('aria-expanded', 'true');
      // The nearby list is a 300px scroll box: on the bottom rows the question
      // and its two buttons land below the fold. Bring them into view instead
      // of leaving a "dead" attack click.
      requestAnimationFrame(() => {
        confirm.scrollIntoView?.({ block: 'nearest' });
        go.focus?.({ preventScroll: true });
      });
    });
    cancel.addEventListener('click', () => {
      confirm.classList.add('hidden');
      attack.classList.remove('hidden');
      attack.setAttribute('aria-expanded', 'false');
      attack.focus?.({ preventScroll: true });
    });
    go.addEventListener('click', async () => {
      go.disabled = true;
      cancel.disabled = true;
      errorEl.textContent = '';
      const res = actor.isAgent
        ? await attackWorldAgent(actor.id, getLang())
        : await attackLocationActor(actor.id, getLang());
      if (res.status === 201 && res.data?.battleId) {
        options.onBattle?.(res.data.battleId);
        return;
      }
      go.disabled = false;
      cancel.disabled = false;
      if (res.data?.error === 'agent_moved') {
        errorEl.textContent = t('ui.location.players.agent_moved');
        if (currentLocId) void pollNearby(currentLocId);
      } else {
        errorEl.textContent = t('ui.location.players.error');
      }
    });

    confirm.append(question, cancel, go);
    action.append(attack);
    row.append(badge, body, profession, action, confirm);
    return row;
  }

  row.append(badge, body, profession, action);
  return row;
}

// v0.34/v0.95: nearby trade modal for world agents and location actors.
// Traders sell ammo and medicine, miners sell resources and buy resource stacks
// from the player at a good price; advanced generic agents keep their offers.
/**
 * @param {NearbyActor} actor
 * @param {'raider' | 'corsair' | 'trader' | 'miner' | null} role
 * @param {NearbyOptions} options
 * @param {HTMLElement} errorEl
 */
async function openNearbyTrade(actor, role, options, errorEl) {
  errorEl.textContent = '';
  const isAgent = Boolean(actor.isAgent);
  const loadTrade = () =>
    isAgent ? getAgentTrade(actor.id) : getActorTrade(actor.id);
  const buyTrade = (/** @type {string} */ itemId) =>
    isAgent ? buyAgentTrade(actor.id, itemId) : buyActorTrade(actor.id, itemId);
  const sellTrade = (/** @type {number} */ inventoryId) =>
    isAgent ? sellAgentTrade(actor.id, inventoryId, 1) : sellActorTrade(actor.id, inventoryId, 1);

  const res = await loadTrade();
  if (res.status !== 200 || !res.data) {
    errorEl.textContent = t('ui.location.players.trade_error');
    return;
  }
  const overlay = document.createElement('div');
  overlay.className = 'npc-overlay trade-overlay';
  const dialog = document.createElement('div');
  dialog.className = 'npc-dialog trade-dialog';

  const title = document.createElement('h3');
  title.className = 'npc-name';
  const mode = res.data.mode ?? (role === 'miner' ? 'miner' : role === 'trader' ? 'trader' : 'generic');
  const tradeName = res.data.nameKey ? t(res.data.nameKey) : displayName(actor);
  title.textContent = t('ui.location.players.trade_title', {
    name: tradeName,
    level: res.data.level ?? actor.level ?? 0,
  });
  const modeEl = document.createElement('p');
  modeEl.className = 'trade-mode';
  modeEl.textContent = t(`ui.location.players.trade_mode.${mode}`);
  dialog.append(title, modeEl);

  const list = document.createElement('div');
  list.className = 'trade-list';
  const sellList = document.createElement('div');
  sellList.className = 'trade-sell-list';
  const message = document.createElement('p');
  message.className = 'trade-message';
  dialog.append(list, sellList, message);

  /** @param {any} data */
  const paint = (data) => {
    list.replaceChildren();
    const offers = data.offers ?? [];
    if (offers.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'trade-sell-empty';
      empty.textContent = t('ui.location.players.trade_empty');
      list.append(empty);
    }
    for (const offer of offers) {
      const row = document.createElement('div');
      row.className = 'trade-row';
      const icon = spriteIcon(
        offer.iconImage ? [offer.iconImage] : [],
        offer.type === 'consumable' ? '🧪' : '📦',
        'trade-icon',
      );
      const name = document.createElement('span');
      name.className = 'trade-name';
      name.textContent = t(offer.nameKey);
      const price = document.createElement('span');
      price.className = 'trade-price';
      price.textContent = t('ui.location.players.trade_price', { price: offer.price });
      const buy = document.createElement('button');
      buy.type = 'button';
      buy.className = 'btn trade-buy';
      buy.textContent = t('ui.location.players.trade_buy');
      buy.disabled = !offer.canBuy;
      buy.addEventListener('click', async () => {
        buy.disabled = true;
        const bought = await buyTrade(offer.itemId);
        if (bought.status === 200 && bought.data) {
          options.onCharacterUpdated?.(bought.data.character);
          options.onInventoryChanged?.();
          message.textContent = t('ui.location.players.trade_done', {
            name: t(offer.nameKey),
          });
          const again = await loadTrade();
          if (again.status === 200 && again.data) paint(again.data);
          return;
        }
        buy.disabled = false;
        message.textContent = t(`ui.location.players.trade_error`);
      });
      row.append(icon, name, price, buy);
      list.append(row);
    }

    sellList.replaceChildren();
    if (mode !== 'miner') return;
    const sellHead = document.createElement('p');
    sellHead.className = 'trade-sell-title';
    sellHead.textContent = t('ui.location.players.trade_sell_title');
    sellList.append(sellHead);
    const sellItems = data.sellItems ?? [];
    if (sellItems.length === 0) {
      const none = document.createElement('p');
      none.className = 'trade-sell-empty';
      none.textContent = t('ui.location.players.trade_no_resources');
      sellList.append(none);
      return;
    }
    for (const item of sellItems) {
      const row = document.createElement('div');
      row.className = 'trade-row trade-sell-row';
      const icon = spriteIcon(
        item.iconImage ? [item.iconImage] : [],
        '📦',
        'trade-icon',
      );
      const name = document.createElement('span');
      name.className = 'trade-name';
      name.textContent = `${t(item.nameKey)} ×${item.qty}`;
      const price = document.createElement('span');
      price.className = 'trade-price';
      price.textContent = t('ui.location.players.trade_sell_price', { price: item.price });
      const sell = document.createElement('button');
      sell.type = 'button';
      sell.className = 'btn trade-sell-btn';
      sell.textContent = t('ui.location.players.trade_sell_button');
      sell.addEventListener('click', async () => {
        sell.disabled = true;
        const sold = await sellTrade(item.inventoryId);
        if (sold.status === 200 && sold.data) {
          options.onCharacterUpdated?.(sold.data.character);
          options.onInventoryChanged?.();
          message.textContent = t('ui.location.players.trade_sell_done', {
            name: t(item.nameKey),
            n: 1,
            price: sold.data.price,
          });
          const again = await loadTrade();
          if (again.status === 200 && again.data) paint(again.data);
          return;
        }
        sell.disabled = false;
        message.textContent = t('ui.location.players.trade_error');
      });
      row.append(icon, name, price, sell);
      sellList.append(row);
    }
  };
  paint(res.data);

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn-secondary';
  close.textContent = t('ui.location.players.trade_close');
  close.addEventListener('click', () => overlay.remove());
  dialog.append(close);
  overlay.append(dialog);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) overlay.remove();
  });
  document.body.append(overlay);
}

const MAX_COLLAPSED = 12;

/** @param {NearbyLocation} loc */
function buildLocationBrief(loc) {
  const brief = document.createElement('div');
  brief.className = 'nearby-brief';

  const title = document.createElement('p');
  title.className = 'nearby-title';
  title.textContent = t('ui.location.brief.title');
  brief.append(title);

  const lines = [];
  const controllerId = loc.activeControllerId ?? loc.controllingFaction;
  if (loc.freeCity) {
    lines.push(t('ui.map.free_city'));
  } else if (controllerId) {
    lines.push(t('ui.location.faction_control', {
      faction: t(`faction.${controllerId}.name`),
    }));
  }
  if (Number(loc.garrison) > 0) {
    lines.push(t('ui.location.garrison', { count: loc.garrison ?? 0 }));
  }
  lines.push(t('ui.location.danger', {
    level: loc.effectiveDangerLevel ?? loc.dangerLevel ?? 0,
  }));

  const services = [];
  if (loc.shopId) services.push(t('ui.map.service.shop'));
  if (loc.npcIds?.length) {
    services.push(t('ui.map.service.npcs_count', { n: loc.npcIds.length }));
  }
  if (loc.contractBoard) services.push(t('ui.map.service.contracts'));
  if (loc.missionOffice) services.push(t('ui.location.button.missions'));
  if (loc.type === 'city') services.push(t('ui.map.service.workshop'));
  if (loc.id === 'zarya') services.push(t('ui.map.service.arena'));
  if (services.length > 0) {
    lines.push(t('ui.map.tooltip.services', { services: services.join(' · ') }));
  }

  if (loc.activeBattles?.length) {
    lines.push(t('ui.location.brief.battle', { n: loc.activeBattles.length }));
  }
  if (loc.caravans?.length) {
    lines.push(t('ui.location.brief.caravans', { n: loc.caravans.length }));
  }

  for (const text of lines) {
    const line = document.createElement('p');
    line.className = 'nearby-brief-line';
    line.textContent = text;
    brief.append(line);
  }

  if (loc.event) {
    const event = document.createElement('p');
    event.className = 'nearby-brief-line nearby-brief-event';
    event.textContent = t('ui.location.brief.event', {
      event: t(loc.event.nameKey),
    });
    event.title = t(loc.event.descriptionKey);
    brief.append(event);
  }

  return brief;
}

/**
 * @param {NearbyActor} actor
 * @returns {number}
 */
function actorRank(actor) {
  if (actor.isPlayer) return 0;
  if (actor.isLan) return 1;
  if (actor.archetype === 'faction') return 2;
  if (actor.archetype === 'corsair') return 3;
  return 4;
}

/** Renders the current location's people into the right rail. */
/**
 * @param {NearbyLocation} loc
 * @param {NearbyOptions} [options]
 */
export async function renderNearbyPanel(loc, options = {}) {
  currentLocId = loc?.id ?? null;
  currentOptions = options;
  lastSignature = loc ? nearbySignature(loc) : '';
  expanded = false;
  if (!loc) {
    stopNearbyRefresh();
    return;
  }
  await paintNearbyPanel(loc, options);
  if (currentLocId === loc.id) startNearbyRefresh(loc.id);
}

/**
 * Compact role summary above the list: raiders/corsairs mean a good fight,
 * traders sell ammo/medicine, miners trade resources at a good price.
 * @param {NearbyActor[]} ordered
 * @returns {HTMLElement | null}
 */
function buildOpportunities(ordered) {
  let fight = 0;
  let trader = 0;
  let miner = 0;
  for (const actor of ordered) {
    if (actor.isPlayer || actor.isLan) continue;
    const role = actorNearbyRole(actor);
    if (role === 'raider' || role === 'corsair') fight += 1;
    else if (role === 'trader') trader += 1;
    else if (role === 'miner') miner += 1;
  }
  if (fight === 0 && trader === 0 && miner === 0) return null;
  const wrap = document.createElement('div');
  wrap.className = 'nearby-opportunities';
  /** @type {Array<{ key: 'fight' | 'trader' | 'miner', count: number, role: 'raider' | 'trader' | 'miner', icon: string }>} */
  const defs = [
    { key: 'fight', count: fight, role: 'raider', icon: '/assets/icons/ui/attack.png' },
    { key: 'trader', count: trader, role: 'trader', icon: '/assets/icons/professions/trader.png' },
    { key: 'miner', count: miner, role: 'miner', icon: '/assets/icons/professions/scavenger.png' },
  ];
  for (const def of defs) {
    if (def.count <= 0) continue;
    const chip = document.createElement('span');
    chip.className = `nearby-opportunity opportunity-${def.key}`;
    chip.dataset.opportunity = def.key;
    chip.title = t(roleHintKey(def.role));
    chip.append(
      spriteIcon([def.icon], '•', 'nearby-opportunity-icon'),
      document.createTextNode(t(`ui.location.players.opportunity.${def.key}`, { n: def.count })),
    );
    wrap.append(chip);
  }
  return wrap;
}

/**
 * @param {NearbyLocation} loc
 * @param {NearbyOptions} [options]
 */
async function paintNearbyPanel(loc, options = {}) {
  const mine = ++generation;
  const { status: reputationStatus, data: reputationData } = await getFactionState()
    .catch(() => ({ status: 0, data: null }));
  if (mine !== generation) return;
  const reputationByFaction = new Map(
    (reputationStatus === 200 ? reputationData?.factions ?? [] : [])
      .map((/** @type {any} */ faction) => [faction.id, faction.reputation ?? 0]),
  );

  const players = loc.player
    ? [loc.player, ...(loc.lanPlayers ?? []), ...(loc.agents ?? []), ...(loc.actors ?? [])]
    : [...(loc.lanPlayers ?? []), ...(loc.agents ?? []), ...(loc.actors ?? [])];
  const ordered = [...players].sort((a, b) => actorRank(a) - actorRank(b));

  const rail = ensureRightRail();
  const panel = document.createElement('section');
  panel.className = 'nearby-panel';
  panel.append(buildLocationBrief(loc));

  const title = document.createElement('button');
  title.type = 'button';
  title.className = 'nearby-title nearby-title-link';
  title.textContent = `${t('ui.location.players.title')} · ${players.length}`;
  const onOpenLocation = options.onOpenLocation;
  if (onOpenLocation) {
    title.title = t('ui.nav.location');
    title.addEventListener('click', () => onOpenLocation(loc.id));
  } else {
    title.disabled = true;
  }

  const list = document.createElement('div');
  list.className = 'nearby-list';
  bindTooltip(list);

  const errorEl = document.createElement('p');
  errorEl.className = 'nearby-error';

  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'nearby-more';
  more.hidden = ordered.length <= MAX_COLLAPSED;

  const paintRows = () => {
    list.replaceChildren();
    if (ordered.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'nearby-empty';
      empty.textContent = t('ui.location.players.empty');
      list.append(empty);
      more.hidden = true;
      return;
    }
    const visible = expanded ? ordered : ordered.slice(0, MAX_COLLAPSED);
    for (const actor of visible) {
      list.append(buildRow(actor, loc, options, errorEl, reputationByFaction));
    }
    more.hidden = ordered.length <= MAX_COLLAPSED;
    more.textContent = expanded
      ? t('ui.location.players.show_less')
      : t('ui.location.players.show_all', { n: ordered.length });
  };

  more.addEventListener('click', () => {
    expanded = !expanded;
    paintRows();
  });

  paintRows();
  const opportunities = buildOpportunities(ordered);
  panel.append(title);
  if (opportunities) panel.append(opportunities);
  panel.append(list, more, errorEl);
  rail.nearby.replaceChildren(panel);
  // v0.90: the city status card is rigidly attached to the characters panel in
  // the fixed rail; it no longer pushes the scene and commands into scroll.
  if (loc.type === 'city' && loc.city) {
    rail.nearby.append(
      buildCityPanel(loc, { onBattle: options.onBattle }),
    );
  }
  panelEl = panel;

  if (!panel.isConnected) return;
}
