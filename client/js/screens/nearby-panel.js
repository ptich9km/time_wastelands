// v0.7: compact "Players nearby" panel in the shared right rail.
// Real LAN players can be helped if they are already fighting on the ally
// side; generated stubs can be attacked from here.

import { attackLocationActor, attackWorldAgent, buyAgentTrade, getAgentTrade, getFactionState, getLocation, joinBattle } from '../api.js';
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
 * @property {string} [factionId]
 * @property {string} [factionNameKey]
 * @property {string} [archetype]
 * @property {string} [profession]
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
 * @property {number} [refreshMs]
 */

/** @type {HTMLElement | null} */
let panelEl = null;
/** @type {HTMLElement | null} */
let tooltipEl = null;
let generation = 0;

// v0.37-fix: the panel refreshes itself so a simulated player or a real LAN
// character that walks in appears without a screen change.
export const NEARBY_REFRESH_MS = 10_000;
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

  const name = document.createElement('div');
  name.className = 'actor-name nearby-name';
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
  name.append(dot, document.createTextNode(displayName(actor)));
  if (actor.isPlayer) {
    const you = document.createElement('span');
    you.className = 'actor-you';
    you.textContent = ` ${t('ui.location.players.you')}`;
    name.append(you);
  } else if (actor.isLan) {
    const lan = document.createElement('span');
    lan.className = 'actor-lan';
    lan.textContent = ` ${t('ui.location.players.lan')}`;
    name.append(lan);
  } else if (actor.isAgent) {
    const ai = document.createElement('span');
    ai.className = 'actor-agent';
    ai.textContent = ` ${t('ui.location.players.agent')}`;
    name.append(ai);
  }
  if (actor.outlaw) {
    const outlaw = document.createElement('span');
    outlaw.className = 'actor-outlaw-label';
    outlaw.textContent = ` ${t('ui.location.players.outlaw_short')}`;
    name.append(outlaw);
  }

  const meta = document.createElement('div');
  meta.className = 'actor-meta nearby-meta';
  meta.textContent = t('ui.location.players.meta', { level: actor.level ?? 0 });

  body.append(name, meta);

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
  if (actor.outlaw) tooltip.push(t('ui.location.players.outlaw'));
  tooltip.push(
    `${t('ui.location.players.meta', { level: actor.level ?? 0 })} · ${status}`,
  );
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
        help.className = 'btn btn-secondary nearby-help';
        help.append(spriteIcon(
          ['/assets/icons/ui/help.png'],
          '🤝',
          'nearby-help-icon',
        ));
        const helpLabel = document.createElement('span');
        helpLabel.textContent = t('ui.location.players.help');
        help.append(helpLabel);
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
    if (actor.isAgent && actor.advanced) {
      const trade = document.createElement('button');
      trade.type = 'button';
      trade.className = 'btn btn-secondary nearby-trade';
      trade.textContent = t('ui.location.players.trade');
      trade.addEventListener('click', () => openAgentTrade(actor, options, errorEl));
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

// v0.34: advanced agents sell four items at double the base price.
/**
 * @param {NearbyActor} agent
 * @param {NearbyOptions} options
 * @param {HTMLElement} errorEl
 */
async function openAgentTrade(agent, options, errorEl) {
  errorEl.textContent = '';
  const res = await getAgentTrade(agent.id);
  if (res.status !== 200 || !res.data) {
    errorEl.textContent = t(`ui.location.players.trade_error`);
    return;
  }
  const overlay = document.createElement('div');
  overlay.className = 'npc-overlay trade-overlay';
  const dialog = document.createElement('div');
  dialog.className = 'npc-dialog trade-dialog';

  const title = document.createElement('h3');
  title.className = 'npc-name';
  title.textContent = `${t('ui.location.players.trade_title', {
    name: t(res.data.nameKey),
    level: res.data.level,
  })}`;
  dialog.append(title);

  const list = document.createElement('div');
  list.className = 'trade-list';
  const message = document.createElement('p');
  message.className = 'trade-message';
  dialog.append(list, message);

  /** @param {any[]} offers */
  const paint = (offers) => {
    list.replaceChildren();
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
        const bought = await buyAgentTrade(agent.id, offer.itemId);
        if (bought.status === 200 && bought.data) {
          options.onCharacterUpdated?.(bought.data.character);
          message.textContent = t('ui.location.players.trade_done', {
            name: t(offer.nameKey),
          });
          const again = await getAgentTrade(agent.id);
          if (again.status === 200 && again.data) paint(again.data.offers);
          return;
        }
        buy.disabled = false;
        message.textContent = t(`ui.location.players.trade_error`);
      });
      row.append(icon, name, price, buy);
      list.append(row);
    }
  };
  paint(res.data.offers ?? []);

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
  panel.append(title, list, more, errorEl);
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
