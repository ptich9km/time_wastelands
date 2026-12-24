// v0.6: read-only world chronicle. It combines live location events, active
// mine bosses and battles with the server's append-only GM feed.

import { getFeed } from '../api.js';
import { t } from '../i18n.js';

/** @type {ReturnType<typeof setInterval> | null} */
let refreshTimer = null;

export function disposeFeedScreen() {
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = null;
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

/**
 * @param {Element} parent
 * @param {string} className
 * @param {string} title
 * @param {string} detail
 * @param {string} [meta]
 */
function addRow(parent, className, title, detail, meta) {
  const row = document.createElement('div');
  row.className = `feed-row ${className}`;
  const head = document.createElement('div');
  head.className = 'feed-row-head';
  const name = document.createElement('strong');
  name.textContent = title;
  head.append(name);
  if (meta) {
    const when = document.createElement('span');
    when.className = 'feed-row-time';
    when.textContent = meta;
    head.append(when);
  }
  row.append(head);
  if (detail) {
    const text = document.createElement('p');
    text.className = 'feed-row-detail';
    text.textContent = detail;
    row.append(text);
  }
  parent.append(row);
}

/**
 * @param {string} title
 * @param {string} emptyKey
 * @returns {{ block: HTMLElement, body: HTMLElement, empty: HTMLElement }}
 */
function section(title, emptyKey) {
  const block = document.createElement('section');
  block.className = 'feed-section panel';
  const heading = document.createElement('h3');
  heading.className = 'feed-section-title';
  heading.textContent = title;
  const body = document.createElement('div');
  body.className = 'feed-section-body';
  const empty = document.createElement('p');
  empty.className = 'feed-empty';
  empty.textContent = t(emptyKey);
  block.append(heading, body);
  return { block, body, empty };
}

/** @typedef {{ kind?: string, payload?: Record<string, any> }} FeedEntry */

/**
 * @param {FeedEntry} entry
 * @returns {string | null}
 */
function feedText(entry) {
  const payload = entry.payload ?? {};
  if (entry.kind === 'gm_event') {
    const nameKey = typeof payload.nameKey === 'string' ? payload.nameKey : '';
    const descriptionKey =
      typeof payload.descriptionKey === 'string' ? payload.descriptionKey : '';
    return nameKey && descriptionKey ? `${t(nameKey)} — ${t(descriptionKey)}` : null;
  }
  if (entry.kind === 'mine_boss_spawned') {
    const mine =
      typeof payload.dungeonNameKey === 'string'
        ? t(payload.dungeonNameKey)
        : t('ui.feed.unknown_mine');
    return t('ui.feed.boss_spawned', { mine });
  }
  if (entry.kind === 'mine_boss_killed') {
    const mine =
      typeof payload.dungeonNameKey === 'string'
        ? t(payload.dungeonNameKey)
        : t('ui.feed.unknown_mine');
    const killer =
      typeof payload.killer === 'string' && payload.killer
        ? payload.killer
        : t('ui.feed.unknown_player');
    return t('ui.feed.boss_killed', { mine, killer });
  }
  if (entry.kind === 'agent_move') {
    const name = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    const from = typeof payload.fromLocationNameKey === 'string'
      ? t(payload.fromLocationNameKey)
      : '';
    const to = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return name && to ? t('ui.feed.agent_move', { name, from, to }) : null;
  }
  if (entry.kind === 'agent_sale') {
    const name = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    const item = typeof payload.itemNameKey === 'string' ? t(payload.itemNameKey) : '';
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return name && item ? t('ui.feed.agent_sale', { name, item, location }) : null;
  }
  if (entry.kind === 'agent_kill') {
    const name = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    const target = typeof payload.targetNameKey === 'string'
      ? t(payload.targetNameKey)
      : typeof payload.targetName === 'string'
        ? payload.targetName
        : '';
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return name && target ? t('ui.feed.agent_kill', { name, target, location }) : null;
  }
  if (entry.kind === 'achievement_unlocked') {
    const name = typeof payload.characterName === 'string' && payload.characterName
      ? payload.characterName
      : t('ui.feed.unknown_player');
    const achievement = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    return name && achievement
      ? t('ui.feed.achievement_unlocked', {
          name,
          achievement,
          reward: typeof payload.reward === 'number' ? payload.reward : 0,
        })
      : null;
  }
  if (entry.kind === 'player_kill') {
    const killer = typeof payload.killerName === 'string' && payload.killerName
      ? payload.killerName
      : t('ui.feed.unknown_player');
    const target = typeof payload.targetNameKey === 'string'
      ? t(payload.targetNameKey)
      : typeof payload.targetName === 'string' && payload.targetName
        ? payload.targetName
        : t('ui.feed.unknown_target');
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : typeof payload.locationId === 'string'
        ? t(`location.${payload.locationId}.name`)
        : t('ui.feed.unknown_location');
    return t('ui.feed.player_kill', { killer, target, location });
  }
  if (entry.kind === 'agent_death') {
    const name = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return name ? t('ui.feed.agent_death', { name, location }) : null;
  }
  if (entry.kind === 'agent_respawn') {
    const name = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return name ? t('ui.feed.agent_respawn', { name, location }) : null;
  }
  if (entry.kind === 'agent_buy') {
    const name = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    const item = typeof payload.itemNameKey === 'string' ? t(payload.itemNameKey) : '';
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return name && item ? t('ui.feed.agent_buy', { name, item, location }) : null;
  }
  if (entry.kind === 'bounty_issued') {
    const target = typeof payload.characterName === 'string' && payload.characterName
      ? payload.characterName
      : t('ui.feed.unknown_player');
    const hunter = typeof payload.hunterNameKey === 'string'
      ? t(payload.hunterNameKey)
      : t('ui.feed.unknown_target');
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : t('ui.feed.unknown_location');
    return t('ui.feed.bounty_issued', {
      target,
      hunter,
      location,
      reward: payload.reward ?? 0,
    });
  }
  if (entry.kind === 'bounty_killed') {
    const target = typeof payload.characterName === 'string' && payload.characterName
      ? payload.characterName
      : t('ui.feed.unknown_player');
    const hunter = typeof payload.hunterNameKey === 'string'
      ? t(payload.hunterNameKey)
      : t('ui.feed.unknown_target');
    return t('ui.feed.bounty_killed', {
      target,
      hunter,
      reward: payload.reward ?? 0,
    });
  }
  if (entry.kind === 'agent_order') {
    const name = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    const item = typeof payload.itemNameKey === 'string' ? t(payload.itemNameKey) : '';
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return name
      ? t('ui.feed.agent_order', {
          name,
          item,
          qty: payload.qty ?? 1,
          price: payload.price ?? 0,
          location,
        })
      : null;
  }
  if (entry.kind === 'agent_wipe') {
    const name = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return name ? t('ui.feed.agent_wipe', { name, location }) : null;
  }
  if (entry.kind === 'agent_levelup') {
    const name = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    const level = typeof payload.level === 'number' ? payload.level : 0;
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return name ? t('ui.feed.agent_levelup', { name, level, location }) : null;
  }
  if (entry.kind === 'faction_capture') {
    const faction = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return faction && location
      ? t('ui.feed.faction_capture', { faction, location })
      : null;
  }
  if (entry.kind === 'location_liberated') {
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return location ? t('ui.feed.location_liberated', { location }) : null;
  }
  if (entry.kind === 'garrison_defended') {
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return location ? t('ui.feed.garrison_defended', { location }) : null;
  }
  if (entry.kind === 'faction_repelled') {
    const faction = typeof payload.nameKey === 'string' ? t(payload.nameKey) : '';
    const location = typeof payload.locationNameKey === 'string'
      ? t(payload.locationNameKey)
      : '';
    return faction && location
      ? t('ui.feed.faction_repelled', { faction, location })
      : null;
  }
  if (
    entry.kind === 'faction_truce' ||
    entry.kind === 'faction_peace' ||
    entry.kind === 'faction_war'
  ) {
    const a = typeof payload.nameKeyA === 'string' ? t(payload.nameKeyA) : '';
    const b = typeof payload.nameKeyB === 'string' ? t(payload.nameKeyB) : '';
    if (!a || !b) return null;
    const key =
      entry.kind === 'faction_truce'
        ? 'ui.feed.faction_truce'
        : entry.kind === 'faction_peace'
          ? 'ui.feed.faction_peace'
          : 'ui.feed.faction_war';
    return t(key, { a, b });
  }
  if (entry.kind === 'activity_created') {
    const title = typeof payload.titleKey === 'string' ? t(payload.titleKey) : '';
    const location =
      typeof payload.locationNameKey === 'string'
        ? t(payload.locationNameKey)
        : t('ui.feed.unknown_location');
    return title ? t('ui.feed.activity_created', { title, location }) : null;
  }
  if (entry.kind === 'activity_joined') {
    const title = typeof payload.titleKey === 'string' ? t(payload.titleKey) : '';
    const location =
      typeof payload.locationNameKey === 'string'
        ? t(payload.locationNameKey)
        : t('ui.feed.unknown_location');
    const who =
      typeof payload.characterName === 'string' && payload.characterName
        ? payload.characterName
        : t('ui.feed.unknown_player');
    return title
      ? t('ui.feed.activity_joined', { who, title, location })
      : null;
  }
  return null;
}

/**
 * @param {Element} body
 * @param {any} data
 */
function paint(body, data) {
  body.replaceChildren();

  const world = section(t('ui.feed.world'), 'ui.feed.empty.world');
  for (const entry of data.world ?? []) {
    const event = entry.event;
    const locations = (entry.locations ?? [])
      .map((/** @type {any} */ location) => t(location.nameKey))
      .join(' · ');
    addRow(
      world.body,
      `tone-${event.tone}`,
      t(event.nameKey),
      `${t(event.descriptionKey)}${locations ? ` · ${locations}` : ''}`,
      t('ui.feed.until', { time: clock(entry.windowEnd) }),
    );
  }
  if (world.body.childElementCount === 0) world.body.append(world.empty);

  const strategy = data.strategy;
  let strategyBlock = null;
  if (strategy && (strategy.factions ?? []).length > 0) {
    const factions = section(t('ui.feed.factions'), 'ui.feed.empty.factions');
    const names = new Map();
    const control = new Map();
    for (const faction of strategy.factions) {
      names.set(faction.factionId, faction.nameKey);
    }
    for (const location of strategy.locations ?? []) {
      if (location.controllerId) {
        control.set(location.controllerId, (control.get(location.controllerId) ?? 0) + 1);
      }
    }
    for (const faction of strategy.factions) {
      addRow(
        factions.body,
        'tone-mystery',
        `${t('ui.feed.faction_owned', { count: control.get(faction.factionId) ?? 0 })} ${t(faction.nameKey)}`,
        t('ui.feed.faction_line', {
          supplies: faction.supplies,
          scrap: faction.scrap,
          polymer: faction.polymer,
          military: faction.military,
        }),
      );
    }
    for (const relation of strategy.relations ?? []) {
      if (relation.state !== 'war' && relation.state !== 'alliance') continue;
      const a = t(names.get(relation.factionA) ?? `faction.${relation.factionA}.name`);
      const b = t(names.get(relation.factionB) ?? `faction.${relation.factionB}.name`);
      addRow(
        factions.body,
        relation.state === 'war' ? 'tone-danger' : 'tone-loot',
        t(`ui.feed.relation.${relation.state}`, { a, b }),
        '',
      );
    }
    if (factions.body.childElementCount === 0) factions.body.append(factions.empty);
    strategyBlock = factions.block;
  }

  const ai = section(t('ui.feed.ai.title'), 'ui.feed.empty.ai');
  const metrics = data.agentMetrics;
  if (metrics) {
    const hour = metrics.hour ?? {};
    const agents = metrics.agents ?? {};
    const market = metrics.market ?? {};
    const heat = metrics.heat ?? {};
    const bounties = metrics.bounties ?? {};
    addRow(
      ai.body,
      'tone-danger',
      t('ui.feed.ai.ambushes', { n: hour.ambushes ?? 0 }),
      `${t('ui.feed.ai.deaths', { n: hour.playerDeaths ?? 0 })} · ${t('ui.feed.ai.kills', { n: hour.agentsKilled ?? 0 })}`,
    );
    addRow(
      ai.body,
      'tone-mystery',
      t('ui.feed.ai.hunters', {
        n: bounties.active ?? 0,
        alive: agents.alive ?? 0,
        total: agents.total ?? 0,
      }),
      t('ui.feed.ai.bounties', {
        issued: hour.bountiesIssued ?? 0,
        killed: hour.bountiesKilled ?? 0,
      }),
    );
    addRow(
      ai.body,
      'tone-loot',
      t('ui.feed.ai.economy', { n: hour.economicActions ?? 0 }),
      t('ui.feed.ai.market', {
        lots: market.agentLots ?? 0,
        orders: market.agentOrders ?? 0,
        price: market.avgResourceLotPrice ?? 0,
      }),
    );
    addRow(
      ai.body,
      'tone-calm',
      t('ui.feed.ai.heat', {
        heat: heat.character ?? 0,
        level: agents.avgLevel ?? 0,
      }),
      t('ui.feed.ai.mix', {
        producers: agents.producers ?? 0,
        miners: agents.miners ?? 0,
        killers: agents.killers ?? 0,
      }),
    );
  }
  if (ai.body.childElementCount === 0) ai.body.append(ai.empty);

  const bosses = section(t('ui.feed.bosses'), 'ui.feed.empty.bosses');
  for (const boss of data.bosses ?? []) {
    const bossName = boss.bossNameKey ? ` · ${t(boss.bossNameKey)}` : '';
    addRow(
      bosses.body,
      'tone-danger',
      `💀 ${t(boss.dungeonNameKey)}${bossName}`,
      '',
      t('ui.feed.since', { time: clock(boss.spawnedAt) }),
    );
  }
  if (bosses.body.childElementCount === 0) bosses.body.append(bosses.empty);

  const caravans = section(t('ui.feed.caravans'), 'ui.feed.empty.caravans');
  for (const caravan of data.caravans ?? []) {
    const place = caravan.locationNameKey
      ? t(caravan.locationNameKey)
      : caravan.locationId ?? '—';
    addRow(
      caravans.body,
      'tone-loot',
      `🚚 ${t(caravan.nameKey)}`,
      place,
      t('ui.feed.caravan_until', { time: clock(caravan.expiresAt) }),
    );
  }
  if (caravans.body.childElementCount === 0) caravans.body.append(caravans.empty);

  const battles = section(t('ui.feed.battles'), 'ui.feed.empty.battles');
  for (const battle of data.battles ?? []) {
    const place = battle.locationNameKey
      ? t(battle.locationNameKey)
      : battle.locationId ?? '—';
    const host = battle.hostName || t('ui.feed.unknown_player');
    addRow(
      battles.body,
      'tone-mystery',
      `⚔ ${place}`,
      t('ui.feed.battle_line', {
        host,
        players: String(battle.players ?? 0),
        mode: t(`ui.feed.mode.${battle.mode ?? 'solo'}`),
      }),
      clock(battle.createdAt),
    );
  }
  if (battles.body.childElementCount === 0) battles.body.append(battles.empty);

  const chronicle = section(t('ui.feed.chronicle'), 'ui.feed.empty.chronicle');
  for (const entry of data.events ?? []) {
    const text = feedText(entry);
    if (!text) continue;
    const murder = entry.kind === 'player_kill' || entry.kind === 'agent_kill';
    addRow(
      chronicle.body,
      murder
        ? 'tone-murder feed-murder'
        : entry.kind === 'achievement_unlocked'
          ? 'tone-gold feed-achievement'
          : entry.kind === 'mine_boss_killed'
            ? 'tone-loot'
            : 'tone-danger',
      text,
      '',
      clock(entry.createdAt),
    );
  }
  if (chronicle.body.childElementCount === 0) chronicle.body.append(chronicle.empty);

  body.append(
    world.block,
    ai.block,
    ...(strategyBlock ? [strategyBlock] : []),
    bosses.block,
    caravans.block,
    battles.block,
    chronicle.block,
  );
}

/**
 * @param {Element} container
 * @param {{ onBack?: () => void }} [options]
 */
export async function renderFeed(container, options = {}) {
  disposeFeedScreen();
  const wrap = document.createElement('div');
  wrap.className = 'feed-screen';

  const header = document.createElement('div');
  header.className = 'feed-header';
  const heading = document.createElement('div');
  const title = document.createElement('h2');
  title.className = 'feed-title';
  title.textContent = t('ui.feed.title');
  const desc = document.createElement('p');
  desc.className = 'feed-desc';
  desc.textContent = t('ui.feed.desc');
  heading.append(title, desc);

  const actions = document.createElement('div');
  actions.className = 'screen-buttons';
  const backBtn = document.createElement('button');
  backBtn.className = 'btn btn-secondary';
  backBtn.textContent = t('ui.feed.back');
  backBtn.addEventListener('click', () => options.onBack?.());
  const refreshBtn = document.createElement('button');
  refreshBtn.className = 'btn';
  refreshBtn.textContent = t('ui.feed.refresh');
  actions.append(backBtn, refreshBtn);
  header.append(heading, actions);

  const status = document.createElement('p');
  status.className = 'feed-status';
  status.textContent = t('ui.feed.loading');
  const body = document.createElement('div');
  body.className = 'feed-body';
  wrap.append(header, status, body);
  container.replaceChildren(wrap);

  let busy = false;
  async function refresh() {
    if (busy) return;
    busy = true;
    refreshBtn.disabled = true;
    const { status: code, data } = await getFeed().catch(() => ({
      status: 0,
      data: null,
    }));
    busy = false;
    refreshBtn.disabled = false;
    if (!wrap.isConnected) {
      disposeFeedScreen();
      return;
    }
    if (code !== 200 || !data) {
      status.textContent = t('ui.feed.error');
      return;
    }
    paint(body, data);
    status.textContent = t('ui.feed.updated', {
      time: new Date(data.now).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    });
  }

  refreshBtn.addEventListener('click', () => void refresh());
  await refresh();
  refreshTimer = setInterval(() => {
    if (!wrap.isConnected) {
      disposeFeedScreen();
      return;
    }
    void refresh();
  }, 15_000);
}
