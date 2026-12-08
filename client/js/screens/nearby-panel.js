// v0.7: compact "Players nearby" panel in the shared right rail.
// Real LAN players can be helped if they are already fighting on the ally
// side; generated stubs can be attacked from here.

import { attackLocationActor, getFactionState, joinBattle } from '../api.js';
import { getLang, t } from '../i18n.js';
import { spriteIcon } from '../icons.js';
import { professionIconElement } from '../profession-icons.js';
import { ensureRightRail } from './right-rail.js';

let panelEl = null;
let tooltipEl = null;
let generation = 0;

export function disposeNearbyPanel() {
  generation += 1;
  panelEl?.remove();
  panelEl = null;
  tooltipEl?.remove();
  tooltipEl = null;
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

function bindTooltip(list) {
  const tooltip = ensureTooltip();
  list.addEventListener('mouseover', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const row = target?.closest('.nearby-row');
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

function displayName(actor) {
  if (actor.isPlayer || actor.isLan) return actor.name;
  return t(actor.nameKey);
}

function battleForActor(loc, actor) {
  const battles = loc.activeBattles ?? (loc.activeBattle ? [loc.activeBattle] : []);
  for (const battle of battles) {
    const participant = (battle.participants ?? []).find(
      (entry) => Number(entry.characterId) === Number(actor.id),
    );
    if (participant) return { battle, participant };
  }
  return null;
}

function buildRow(actor, loc, options, errorEl, reputationByFaction) {
  const row = document.createElement('div');
  row.className = `actor-row nearby-row${
    actor.isPlayer ? ' actor-self' : ''
  }${actor.isLan ? ' actor-lan-row' : ''}`;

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
  badge.title = t(actor.factionNameKey);

  const body = document.createElement('div');
  body.className = 'nearby-body';

  const name = document.createElement('div');
  name.className = 'actor-name nearby-name';
  name.textContent = displayName(actor);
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
  }

  const meta = document.createElement('div');
  meta.className = 'actor-meta nearby-meta';
  meta.textContent = t('ui.location.players.meta', { level: actor.level });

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
      ? t(actor.factionNameKey)
      : `${t(actor.factionNameKey)} · ${t('ui.location.players.reputation', { rep: reputation })}`,
  );
  if (actor.profession) tooltip.push(t(`profession.${actor.profession}.name`));
  tooltip.push(`${t('ui.location.players.meta', { level: actor.level })} · ${status}`);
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
    const attack = document.createElement('button');
    attack.type = 'button';
    attack.className = 'nearby-icon-btn actor-attack nearby-attack';
    attack.title = t('ui.location.players.attack');
    attack.setAttribute('aria-label', t('ui.location.players.attack'));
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
      faction: t(actor.factionNameKey),
      level: actor.level,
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
    });
    cancel.addEventListener('click', () => {
      confirm.classList.add('hidden');
      attack.classList.remove('hidden');
    });
    go.addEventListener('click', async () => {
      go.disabled = true;
      cancel.disabled = true;
      errorEl.textContent = '';
      const res = await attackLocationActor(actor.id, getLang());
      if (res.status === 201 && res.data?.battleId) {
        options.onBattle?.(res.data.battleId);
        return;
      }
      go.disabled = false;
      cancel.disabled = false;
      errorEl.textContent = t('ui.location.players.error');
    });

    action.append(attack);
    row.append(badge, body, profession, action, confirm);
    return row;
  }

  row.append(badge, body, profession, action);
  return row;
}

const MAX_COLLAPSED = 12;

function buildLocationBrief(loc) {
  const brief = document.createElement('div');
  brief.className = 'nearby-brief';

  const title = document.createElement('p');
  title.className = 'nearby-title';
  title.textContent = t('ui.location.brief.title');
  brief.append(title);

  const lines = [];
  if (loc.freeCity) {
    lines.push(t('ui.map.free_city'));
  } else if (loc.controllingFaction) {
    lines.push(t('ui.location.faction_control', {
      faction: t(`faction.${loc.controllingFaction}.name`),
    }));
  }
  lines.push(t('ui.location.danger', {
    level: loc.effectiveDangerLevel ?? loc.dangerLevel,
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

function actorRank(actor) {
  if (actor.isPlayer) return 0;
  if (actor.isLan) return 1;
  if (actor.archetype === 'faction') return 2;
  if (actor.archetype === 'corsair') return 3;
  return 4;
}

/** Renders the current location's people into the right rail. */
export async function renderNearbyPanel(loc, options = {}) {
  const mine = ++generation;
  const { status: reputationStatus, data: reputationData } = await getFactionState()
    .catch(() => ({ status: 0, data: null }));
  if (mine !== generation) return;
  const reputationByFaction = new Map(
    (reputationStatus === 200 ? reputationData?.factions ?? [] : [])
      .map((faction) => [faction.id, faction.reputation ?? 0]),
  );

  const players = loc.player
    ? [loc.player, ...(loc.lanPlayers ?? []), ...(loc.actors ?? [])]
    : [...(loc.lanPlayers ?? []), ...(loc.actors ?? [])];
  const ordered = [...players].sort((a, b) => actorRank(a) - actorRank(b));

  const rail = ensureRightRail();
  const panel = document.createElement('section');
  panel.className = 'nearby-panel';
  panel.append(buildLocationBrief(loc));

  const title = document.createElement('button');
  title.type = 'button';
  title.className = 'nearby-title nearby-title-link';
  title.textContent = `${t('ui.location.players.title')} · ${players.length}`;
  if (options.onOpenLocation) {
    title.title = t('ui.nav.location');
    title.addEventListener('click', () => options.onOpenLocation());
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
  let expanded = false;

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
  panelEl = panel;

  if (!panel.isConnected) return;
}
