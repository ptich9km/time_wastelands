// Stage 3: world map screen — 20x20 grid with fog of war.

import { getWorld, travel } from '../api.js';
import { loadDungeons } from '../dungeon-catalog.js';
import { getLang, t } from '../i18n.js';

export const TYPE_ICONS = {
  city: '🏙️',
  waste: '🌫️',
  ruins: '🏚️',
  mine: '⛏️',
  road: '🛤️',
  camp: '🏕️',
};

// Base travel animation duration by connection type (matches the server).
export const TRAVEL_TIME_MS = { road: 900, plain: 1500 };

// v0.6-LAN3: map markers. Keep the icons small and text short; the tooltip
// carries the full event/faction/battle details.
const EVENT_ICONS = { danger: '⚠', loot: '💰', calm: '☀', mystery: '❓' };
const SERVICE_DEFS = [
  ['shop', '🛒', 'ui.map.service.shop'],
  ['bank', '🏦', 'ui.map.service.bank'],
  ['contracts', '📜', 'ui.map.service.contracts'],
  ['workshop', '🛠', 'ui.map.service.workshop'],
  ['arena', '🎯', 'ui.map.service.arena'],
  ['dungeon', '💀', 'ui.map.service.dungeon'],
];

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Runs a travel request with the "on the way" animation.
// Returns { status, data } after at least baseTimeMs has passed.
export async function travelWithProgress(progressEl, toId, name, baseTimeMs) {
  progressEl.replaceChildren();
  progressEl.classList.add('active');
  const label = document.createElement('span');
  label.className = 'bar-label';
  label.textContent = t('ui.travel.progress', { name });
  const fill = document.createElement('div');
  fill.className = 'travel-progress-fill';
  fill.style.transitionDuration = `${baseTimeMs}ms`;
  progressEl.append(fill, label);
  // Force a reflow so the width transition actually animates.
  void fill.offsetWidth;
  fill.style.width = '100%';
  const [result] = await Promise.all([travel(toId, getLang()), delay(baseTimeMs)]);
  progressEl.classList.remove('active');
  progressEl.replaceChildren();
  // Stage 7: an encounter flashes a notice before the battle screen opens.
  if (result.status === 200 && result.data?.battle) {
    const participants = result.data.battle.participants ?? [];
    const key = result.data?.ambush
      ? 'ui.travel.ambush'
      : participants.some((p) => p.isGolden)
        ? 'ui.travel.encounter_golden'
        : participants.some((p) => p.isElite)
          ? 'ui.travel.encounter_elite'
          : 'ui.travel.encounter';
    const notice = document.createElement('span');
    notice.className = 'bar-label';
    notice.textContent = t(key, result.data?.ambush
      ? { name: t(result.data.ambush.nameKey) }
      : {});
    progressEl.append(notice);
    await delay(800);
    progressEl.replaceChildren();
  }
  return result;
}

// options: { onCharacter(), onLocation(id), onTraveled(travelResult) }
export function renderMap(root, options) {
  const wrap = document.createElement('div');
  wrap.className = 'map-screen';

  const head = document.createElement('div');
  head.className = 'map-head';
  const title = document.createElement('h2');
  title.className = 'map-title';
  title.textContent = t('ui.map.title');
  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const charBtn = document.createElement('button');
  charBtn.className = 'btn btn-secondary';
  charBtn.textContent = t('ui.map.button.character');
  charBtn.addEventListener('click', () => options.onCharacter());
  const locBtn = document.createElement('button');
  locBtn.className = 'btn btn-secondary';
  locBtn.textContent = t('ui.map.button.location');
  const refreshBtn = document.createElement('button');
  refreshBtn.className = 'btn btn-secondary';
  refreshBtn.textContent = t('ui.map.button.refresh');
  refreshBtn.addEventListener('click', () => renderMap(root, options));
  buttons.append(refreshBtn, locBtn, charBtn);
  head.append(title, buttons);

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';

  const progressEl = document.createElement('div');
  progressEl.className = 'travel-progress';

  const gridWrap = document.createElement('div');
  gridWrap.className = 'map-grid-wrap';
  const grid = document.createElement('div');
  grid.className = 'map-grid';
  gridWrap.append(grid);
  const legend = document.createElement('div');
  legend.className = 'map-legend';

  wrap.append(head, errorEl, progressEl, gridWrap, legend);
  root.replaceChildren(wrap);

  function legendGroup(titleKey, entries) {
    const group = document.createElement('div');
    group.className = 'map-legend-group';
    const title = document.createElement('span');
    title.className = 'map-legend-title';
    title.textContent = t(titleKey);
    group.append(title);
    for (const entry of entries) {
      const item = document.createElement('span');
      item.className = 'map-legend-item';
      const icon = document.createElement('span');
      icon.className = `map-legend-icon ${entry.className ?? ''}`;
      icon.textContent = entry.icon;
      const label = document.createElement('span');
      label.textContent = entry.label;
      item.append(icon, label);
      group.append(item);
    }
    return group;
  }

  legend.append(
    legendGroup('ui.map.legend.factions', [
      { icon: '☭', label: t('faction.soviet.name'), className: 'faction-soviet' },
      { icon: '🦅', label: t('faction.usa.name'), className: 'faction-usa' },
      { icon: '⚕', label: t('faction.europe.name'), className: 'faction-europe' },
      { icon: '🐉', label: t('faction.china.name'), className: 'faction-china' },
      { icon: '•', label: t('ui.map.legend.neutral'), className: 'faction-neutral' },
      { icon: '🏳', label: t('ui.map.free_city'), className: 'faction-neutral' },
    ]),
    legendGroup('ui.map.legend.events', [
      { icon: EVENT_ICONS.danger, label: t('ui.map.legend.event.danger') },
      { icon: EVENT_ICONS.loot, label: t('ui.map.legend.event.loot') },
      { icon: EVENT_ICONS.calm, label: t('ui.map.legend.event.calm') },
      { icon: EVENT_ICONS.mystery, label: t('ui.map.legend.event.mystery') },
      { icon: '⚔', label: t('ui.map.legend.battle') },
    ]),
    legendGroup('ui.map.legend.places', [
      { icon: '🛒', label: t('ui.map.service.shop') },
      { icon: '🏦', label: t('ui.map.service.bank') },
      { icon: '📜', label: t('ui.map.service.contracts') },
      { icon: '🛠', label: t('ui.map.service.workshop') },
      { icon: '🎯', label: t('ui.map.service.arena') },
      { icon: '💀', label: t('ui.map.service.dungeon') },
    ]),
  );

  (async () => {
    const { status, data } = await getWorld();
    if (status !== 200) {
      errorEl.textContent = t('ui.error.data');
      return;
    }
    const byCell = new Map();
    for (const loc of data.locations) {
      byCell.set(`${loc.coords.x},${loc.coords.y}`, loc);
    }
    // v0.2-C2b: a small marker over locations that have a dungeon entrance.
    // v0.2-C2b-fix: the catalog comes from the server, not a client copy.
    const catalog = await loadDungeons();
    const dungeonByLocation = new Map(catalog.map((d) => [d.locationId, d]));
    const current = data.locations.find((l) => l.id === data.current);
    const adjacent = new Set((current?.connections ?? []).map((c) => c.to));
    locBtn.addEventListener('click', () => options.onLocation(data.current));

    let traveling = false;
    const onCellClick = async (loc) => {
      if (traveling) return;
      errorEl.textContent = '';
      if (loc.id === data.current) {
        options.onLocation(loc.id);
        return;
      }
      if (!loc.isVisible || !adjacent.has(loc.id)) return;
      traveling = true;
      const conn = current.connections.find((c) => c.to === loc.id);
      const name = t(loc.nameKey);
      const result = await travelWithProgress(
        progressEl,
        loc.id,
        name,
        TRAVEL_TIME_MS[conn?.type] ?? TRAVEL_TIME_MS.plain,
      );
      traveling = false;
      if (result.status === 200) {
        options.onTraveled(result.data);
      } else {
        const code = result.data?.error ?? 'unknown_location';
        errorEl.textContent =
          code === 'active_dungeon_run'
            ? t('ui.dungeon.error.active_dungeon_run')
            : t(`ui.map.error.${code}`);
      }
    };

    const frag = document.createDocumentFragment();
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 20; x++) {
        const cell = document.createElement('div');
        cell.className = 'map-hex';
        const loc = byCell.get(`${x},${y}`);
        if (!loc || !loc.isVisible) {
          cell.classList.add('fog');
        } else {
          cell.classList.add('visible');
          cell.dataset.faction = loc.controllingFaction ?? 'neutral';
          if (loc.freeCity) cell.dataset.freeCity = 'true';
          cell.textContent = loc.freeCity
            ? '🏳'
            : TYPE_ICONS[loc.type] ?? '❓';
          const dungeonHere = dungeonByLocation.get(loc.id);
          const lines = [
            t('ui.map.tooltip', {
              name: t(loc.nameKey),
              level: `${loc.levelRange[0]}–${loc.levelRange[1]}`,
              danger: loc.effectiveDangerLevel ?? loc.dangerLevel,
            }),
          ];
          if (loc.faction) {
            lines.push(
              t('ui.map.tooltip.faction', { faction: t(loc.faction.nameKey) }),
            );
          }
          if (loc.freeCity) lines.push(t('ui.map.free_city'));
          if (loc.event) {
            lines.push(
              t('ui.map.tooltip.event', {
                event: t(loc.event.nameKey),
                desc: t(loc.event.descriptionKey),
              }),
            );
            const badge = document.createElement('span');
            badge.className = `map-marker map-marker-event tone-${loc.event.tone}`;
            badge.textContent = EVENT_ICONS[loc.event.tone] ?? '?';
            badge.title = `${t(loc.event.nameKey)} — ${t(loc.event.descriptionKey)}`;
            cell.append(badge);
          }
          if (loc.activeBattle) {
            const battle = loc.activeBattle;
            lines.push(
              t('ui.map.tooltip.battle', {
                host: battle.hostName || '—',
                n: battle.players,
              }),
            );
            const badge = document.createElement('span');
            badge.className = 'map-marker map-marker-battle';
            badge.textContent = '⚔';
            badge.title = t('ui.map.tooltip.battle', {
              host: battle.hostName || '—',
              n: battle.players,
            });
            cell.append(badge);
          }

          const services = loc.services ?? {};
          const serviceItems = SERVICE_DEFS.filter(([key]) => services[key]);
          if (services.npcCount > 0) {
            serviceItems.push(['npcs', '👥', 'ui.map.service.npcs']);
          }
          if (serviceItems.length > 0) {
            const row = document.createElement('span');
            row.className = 'map-services';
            for (const [key, icon, labelKey] of serviceItems.slice(0, 5)) {
              const service = document.createElement('span');
              service.className = `map-service map-service-${key}`;
              service.textContent = icon;
              service.title =
                key === 'dungeon' && dungeonHere
                  ? t(dungeonHere.nameKey)
                  : key === 'npcs'
                    ? t('ui.map.service.npcs_count', { n: services.npcCount })
                    : t(labelKey);
              row.append(service);
            }
            if (serviceItems.length > 5) {
              const more = document.createElement('span');
              more.className = 'map-service map-service-more';
              more.textContent = `+${serviceItems.length - 5}`;
              row.append(more);
            }
            cell.append(row);
            lines.push(
              t('ui.map.tooltip.services', {
                services: serviceItems
                  .map(([key, , labelKey]) =>
                    key === 'npcs'
                      ? t('ui.map.service.npcs_count', { n: services.npcCount })
                      : t(labelKey),
                  )
                  .join(', '),
              }),
            );
          }
          cell.title = lines.join('\n');
          cell.setAttribute('aria-label', lines.join('. '));
          cell.addEventListener('click', () => onCellClick(loc));
          if (loc.id === data.current) {
            cell.classList.add('current');
          }
        }
        frag.append(cell);
      }
    }
    grid.replaceChildren(frag);
  })();
}
