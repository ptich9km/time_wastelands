// Stage 3: location screen — name, type, description, ambient phrases, exits.
// Stage 06b-fix: out-of-battle recovery actions (rest, hospital, medkit).

import {
  getLocation,
  getWorld,
  getCharacter,
  getInventory,
  getNpc,
  getQuests,
  startQuest,
  claimQuest,
  beggar,
  rest,
  heal,
  useItem,
  getDungeonCurrent,
  enterDungeon,
  attackCaravan,
  attackGarrison,
  joinBattle,
  searchPoi,
  getActivities,
  joinActivity,
  getTeleports,
  teleport,
  setHomeCity,
  patrolCity,
  getCityReport,
} from '../api.js';
import { getLang, t } from '../i18n.js';
import { TYPE_ICONS, TRAVEL_TIME_MS, travelWithProgress } from './map.js';
import { availableDungeons, loadDungeons } from '../dungeon-catalog.js';
import { itemIcon, npcPortrait, spriteIcon } from '../icons.js';
import { locationBackgroundUrl } from '../battle/backgrounds.js';
import { hotspotsForLocation } from '../location-hotspots.js';
import { openProfessionModal } from './profession.js';
import { professionIconElement } from '../profession-icons.js';
import { compareNpcQuests, questErrorText, questLockedText, rewardsText } from './quests.js';
import { dungeonErrorText } from './dungeon.js';
import { renderNearbyPanel } from './nearby-panel.js';
import { buildSceneActivityStage, activitySceneKind } from './scene-activity.js';


/** @typedef {import('./quests.js').QuestEntry} QuestEntry */
/** @typedef {import('../dungeon-catalog.js').DungeonSummary} DungeonSummary */

/**
 * @typedef {object} LocationConnection
 * @property {string} to
 * @property {string} [type]
 * @property {string} [nameKey]
 * @property {string} [locationType]
 */

/**
 * @typedef {object} CaravanView
 * @property {number} id
 * @property {string} [itemNameKey]
 * @property {string} [nameKey]
 * @property {{ id: number, name: string, level: number }[]} [guards]
 * @property {number} [qty]
 */

/**
 * @typedef {object} ActivityView
 * @property {number | string} id
 * @property {string} titleKey
 * @property {string} descriptionKey
 * @property {string} [mobNameKey]
 * @property {string} [kind]
 * @property {string} [locationId]
 * @property {string} [locationNameKey]
 */

/**
 * @typedef {object} PoiView
 * @property {number | string} id
 * @property {string} [kind]
 * @property {string} [nameKey]
 * @property {string} [titleKey]
 * @property {string} [descriptionKey]
 * @property {string} [siteKey]
 * @property {any} [loot]
 */

/**
 * @typedef {object} TeleportRouteView
 * @property {string} id
 * @property {string} nameKey
 * @property {number} fee
 * @property {boolean} canAfford
 */

/**
 * @typedef {object} LocationView
 * @property {string} id
 * @property {string} type
 * @property {string} [nameKey]
 * @property {string} [descriptionKey]
 * @property {LocationConnection[]} [connections]
 * @property {string[]} [npcIds]
 * @property {string} [shopId]
 * @property {boolean} [bank]
 * @property {boolean} [crafting]
 * @property {boolean} [contractBoard]
 * @property {boolean} [missionOffice]
 * @property {{ id: number } | null} [activeMissionRun]
 * @property {string | null} [controllingFaction]
 * @property {string | null} [activeControllerId]
 * @property {number} [garrison]
 * @property {boolean} [isCurrent]
 * @property {boolean} [freeCity]
 * @property {CaravanView[]} [caravans]
 * @property {PoiView[]} [pois]
 * @property {number} [dangerLevel]
 * @property {number} [effectiveDangerLevel]
 * @property {{ nameKey: string, descriptionKey: string, tone?: string } | null} [event]
 * @property {Record<string, string>} [npcPortraits]
 * @property {any} [radiation]
 * @property {any} [city]
 */

/**
 * @typedef {object} LocationCharacter
 * @property {number} hp_current
 * @property {number} hp_max
 * @property {number} money
 * @property {number} level
 * @property {string | null} [faction_id]
 * @property {string | null} [last_rest_at]
 * @property {string | null} [profession]
 * @property {any} [radiation]
 */

/**
 * @typedef {object} NpcHandlers
 * @property {() => void} [onQuests]
 * @property {() => void} [onQuestsChanged]
 * @property {() => void} [onContracts]
 * @property {(character: any) => void} [onCharacter]
 */

/**
 * @typedef {object} LocationOptions
 * @property {(focusId?: string | null) => void} [onMap]
 * @property {() => void} [onQuests]
 * @property {() => void} [onQuestsChanged]
 * @property {() => void} [onContracts]
 * @property {(character: any) => void} [onCharacterUpdated]
 * @property {() => void} [onCharacter]
 * @property {() => void} [onArena]
 * @property {() => void} [onBank]
 * @property {() => void} [onCraft]
 * @property {() => void} [onDungeon]
 * @property {() => void} [onMissions]
 * @property {() => void} [onExpeditions]
 * @property {(shopId: string) => void} [onShop]
 * @property {() => void} [onWorkshop]
 * @property {(result: any) => void} [onTraveled]
 * @property {(battleId: string) => void} [onBattle]
 */

/**
 * @typedef {object} QuestGroupsLike
 * @property {QuestEntry[]} [available]
 * @property {QuestEntry[]} [active]
 * @property {QuestEntry[]} [completed]
 */

const REST_COOLDOWN_MS = 5 * 60 * 1000;

// v0.8: envoys are people with a name and a faction, not "Soviet Envoy".
// The city button shows the faction flag and the role label under the name.
/** @type {Record<string, string>} */
const ENVOY_FACTIONS = {
  soviet_envoy: 'soviet',
  usa_envoy: 'usa',
  europe_envoy: 'europe',
  china_envoy: 'china',
};

/** @type {Record<string, string[]>} */
const POI_PROP_SETS = {
  abandoned: ['car_wreck', 'car_burnt', 'cart_wreck'],
  // The second prop atlas supplies the real breach, boot prints and anomaly.
  ruin: ['ruin_breach'],
  tracks: ['footprints'],
  anomaly: ['anomaly_spot'],
  road_wreck: ['car_wreck', 'car_burnt', 'cart_wreck'],
  road_cache: ['crates_wood', 'crate_metal', 'barrels'],
  tire_pile: ['tires_stack', 'tire_single'],
  mine_collapse: ['scrap_pile'],
  mine_cart: ['cart_wreck'],
  mine_cache: ['crates_wood', 'crate_metal'],
  mine_gas: ['sign_warning'],
  mine_tracks: ['footprints'],
  trash_dump: ['trash_dump'],
};

// Three well-separated slots in the lower-centre band. The scene never has
// more than three POIs (desiredCount caps at 3), and 22% horizontal spacing
// keeps two 96px props from touching even on the narrowest desktop scene.
// The occupancy check below still guards against a future count increase.
const POI_SLOTS = [
  [28, 74], [50, 74], [72, 74],
];
const POI_MIN_DX = 15;

/**
 * @param {string} value
 * @returns {number}
 */
function hashString(value) {
  let hash = 2166136261;
  for (const char of value) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// A portrait gets a single badge, in priority order: ready to turn in (`!`),
// takeable offer (`?`), then any active quest (`•`).
/**
 * @param {QuestGroupsLike | null | undefined} data
 * @param {boolean} isCurrent
 * @returns {Map<string, string>}
 */
function npcQuestBadges(data, isCurrent) {
  const badges = new Map();
  if (!isCurrent || !data) return badges;
  for (const quest of data.available ?? []) {
    if (quest.canStart && quest.giverNpcId) badges.set(quest.giverNpcId, '?');
  }
  for (const quest of data.completed ?? []) {
    if (quest.status === 'completed' && quest.giverNpcId) {
      badges.set(quest.giverNpcId, '!');
    }
  }
  for (const quest of data.active ?? []) {
    if (quest.giverNpcId && !badges.has(quest.giverNpcId)) {
      badges.set(quest.giverNpcId, '•');
    }
  }
  return badges;
}

/**
 * @param {string | null | undefined} lastRestAt
 * @returns {number}
 */
function cooldownRemainingSec(lastRestAt) {
  if (!lastRestAt) return 0;
  const elapsed = Date.now() - Date.parse(lastRestAt);
  if (!Number.isFinite(elapsed) || elapsed >= REST_COOLDOWN_MS) return 0;
  return Math.ceil((REST_COOLDOWN_MS - elapsed) / 1000);
}

// world_state timestamps written by SQLite datetime('now') carry no timezone;
// treat them as UTC, matching the server-side comparison.
/**
 * @param {string} value
 * @returns {number}
 */
function parseDbTime(value) {
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  return Date.parse(normalized);
}

/** @param {any} data */
function describeError(data) {
  const code = data?.error;
  if (code === 'rest_cooldown') {
    return t('ui.location.rest.cooldown', { sec: data.remainingSec });
  }
  if (code === 'full_hp') return t('ui.location.rest.full_hp');
  if (code === 'safe_zone') return t('ui.location.error.safe_zone');
  // v0.2-C2b-fix: travel/rest/heal are blocked while a dungeon run is active.
  if (code === 'active_dungeon_run') return t('ui.dungeon.error.active_dungeon_run');
  if (code === 'active_mission_run') return t('ui.location.error.active_mission_run');
  if (code === 'not_in_city' || code === 'not_enough_money' || code === 'no_medkit') {
    return t(`ui.location.error.${code}`);
  }
  if (
    code === 'own_faction' ||
    code === 'allied_faction' ||
    code === 'no_garrison' ||
    code === 'no_controller' ||
    code === 'no_faction' ||
    code === 'not_territorial' ||
    code === 'not_in_location'
  ) {
    return t(`ui.location.error.${code}`);
  }
  // Stage 8: begging errors.
  if (code === 'not_eligible' || code === 'already_begged') {
    return t(`ui.npc.beggar.${code}`);
  }
  return t('ui.error.data');
}

// v0.2-C1b: quest block of the NPC dialog — take, claim or in-progress line.
// v0.21: sorted like the journal, with a compact objective/reward line so the
// player can decide without leaving the dialog.
// `message` survives a refresh so the claim reward text stays visible.
/**
 * @param {string} npcId
 * @param {HTMLElement} container
 * @param {NpcHandlers} handlers
 * @param {string} [message]
 */
async function renderNpcQuests(npcId, container, handlers, message = '') {
  container.replaceChildren();
  const { status, data } = await getQuests();
  if (status !== 200 || !data) return;

  /** @type {QuestEntry[]} */
  const all = [
    ...(data.available ?? []),
    ...(data.active ?? []),
    ...(data.completed ?? []),
  ];
  const mine = all
    .filter((quest) => quest.giverNpcId === npcId)
    .sort(compareNpcQuests);
  if (mine.length === 0 && !message) return;

  const messageEl = document.createElement('p');
  messageEl.className = 'npc-quest-message';
  messageEl.textContent = message;
  container.append(messageEl);

  /** @param {string} text */
  const refresh = (text) => renderNpcQuests(npcId, container, handlers, text);

  for (const quest of mine) {
    if (quest.status === 'turned_in') continue;
    const row = document.createElement('div');
    row.className = `npc-quest ${quest.status}`;

    const title = document.createElement('strong');
    title.className = 'npc-quest-name';
    title.textContent = t(quest.nameKey);
    row.append(title);

    const objectives = (quest.objectives ?? [])
      .map((objective) => t(objective.descriptionKey))
      .join(' · ');
    const rewards = rewardsText(quest.rewards);
    if (objectives || rewards) {
      const details = document.createElement('p');
      details.className = 'npc-quest-details';
      details.textContent = rewards
        ? `${objectives} · ${t('ui.quest.reward_title')} ${rewards}`
        : objectives;
      row.append(details);
    }

    if (quest.status === 'available' && quest.canStart) {
      const btn = document.createElement('button');
      btn.className = 'btn npc-quest-btn';
      btn.textContent = t('ui.quest.take');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await startQuest(quest.questId);
        if (res.status === 200) {
          // Reading the NPC again fires the server talk hook, so a quest like
          // "talk to Koval" completes on the click that accepted it in his
          // dialog instead of requiring a second open.
          await getNpc(npcId, getLang()).catch(() => null);
          await refresh('');
          handlers.onQuestsChanged?.();
        } else {
          btn.disabled = false;
          messageEl.textContent = questErrorText(res.data?.error);
        }
      });
      row.append(btn);
    } else if (quest.status === 'available') {
      const locked = document.createElement('p');
      locked.className = 'npc-quest-progress npc-quest-locked';
      locked.textContent = `${t('ui.quest.locked')} — ${questLockedText(quest, all)}`;
      row.append(locked);
    } else if (quest.status === 'completed') {
      const btn = document.createElement('button');
      btn.className = 'btn npc-quest-btn npc-quest-claim';
      btn.textContent = t('ui.quest.claim');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await claimQuest(quest.questId);
        if (res.status === 200) {
          handlers.onCharacter?.(res.data.character);
          await refresh(`${t('ui.quest.claimed')} ${rewardsText(res.data.rewards)}`);
          handlers.onQuestsChanged?.();
        } else {
          btn.disabled = false;
          messageEl.textContent = questErrorText(res.data?.error);
        }
      });
      row.append(btn);
    } else if (quest.status === 'active') {
      const line = document.createElement('p');
      line.className = 'npc-quest-progress';
      line.textContent = (quest.objectives ?? [])
        .map((objective, index) => {
          const current = Math.min(quest.progress?.[index] ?? 0, objective.count);
          return t('ui.quest.objective_progress', {
            current,
            total: objective.count,
          });
        })
        .join(' · ');
      row.append(line);
    }
    container.append(row);
  }
}

// Stage 8: NPC dialog modal — line plus an optional rumor.
// v0.2-C1b: quest actions for the giver NPC and an entry to the quest log.
// v0.26: recipe learning moved to the workshop «Обучение» tab.
// handlers: { onQuests(), onCharacter(character) }
/**
 * @param {string} npcId
 * @param {HTMLElement} errorEl
 * @param {NpcHandlers} [handlers]
 */
async function openNpcDialog(npcId, errorEl, handlers = {}) {
  const { status, data } = await getNpc(npcId, getLang());
  if (status !== 200 || !data?.npc) {
    errorEl.textContent = t('ui.error.data');
    return;
  }
  const overlay = document.createElement('div');
  overlay.className = 'npc-dialog-overlay';
  const dialog = document.createElement('div');
  dialog.className = 'npc-dialog';

  const portrait = npcPortrait(data.npc, '💬', 'npc-portrait npc-dialog-portrait');
  dialog.append(portrait);

  const titleEl = document.createElement('h3');
  titleEl.textContent = t('ui.npc.dialog_title', { name: t(data.npc.nameKey) });
  const lineEl = document.createElement('p');
  lineEl.className = 'npc-dialog-line';
  lineEl.textContent = data.npc.line;
  dialog.append(titleEl, lineEl);
  if (data.npc.rumor) {
    const rumorEl = document.createElement('p');
    rumorEl.className = 'npc-rumor';
    rumorEl.textContent = `${t('ui.npc.rumor')} ${data.npc.rumor}`;
    dialog.append(rumorEl);
  }
  if (data.npc.isProfessionMaster) {
    const professionEl = document.createElement('p');
    professionEl.className = 'npc-profession';
    const rankText = data.npc.professionRank
      ? t('ui.profession.rank', {
          rank: data.npc.professionRank,
          title: t(data.npc.professionRankTitleKey ?? 'profession.rank.1'),
        })
      : t('ui.profession.none');
    const progressText = data.npc.nextRankPoints !== null && data.npc.nextRankPoints !== undefined
      ? t('ui.profession.rank_progress', {
          points: data.npc.professionPoints ?? 0,
          next: data.npc.nextRankPoints,
        })
      : t('ui.profession.max_rank');
    professionEl.textContent = `${t('ui.profession.master_title')} · ${
      t(`profession.${data.npc.professionId}.name`)
    } · ${rankText} · ${progressText}`;
    dialog.append(professionEl);
  }
  if (data.npc.isGuildContact) {
    const guildEl = document.createElement('p');
    guildEl.className = 'npc-guild';
    guildEl.textContent = t('ui.faction.guild_rank', {
      rep: data.npc.guildReputation ?? 0,
    });
    dialog.append(guildEl);
  }
  const questSection = document.createElement('div');
  questSection.className = 'npc-quests';
  dialog.append(questSection);


  const actions = document.createElement('div');
  actions.className = 'npc-dialog-actions';
  const logBtn = document.createElement('button');
  logBtn.className = 'btn btn-secondary';
  logBtn.textContent = t('ui.quests.button.open');
  logBtn.addEventListener('click', () => {
    overlay.remove();
    handlers.onQuests?.();
  });
  const closeBtn = document.createElement('button');
  closeBtn.className = 'btn btn-secondary';
  closeBtn.textContent = t('ui.inventory.button.close');
  closeBtn.addEventListener('click', () => overlay.remove());
  if (
    handlers.onContracts &&
    (data.npc.isProfessionMaster || data.npc.isGuildContact)
  ) {
    const contractsBtn = document.createElement('button');
    contractsBtn.className = 'btn';
    contractsBtn.textContent = t('ui.location.button.contracts');
    contractsBtn.addEventListener('click', () => {
      overlay.remove();
      handlers.onContracts?.();
    });
    actions.append(contractsBtn);
  }
  actions.append(logBtn, closeBtn);
  dialog.append(actions);

  overlay.append(dialog);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });
  document.body.append(overlay);

  renderNpcQuests(npcId, questSection, handlers);
}

/**
 * v0.89: the mayor's once-per-day report is a dismissible overlay.
 * @param {any} report
 */
function showCityReport(report) {
  const overlay = document.createElement('div');
  overlay.className = 'city-report-overlay';
  const box = document.createElement('div');
  box.className = 'city-report-box panel';
  const title = document.createElement('h3');
  title.className = 'city-report-title';
  title.textContent = t('ui.city.report.title', { city: t(report.nameKey) });
  const body = document.createElement('p');
  body.className = 'city-report-body';
  body.textContent = t(report.messageKey, {
    prosperity: report.prosperity,
    crime: report.crime,
    points: report.periodPoints ?? 0,
    wins: report.periodCrimeWins ?? 0,
  });
  box.append(title, body);
  if ((report.unlocked ?? []).length > 0) {
    const goodsTitle = document.createElement('p');
    goodsTitle.className = 'city-report-subtitle';
    goodsTitle.textContent = t('ui.city.report.goods');
    box.append(goodsTitle);
    const list = document.createElement('div');
    list.className = 'city-report-goods';
    for (const entry of report.unlocked) {
      const chip = document.createElement('span');
      chip.className = 'city-good-chip';
      chip.append(itemIcon(entry, '📦', 'city-good-icon'));
      chip.append(document.createTextNode(t(entry.nameKey)));
      list.append(chip);
    }
    box.append(list);
  }
  if (report.nextUnlock) {
    const next = document.createElement('p');
    next.className = 'city-next-unlock';
    next.textContent = t('ui.city.next_unlock', {
      item: t(report.nextUnlock.nameKey),
      n: report.nextUnlock.minProsperity,
    });
    box.append(next);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn city-report-close';
  close.textContent = t('ui.city.report.close');
  close.addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) overlay.remove();
  });
  box.append(close);
  overlay.append(box);
  document.body.append(overlay);
}

/**
 * options: { onMap(), onQuests(), onContracts(), onTraveled(travelResult), ... }
 * @param {HTMLElement} root
 * @param {string} locationId
 * @param {LocationOptions} options
 */
export function renderLocation(root, locationId, options) {
  const wrap = document.createElement('div');
  wrap.className = 'location-screen';

  const head = document.createElement('div');
  head.className = 'location-head';
  const title = document.createElement('h2');
  title.className = 'location-title';
  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  // Navigation already lives in the top game nav; the scene only keeps the
  // route button for a distant location preview.
  const routeBtn = document.createElement('button');
  routeBtn.className = 'btn btn-secondary location-route-btn';
  routeBtn.textContent = t('ui.location.button.route');
  routeBtn.prepend(spriteIcon(['/assets/icons/ui/battle_move.png'], '➜', 'ui-icon'));
  routeBtn.hidden = true;
  routeBtn.addEventListener('click', () => options.onMap?.(currentLoc?.id));
  buttons.append(routeBtn);
  head.append(title, buttons);

  const body = document.createElement('div');
  body.className = 'location-body';
  /** @type {HTMLElement | null} */
  let sceneEl = null;

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';
  const messageEl = document.createElement('p');
  messageEl.className = 'location-action-message';
  const actionsEl = document.createElement('div');
  actionsEl.className = 'panel location-actions';

  const progressEl = document.createElement('div');
  progressEl.className = 'travel-progress';

  wrap.append(body, errorEl, progressEl);
  root.replaceChildren(wrap);

  /** @type {LocationView | null} */
  let currentLoc = null;
  /** @type {LocationCharacter | null} */
  let character = null;
  /** @type {any[]} */
  let inventory = [];
  /** @type {{ dungeonId?: string, currentRoom?: number, status?: string } | null} */
  let activeDungeonRun = null;
  /** @type {DungeonSummary[]} */
  let dungeonCatalog = [];
  /** @type {TeleportRouteView[]} */
  let teleportRoutes = [];
  let busy = false;
  let canTravelFrom = false;
  /** @type {HTMLElement | null} */
  let sceneLoreBody = null;
  /** @type {HTMLElement | null} */
  let sceneLoreEl = null;
  /** @type {((open: boolean) => void) | null} */
  let sceneLoreSet = null;
  /** @type {HTMLElement | null} */
  let sceneLoreAboutBtn = null;
  /** @type {HTMLElement | null} */
  let sceneNpcStrip = null;
  /** @type {HTMLElement | null} */
  let scenePoiLayer = null;
  /** @type {HTMLElement | null} */
  let sceneActivityLayer = null;
  let sceneActivityGeneration = 0;
  let sceneHasNpcs = false;
  let sceneHasArrows = false;

  /**
   * @param {string} text
   * @param {boolean} disabled
   * @param {() => void} onClick
   * @param {string | null} [iconName]
   * @returns {HTMLButtonElement}
   */
  function makeButton(text, disabled, onClick, iconName = null) {
    const btn = document.createElement('button');
    btn.className = 'btn btn-secondary';
    btn.textContent = text;
    btn.disabled = disabled;
    if (iconName) {
      btn.prepend(spriteIcon([`/assets/icons/ui/${iconName}.png`], '', 'ui-icon'));
    }
    btn.addEventListener('click', onClick);
    return btn;
  }

  function npcDialogHandlers() {
    return {
      onQuests: () => options.onQuests?.(),
      onQuestsChanged: () => {
        options.onQuestsChanged?.();
        void refreshSceneBadges();
      },
      onContracts: () => options.onContracts?.(),
      /** @param {any} updated */
      onCharacter: (updated) => {
        character = updated;
        options.onCharacterUpdated?.(updated);
        renderActions();
      },
    };
  }

  /**
   * @param {HTMLButtonElement} button
   * @param {string} npcId
   * @param {string} marker
   */
  function setSceneNpcBadge(button, npcId, marker) {
    const envoyFaction = ENVOY_FACTIONS[npcId];
    const role = envoyFaction ? t('ui.npc.role.envoy') : '';
    const hint = marker
      ? t(marker === '!' ? 'ui.location.scene.quest_ready'
        : marker === '?'
          ? 'ui.location.scene.quest_available'
          : 'ui.location.scene.quest_active')
      : '';
    const fullHint = [role, hint].filter(Boolean).join(' · ');
    const name = t(`npc.${npcId}.name`);
    const tip = fullHint ? `${name} · ${fullHint}` : name;
    button.dataset.tooltip = tip;
    button.title = tip;
    button.setAttribute('aria-label', fullHint ? `${name}. ${fullHint}` : name);
    button.querySelector('.scene-npc-badge')?.remove();
    if (!marker) return;
    const badge = document.createElement('span');
    badge.className = `scene-npc-badge ${
      marker === '!' ? 'ready' : marker === '?' ? 'available' : 'active'
    }`;
    badge.textContent = marker;
    badge.title = hint;
    button.append(badge);
  }

  async function refreshSceneBadges() {
    if (!sceneNpcStrip) return;
    const res = await getQuests().catch(() => ({ status: 0, data: null }));
    const badges = npcQuestBadges(
      res.status === 200 ? res.data : null,
      canTravelFrom,
    );
    for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (
      sceneNpcStrip.querySelectorAll('.scene-npc')
    )) {
      const npcId = button.dataset.npcId;
      if (npcId) setSceneNpcBadge(button, npcId, badges.get(npcId) ?? '');
    }
  }

  // v0.2-C2b: the server owns every rule (location, level, no other run/battle);
  // the client only forwards the id and shows the error inline.
  /** @param {DungeonSummary} dungeon */
  async function enterDungeonFlow(dungeon) {
    if (busy) return;
    busy = true;
    errorEl.textContent = '';
    messageEl.textContent = '';
    renderActions();

    let status = 0;
    let data = null;
    try {
      ({ status, data } = await enterDungeon(dungeon.id));
    } catch (err) {
      console.error(err);
    }
    busy = false;
    if (status === 200 && data) {
      options.onDungeon?.();
      return;
    }
    errorEl.textContent = dungeonErrorText(data?.error);
    renderActions();
  }

  // v0.38: paid teleport routes. Arrival is a POI 3-5 graph steps from the
  // faction base, so the jump never drops the player into a city square.
  function openTeleportModal() {
    if (!teleportRoutes.length) return;
    const overlay = document.createElement('div');
    overlay.className = 'npc-dialog-overlay';
    const dialog = document.createElement('div');
    dialog.className = 'npc-dialog teleport-dialog';
    const title = document.createElement('h3');
    title.className = 'npc-dialog-title';
    title.textContent = t('ui.teleport.title');
    const hint = document.createElement('p');
    hint.className = 'npc-dialog-line';
    hint.textContent = t('ui.teleport.hint');
    const list = document.createElement('div');
    list.className = 'teleport-list';
    const modalError = document.createElement('p');
    modalError.className = 'inline-error';

    const close = () => overlay.remove();
    /** @type {HTMLButtonElement[]} */
    const routeButtons = [];
    for (const route of teleportRoutes) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-secondary teleport-route';
      button.textContent = t('ui.teleport.route', {
        name: t(route.nameKey),
        fee: route.fee,
      });
      button.disabled = busy || !route.canAfford;
      if (!route.canAfford) {
        button.title = t('ui.teleport.not_enough_money');
      }
      button.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        modalError.textContent = '';
        for (const entry of list.querySelectorAll('button')) entry.disabled = true;
        const { status, data } = await teleport(route.id).catch(() => ({
          status: 0,
          data: null,
        }));
        busy = false;
        if (status === 200 && data) {
          close();
          options.onTraveled?.({
            character: data.character,
            toLocationId: data.toLocationId,
            fee: data.fee,
          });
          return;
        }
        const code = data?.error;
        modalError.textContent = code === 'not_enough_money' || code === 'not_at_teleport'
          ? t(`ui.teleport.${code}`)
          : t('ui.teleport.error');
        routeButtons.forEach((entry, index) => {
          entry.disabled = Boolean(busy || !teleportRoutes[index]?.canAfford);
        });
      });
      routeButtons.push(button);
      list.append(button);
    }
    const actions = document.createElement('div');
    actions.className = 'npc-dialog-actions';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'btn btn-secondary';
    back.textContent = t('ui.npc.button.close');
    back.addEventListener('click', close);
    actions.append(back);
    dialog.append(title, hint, list, modalError, actions);
    overlay.append(dialog);
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) close();
    });
    document.body.append(overlay);
  }

  /**
   * v0.89: city prosperity panel — meters, contribution graph, home city
   * choice and the goods unlocked by prosperity.
   * @param {any} loc
   * @returns {HTMLElement}
   */
  function buildCityPanel(loc) {
    const city = loc.city;
    const panel = document.createElement('section');
    panel.className = 'city-panel';
    if (city.prosperity <= 10) panel.classList.add('is-collapsing');

    const headEl = document.createElement('div');
    headEl.className = 'city-panel-head';
    const title = document.createElement('h4');
    title.textContent = t('ui.city.title');
    headEl.append(title);
    if (city.homeCity) {
      const badge = document.createElement('span');
      badge.className = 'city-home-badge';
      badge.textContent = t('ui.city.home_badge');
      headEl.append(badge);
    } else if (loc.isCurrent) {
      const homeBtn = document.createElement('button');
      homeBtn.type = 'button';
      homeBtn.className = 'btn btn-secondary city-home-btn';
      homeBtn.textContent = t('ui.city.button.settle');
      homeBtn.disabled = busy;
      homeBtn.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        errorEl.textContent = '';
        messageEl.textContent = '';
        const res = await setHomeCity(loc.id).catch(() => ({ status: 0, data: null }));
        busy = false;
        if (res.status === 200 && res.data) {
          loc.city = res.data.city;
          messageEl.textContent = t('ui.city.home_set', { city: t(loc.nameKey) });
        } else {
          errorEl.textContent = t(`ui.city.error.${res.data?.error ?? 'not_found'}`);
        }
        renderActions();
      });
      headEl.append(homeBtn);
    }
    panel.append(headEl);

    const meters = document.createElement('div');
    meters.className = 'city-meters';
    for (const meter of [
      { key: 'prosperity', value: city.prosperity, label: 'ui.city.prosperity' },
      { key: 'crime', value: city.crime, label: 'ui.city.crime' },
    ]) {
      const row = document.createElement('div');
      row.className = `city-meter city-meter-${meter.key}`;
      const label = document.createElement('span');
      label.className = 'city-meter-label';
      label.textContent = t(meter.label);
      const bar = document.createElement('div');
      bar.className = 'city-meter-bar';
      const fill = document.createElement('i');
      fill.style.width = `${Math.max(0, Math.min(100, Number(meter.value) || 0))}%`;
      bar.append(fill);
      const value = document.createElement('b');
      value.textContent = `${meter.value}%`;
      row.append(label, bar, value);
      if (meter.key === 'prosperity') {
        row.title = t('ui.city.prosperity_tooltip', { baseline: city.baseline ?? 50 });
      } else if (Number(meter.value) >= 70) {
        row.classList.add('high');
      }
      meters.append(row);
    }
    panel.append(meters);

    if (city.prosperity <= 10) {
      const warn = document.createElement('p');
      warn.className = 'city-collapse-warning';
      warn.textContent = t('ui.city.collapsing');
      panel.append(warn);
    }

    const contrib = document.createElement('p');
    contrib.className = 'city-contribution-line';
    contrib.textContent = t('ui.city.contribution', {
      points: city.contribution?.points ?? 0,
      sold: city.contribution?.soldValue ?? 0,
      wins: city.contribution?.crimeWins ?? 0,
    });
    panel.append(contrib);

    // Seven-period contribution graph.
    const graphWrap = document.createElement('div');
    graphWrap.className = 'city-contribution-graph';
    const graphTitle = document.createElement('span');
    graphTitle.className = 'city-graph-title';
    graphTitle.textContent = t('ui.city.graph_title');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 252 64');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', t('ui.city.graph_title'));
    const history = city.history ?? [];
    const maxPoints = Math.max(1, ...history.map((/** @type {any} */ h) => Number(h.points) || 0));
    const width = 25;
    const gap = 10;
    history.forEach((/** @type {any} */ point, /** @type {number} */ index) => {
      const value = Number(point.points) || 0;
      const height = Math.max(2, Math.round((value / maxPoints) * 46));
      const x = 4 + index * (width + gap);
      const y = 56 - height;
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', String(x));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', String(width));
      rect.setAttribute('height', String(height));
      rect.setAttribute('rx', '2');
      rect.setAttribute('class', `city-graph-bar${point.current ? ' current' : ''}`);
      const tip = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      tip.textContent = t('ui.city.graph.tooltip', {
        date: new Date(point.date).toLocaleDateString(),
        points: value,
        prosperity: point.prosperity,
        crime: point.crime,
      });
      rect.append(tip);
      svg.append(rect);
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('x', String(x + width / 2));
      label.setAttribute('y', '63');
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('class', 'city-graph-label');
      label.textContent = String(value);
      svg.append(label);
    });
    graphWrap.append(graphTitle, svg);
    panel.append(graphWrap);

    const goods = document.createElement('div');
    goods.className = 'city-goods';
    const goodsLabel = document.createElement('span');
    goodsLabel.className = 'city-goods-label';
    goodsLabel.textContent = t('ui.city.goods_label');
    goods.append(goodsLabel);
    const unlocked = city.unlocked ?? [];
    if (unlocked.length === 0) {
      const none = document.createElement('span');
      none.className = 'city-goods-empty';
      none.textContent = t('ui.city.goods_none');
      goods.append(none);
    } else {
      for (const entry of unlocked) {
        const chip = document.createElement('span');
        chip.className = 'city-good-chip';
        chip.append(itemIcon(entry, '📦', 'city-good-icon'));
        chip.append(document.createTextNode(t(entry.nameKey)));
        chip.title = t('ui.city.goods_unlocked_at', { n: entry.minProsperity });
        goods.append(chip);
      }
    }
    panel.append(goods);

    if (city.nextUnlock) {
      const next = document.createElement('p');
      next.className = 'city-next-unlock';
      next.textContent = t('ui.city.next_unlock', {
        item: t(city.nextUnlock.nameKey),
        n: city.nextUnlock.minProsperity,
      });
      panel.append(next);
    }

    const hint = document.createElement('p');
    hint.className = 'city-hint';
    hint.textContent = city.homeCity ? t('ui.city.hint_home') : t('ui.city.hint');
    panel.append(hint);
    return panel;
  }

  function renderActions() {
    actionsEl.replaceChildren();
    if (!currentLoc || !character) return;
    const loc = currentLoc;
    const me = character;

    const sectionTitle = document.createElement('h3');
    sectionTitle.textContent = t('ui.location.actions');
    actionsEl.append(sectionTitle);
    actionsEl.append(buildLocationInfoBlock(currentLoc));

    const hpPct = me.hp_max > 0
      ? Math.round((me.hp_current / me.hp_max) * 100)
      : 0;
    const status = document.createElement('div');
    status.className = 'location-status';
    const rad = me.radiation;
    const radChip = rad?.range
      ? `<span class="location-radiation">☢ ${rad.range.min}–${rad.range.max} HP/мин</span>`
      : '';
    status.innerHTML = `
      <div class="hp-bar"><div class="hp-bar-fill" style="width:${hpPct}%"></div>
        <span class="bar-label">${t('ui.character.hp', { cur: me.hp_current, max: me.hp_max })}</span>
      </div>
      <span class="location-money">${t('ui.location.status.money', { money: me.money })}</span>
      ${radChip}
    `;
    if (rad?.range) {
      const chip = status.querySelector('.location-radiation');
      const tip = t('ui.character.radiation', {
        min: rad.range.min,
        max: rad.range.max,
        protection: rad.protection,
      });
      if (chip instanceof HTMLElement) {
        chip.dataset.tooltip = tip;
        chip.title = tip;
      }
    }
    actionsEl.append(status);

    // v0.89: city prosperity, home city and contribution graph.
    if (loc.type === 'city' && loc.city) {
      actionsEl.append(buildCityPanel(loc));
      if (loc.isCurrent && options.onBattle && loc.city.canPatrol) {
        const patrolBtn = makeButton(t('ui.city.button.patrol'), busy, async () => {
          if (busy) return;
          busy = true;
          errorEl.textContent = '';
          messageEl.textContent = '';
          renderActions();
          const res = await patrolCity(loc.id, getLang()).catch(() => ({
            status: 0,
            data: null,
          }));
          busy = false;
          if (res.status === 201 && res.data?.battleId) {
            options.onBattle?.(res.data.battleId);
            return;
          }
          errorEl.textContent = t(`ui.city.error.${res.data?.error ?? 'not_found'}`);
          renderActions();
        });
        patrolBtn.classList.add('city-patrol-btn');
        actionsEl.append(patrolBtn);
      }
    }

    // v0.21: procedural points of interest. The outcome is hidden until the
    // player spends the search: a cache pays loot, an ambush starts a battle.
    if (loc.isCurrent && (loc.pois?.length ?? 0) > 0 && !scenePoiLayer) {
      const poiTitle = document.createElement('h4');
      poiTitle.className = 'location-poi-title';
      poiTitle.textContent = t('ui.location.poi.title');
      actionsEl.append(poiTitle);
      for (const poi of loc.pois ?? []) {
        const row = document.createElement('div');
        row.className = 'location-poi';
        const text = document.createElement('div');
        text.className = 'location-poi-text';
        const name = document.createElement('strong');
        name.textContent = t(poi.titleKey ?? '');
        const desc = document.createElement('span');
        desc.textContent = t(poi.descriptionKey ?? '');
        text.append(name, desc);
        const btn = makeButton(t('ui.location.poi.search'), busy, async () => {
          if (busy) return;
          busy = true;
          errorEl.textContent = '';
          messageEl.textContent = '';
          renderActions();
          const res = await searchPoi(String(poi.id), getLang());
          busy = false;
          if (res.status === 200 && res.data) {
            loc.pois = (loc.pois ?? []).filter((entry) => entry.id !== poi.id);
            if (res.data.outcome === 'ambush' && res.data.battleId) {
              options.onBattle?.(res.data.battleId);
              return;
            }
            character = res.data.character ?? character;
            options.onCharacterUpdated?.(character);
            const loot = (res.data.loot ?? [])
              .map((/** @type {any} */ entry) => `${t(entry.nameKey)} ×${entry.qty}`)
              .join(', ');
            messageEl.textContent = t('ui.location.poi.found', { loot });
          } else if (res.data?.error === 'poi_unavailable') {
            loc.pois = (loc.pois ?? []).filter((entry) => entry.id !== poi.id);
            messageEl.textContent = t('ui.location.poi.empty');
          } else {
            errorEl.textContent = t('ui.location.poi.error');
          }
          renderActions();
        });
        btn.prepend(spriteIcon(['/assets/icons/ui/battle_aim.png'], '🔍', 'ui-icon'));
        btn.classList.add('location-poi-btn');
        row.append(text, btn);
        actionsEl.append(row);
      }
    }

    // v0.2-C2b: dungeon entry. An active run always wins: resuming is possible
    // from any location, entering only from the dungeon's own location.
    // v0.2-C2b-fix: every dungeon of the location gets its own button, not
    // just the first one found.
    if (activeDungeonRun) {
      const continueBtn = makeButton(t('ui.dungeon.continue'), busy, () =>
        options.onDungeon?.(),
        'service_dungeon',
      );
      continueBtn.classList.add('dungeon-entry-btn');
      actionsEl.append(continueBtn);
    } else {
      for (const dungeon of availableDungeons(dungeonCatalog, loc.id, me.level)) {
        const enterBtn = makeButton(
          t('ui.dungeon.enter', { name: t(dungeon.nameKey) }),
          busy,
          () => enterDungeonFlow(dungeon),
          'service_dungeon',
        );
        enterBtn.classList.add('dungeon-entry-btn');
        actionsEl.append(enterBtn);
      }
    }

    const fullHp = me.hp_current >= me.hp_max;
    /** @type {HTMLButtonElement[]} */
    let recoveryActions = [];

    // v0.48: the local strategic garrison can be assaulted. The button is
    // shown even for a hostile high-level garrison; the server decides whether
    // the character has a valid faction and available battle slot.
    const garrisonController =
      loc.activeControllerId ?? loc.controllingFaction;
    if (
      loc.isCurrent &&
      options.onBattle &&
      Number(loc.garrison) > 0
    ) {
      const sameFaction =
        Boolean(garrisonController) && me.faction_id === garrisonController;
      const garrisonBtn = makeButton(
        garrisonController
          ? t('ui.location.button.garrison')
          : t('ui.location.button.claim'),
        busy || sameFaction,
        () => attackLocalGarrison(),
        'service_arena',
      );
      if (sameFaction) garrisonBtn.title = t('ui.location.error.own_faction');
      garrisonBtn.classList.remove('btn-secondary');
      garrisonBtn.classList.add('btn-danger', 'garrison-open-btn');
      actionsEl.append(garrisonBtn);
    }

    if (loc.type === 'city') {
      // Recovery services stay visible (the texture/disabled treatment is
      // intentional) but at full HP they are appended after the real services
      // instead of occupying the first two slots.
      const recovery = [];
      const remainingSec = cooldownRemainingSec(me.last_rest_at);
      const restText = fullHp
        ? t('ui.location.rest.full_hp')
        : remainingSec > 0
          ? t('ui.location.rest.cooldown', { sec: remainingSec })
          : t('ui.location.button.rest');
      const restBtn = makeButton(restText, busy || fullHp || remainingSec > 0, () =>
        runAction(rest, () => {
          messageEl.textContent = t('ui.location.rest_done');
        }),
        'service_rest',
      );
      recovery.push(restBtn);

      const healCost = Math.max(5, me.hp_max - me.hp_current);
      const healBtn = makeButton(
        t('ui.location.button.heal', { cost: healCost }),
        busy || fullHp || me.money < healCost,
        () => {
          const healed = me.hp_max - me.hp_current;
          return runAction(heal, () => {
            messageEl.textContent = t('ui.location.healed', { hp: healed });
          });
        },
        'service_hospital',
      );
      if (!fullHp && me.money < healCost) {
        healBtn.title = t('ui.location.error.not_enough_money');
      }
      recovery.push(healBtn);
      recoveryActions = recovery;
      if (!fullHp) actionsEl.append(...recovery);

      // v0.5: the Arena belongs to every city, not only to Zarya. It is a
      // repeatable training fight: the trial quest is only the first reward.
      if (loc.type === 'city' && options.onArena) {
        const arenaBtn = makeButton(t('ui.location.button.arena'), busy, () =>
          options.onArena?.(),
          'service_arena',
        );
        arenaBtn.classList.remove('btn-secondary');
        arenaBtn.classList.add('btn-danger', 'arena-open-btn');
        actionsEl.append(arenaBtn);
      }

      // v0.38: paid teleport, only at a pad location (data-driven routes).
      if (loc.isCurrent && teleportRoutes.length > 0) {
        actionsEl.append(
          makeButton(t('ui.teleport.button'), busy, () => openTeleportModal()),
        );
      }

      // Stage 8: shop entry point.
      if (loc.shopId) {
        actionsEl.append(
          makeButton(t('ui.location.button.shop'), busy, () =>
            options.onShop?.(loc.shopId ?? ''),
            'service_shop',
          ),
        );
      }

      // v0.6: enlistment office (missions). The button appears only in cities
      // that actually host an office, and always when an operation is running.
      if (options.onMissions && (loc.missionOffice || loc.activeMissionRun)) {
        actionsEl.append(
          makeButton(t('ui.location.button.missions'), busy, () => options.onMissions?.(), 'service_missions'),
        );
      }

      // v0.6-LAN3: city bank and repeatable contract board.
      if (options.onBank) {
        actionsEl.append(
          makeButton(t('ui.location.button.bank'), busy, () => options.onBank?.(), 'service_bank'),
        );
      }
      // v0.2-C6a: the workbench lives in every city; the screen itself is C6b.
      // v0.5: Zarya's workshop is the same screen with its own title, so the
      // city gets one button, not a duplicate workbench entry.
      if (options.onWorkshop) {
        actionsEl.append(
          makeButton(t('ui.craft.button.workshop'), busy, () => options.onWorkshop?.(), 'service_workshop'),
        );
      } else {
        const craftBtn = makeButton(t('ui.craft.button.open'), busy, () =>
          options.onCraft?.(),
          'service_workshop',
        );
        craftBtn.classList.add('craft-open-btn');
        actionsEl.append(craftBtn);
      }

      // v0.2-B2b: profession choice and later changes are city services.
      const professionBtn = makeButton(
        // Keep the action label short so the grid row stays one line; the modal
        // still explains whether this is a first choice or a paid change.
        t('ui.location.button.profession'),
        busy,
        () => {
          errorEl.textContent = '';
          openProfessionModal({
            current: me.profession,
            onChosen: (updated) => {
              character = updated;
              options.onCharacterUpdated?.(updated);
              renderActions();
            },
          });
        },
      );
      professionBtn.prepend(
        me.profession
          ? professionIconElement(me.profession, 'ui-icon')
          : spriteIcon(['/assets/icons/ui/nav_perks.png'], '🎓', 'ui-icon'),
      );
      professionBtn.classList.add('profession-open-btn');
      actionsEl.append(professionBtn);

      // Stage 8: begging is offered only when truly desperate.
      const beggarEligible =
        me.money < 20 && me.hp_current < me.hp_max * 0.3;
      if (beggarEligible && (loc.npcIds?.length ?? 0) > 0) {
        const beggarBtn = makeButton(t('ui.location.button.beggar'), busy, () =>
          runAction(() => beggar(loc.npcIds?.[0] ?? ''), (data) => {
            messageEl.textContent = t('ui.npc.beggar.received', {
              money: data.received.money,
              hp: data.received.hp,
            });
          }),
        );
        beggarBtn.prepend(
          npcPortrait('beggar', '💬', 'npc-portrait'),
          document.createTextNode(' '),
        );
        actionsEl.append(beggarBtn);
      }
    }

    // v0.6 Spec-15: camps and faction bases expose services without being a
    // full city (the caravan stop is the first such base).
    if (loc.type !== 'city') {
      if (loc.shopId && options.onShop) {
        actionsEl.append(
          makeButton(t('ui.location.button.shop'), busy, () =>
            options.onShop?.(loc.shopId ?? ''),
            'service_shop',
          ),
        );
      }
      if (options.onMissions && (loc.missionOffice || loc.activeMissionRun)) {
        actionsEl.append(
          makeButton(t('ui.location.button.missions'), busy, () => options.onMissions?.(), 'service_missions'),
        );
      }
      // v0.63: the expedition board is available on dangerous non-city ground.
      if (options.onExpeditions && loc.isCurrent) {
        actionsEl.append(
          makeButton(t('ui.location.button.expeditions'), busy, () => options.onExpeditions?.(), 'service_dungeon'),
        );
      }
      if ((options.onWorkshop || options.onCraft) && loc.crafting) {
        actionsEl.append(
          makeButton(t('ui.craft.button.workshop'), busy, () =>
            (options.onWorkshop ?? options.onCraft)?.(),
            'service_workshop',
          ),
        );
      }
      // v0.26: a trade post can run a bank without being a full city.
      if (options.onBank && loc.bank) {
        actionsEl.append(
          makeButton(t('ui.location.button.bank'), busy, () => options.onBank?.(), 'service_bank'),
        );
      }
    }

    // v0.8: caravans travel on roads, so the intercept button must not live
    // inside the city-only branch. Any location with an active caravan gets it.
    for (const caravan of loc.caravans ?? []) {
      const caravanBtn = makeButton(
        t('ui.location.button.caravan', { item: t(caravan.nameKey ?? '') }),
        busy,
        () => startCaravanBattle(caravan),
        'service_caravan',
      );
      caravanBtn.classList.remove('btn-secondary');
      caravanBtn.classList.add('btn-danger', 'caravan-open-btn');
      actionsEl.append(caravanBtn);
    }

    // v0.6 Spec-15: a contract board can exist outside a city (camps, ruins).
    if (options.onContracts && loc.contractBoard) {
      actionsEl.append(
        makeButton(t('ui.location.button.contracts'), busy, () =>
          options.onContracts?.(),
          'service_contracts',
        ),
      );
    }

    if (!fullHp) {
      const healers = inventory.filter(
        (row) => row.item?.type === 'consumable' && (row.item.effect?.heal ?? 0) > 0,
      );
      const healerCount = healers.reduce((sum, row) => sum + row.qty, 0);
      let medkitText = t('ui.location.error.no_medkit');
      if (healerCount > 0) {
        medkitText = `${t('ui.location.button.use_medkit')} ×${healerCount}`;
      }
      const medkitBtn = makeButton(medkitText, busy || healerCount === 0, () =>
        runAction(() => useItem(healers[0].inventoryId), (data) => {
          inventory = data.inventory ?? inventory;
          messageEl.textContent = t('ui.location.healed', { hp: data.healed });
        }),
        'service_hospital',
      );
      actionsEl.append(medkitBtn);
    }

    if (fullHp) actionsEl.append(...recoveryActions);
  }

  // v0.5-fix: the generated city view is one image; the regions reserved in
  // the prompt become real buttons with a hover/focus highlight.
  /**
   * @param {LocationView} loc
   * @param {string | null} backgroundUrl
   * @returns {HTMLElement | null}
   */
  function buildLocationScene(loc, backgroundUrl) {
    const spots = hotspotsForLocation(loc.id);
    // Landmarks are optional: a location with a generated background but no
    // reserved hotspots should still show the scene, just without click zones.
    if (!backgroundUrl) return null;
    const scene = document.createElement('div');
    scene.className = 'location-scene';
    const image = document.createElement('img');
    image.className = 'location-scene-img';
    image.src = backgroundUrl;
    image.alt = t(loc.nameKey ?? '');
    image.draggable = false;
    scene.append(image);
    for (const spot of spots) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `location-hotspot location-hotspot-${spot.kind}`;
      btn.style.left = `${spot.x * 100}%`;
      btn.style.top = `${spot.y * 100}%`;
      btn.style.width = `${spot.w * 100}%`;
      btn.style.height = `${spot.h * 100}%`;
      btn.disabled = !loc.isCurrent;
      const label = document.createElement('span');
      label.className = 'location-hotspot-label';
      label.textContent = t(spot.labelKey);
      btn.append(label);
      btn.title = t(spot.labelKey);
      btn.setAttribute('aria-label', t(spot.labelKey));
      btn.addEventListener('click', () => {
        if (busy || !currentLoc?.isCurrent) return;
        errorEl.textContent = '';
        messageEl.textContent = '';
        if (spot.kind === 'npc') {
          openNpcDialog(spot.target ?? '', errorEl, {
            onQuests: () => options.onQuests?.(),
            onQuestsChanged: () => options.onQuestsChanged?.(),
            onContracts: () => options.onContracts?.(),
            onCharacter: (updated) => {
              character = updated;
              options.onCharacterUpdated?.(updated);
              renderActions();
            },
          });
        } else if (spot.kind === 'shop') {
          options.onShop?.(spot.target ?? '');
        } else if (spot.kind === 'craft') {
          (options.onWorkshop ?? options.onCraft)?.();
        } else if (spot.kind === 'rest') {
          runAction(rest, () => {
            messageEl.textContent = t('ui.location.rest_done');
          });
        } else if (spot.kind === 'dungeon') {
          const dungeon = dungeonCatalog.find((entry) => entry.id === spot.target);
          if (dungeon) enterDungeonFlow(dungeon);
        }
      });
      scene.append(btn);
    }
    return scene;
  }

  const SCENE_DIRECTIONS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];

  /**
   * @param {number} dx
   * @param {number} dy
   * @returns {string}
   */
  function directionFor(dx, dy) {
    const angle = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
    return SCENE_DIRECTIONS[Math.round(angle / 45) % 8];
  }

  /** @param {LocationConnection} conn */
  async function travelFromScene(conn) {
    if (busy) return;
    if (!canTravelFrom) {
      options.onMap?.();
      return;
    }
    busy = true;
    errorEl.textContent = '';
    const result = await travelWithProgress(
      progressEl,
      conn.to,
      t(conn.nameKey ?? ''),
      TRAVEL_TIME_MS[conn.type ?? ''] ?? TRAVEL_TIME_MS.plain,
    );
    busy = false;
    if (result.status === 200) {
      options.onTraveled?.(result.data);
      return;
    }
    const code = result.data?.error ?? 'unknown_location';
    errorEl.textContent =
      code === 'active_dungeon_run'
        ? t('ui.dungeon.error.active_dungeon_run')
        : t(`ui.map.error.${code}`);
  }

  /** @param {LocationView} _loc */
  function buildLocationLore(_loc) {
    const lore = document.createElement('section');
    lore.className = 'location-scene-lore';
    lore.id = 'location-scene-lore';
    lore.hidden = true;
    lore.setAttribute('role', 'dialog');
    lore.setAttribute('aria-label', t('ui.location.scene.about'));
    const loreHead = document.createElement('div');
    loreHead.className = 'location-scene-lore-head';
    const loreTitle = document.createElement('h3');
    loreTitle.textContent = t('ui.location.scene.about');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'scene-lore-close';
    close.textContent = '×';
    close.setAttribute('aria-label', t('ui.location.scene.close'));
    loreHead.append(loreTitle, close);
    sceneLoreBody = document.createElement('div');
    sceneLoreBody.className = 'location-scene-lore-body';
    lore.append(loreHead, sceneLoreBody);
    body.append(lore);

    /** @param {boolean} open */
    const setLore = (open) => {
      lore.hidden = !open;
      sceneLoreAboutBtn?.setAttribute('aria-expanded', String(open));
      if (open) {
        close.focus();
      } else {
        sceneLoreAboutBtn?.focus();
      }
    };
    close.addEventListener('click', () => setLore(false));
    lore.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') setLore(false);
    });
    sceneLoreEl = lore;
    sceneLoreSet = setLore;
  }

  /** @param {LocationView} loc */
  function buildLocationInfoBlock(loc) {
    const info = document.createElement('div');
    info.className = 'location-scene-info location-actions-info';
    const meta = document.createElement('span');
    meta.className = 'scene-info-meta';
    meta.textContent = `${TYPE_ICONS[loc.type] ?? '❓'} ${t(`ui.location.type.${loc.type}`)} · ${t('ui.location.danger', {
      level: loc.effectiveDangerLevel ?? loc.dangerLevel ?? 0,
    })}`;
    info.append(meta);
    const controllerId = loc.activeControllerId ?? loc.controllingFaction;
    if (controllerId) {
      const faction = document.createElement('span');
      faction.className = 'scene-info-chip';
      faction.textContent = t(`faction.${controllerId}.name`);
      info.append(faction);
    } else if (loc.freeCity) {
      const free = document.createElement('span');
      free.className = 'scene-info-chip';
      free.textContent = t('ui.map.free_city');
      info.append(free);
    }
    if (Number(loc.garrison) > 0) {
      const garrison = document.createElement('span');
      garrison.className = 'scene-info-chip';
      garrison.textContent = t('ui.location.garrison', { count: loc.garrison ?? 0 });
      info.append(garrison);
    }
    if (loc.event) {
      const event = document.createElement('span');
      event.className = `scene-info-chip scene-info-event tone-${loc.event.tone}`;
      event.textContent = t(loc.event.nameKey);
      event.dataset.tooltip = t(loc.event.descriptionKey);
      event.title = t(loc.event.descriptionKey);
      info.append(event);
    }
    const setLore = sceneLoreSet;
    if (setLore) {
      const about = document.createElement('button');
      about.type = 'button';
      about.className = 'scene-lore-btn';
      about.textContent = t('ui.location.scene.about');
      about.setAttribute('aria-expanded', String(!(sceneLoreEl?.hidden ?? true)));
      about.setAttribute('aria-controls', 'location-scene-lore');
      about.addEventListener('click', () => {
        setLore(Boolean(sceneLoreEl?.hidden));
      });
      sceneLoreAboutBtn = about;
      info.append(about);
    }
    return info;
  }

  /**
   * @param {HTMLElement} scene
   * @param {LocationView} loc
   * @param {any} worldData
   * @param {Map<string, string>} questBadges
   */
  function buildSceneOverlays(scene, loc, worldData, questBadges) {
    const npcIds = loc.npcIds ?? [];
    if (npcIds.length > 0) {
      const strip = document.createElement('div');
      strip.className = 'location-scene-npcs';
      strip.setAttribute('aria-label', t('ui.location.scene.npcs'));
      for (const npcId of npcIds) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'scene-npc';
        btn.dataset.npcId = npcId;
        btn.disabled = !loc.isCurrent;
        btn.append(npcPortrait(
          { id: npcId, portrait: loc.npcPortraits?.[npcId] },
          '💬',
          'scene-npc-portrait',
        ));
        const envoyFaction = ENVOY_FACTIONS[npcId];
        if (envoyFaction) {
          btn.append(spriteIcon(
            [`/assets/icons/factions/${envoyFaction}.png`],
            '🏳',
            'scene-npc-flag',
          ));
        }
        setSceneNpcBadge(btn, npcId, questBadges.get(npcId) ?? '');
        btn.addEventListener('click', () => {
          if (!loc.isCurrent) return;
          errorEl.textContent = '';
          messageEl.textContent = '';
          openNpcDialog(npcId, errorEl, npcDialogHandlers());
        });
        strip.append(btn);
      }
      scene.append(strip);
      sceneNpcStrip = strip;
      sceneHasNpcs = true;
    }

    const byId = new Map(
      (worldData?.locations ?? []).map(
        (/** @type {any} */ entry) => [entry.id, entry],
      ),
    );
    const here = byId.get(loc.id) ?? loc;
    const slots = new Map();
    if (here?.coords) {
      for (const conn of loc.connections ?? []) {
        const target = byId.get(conn.to);
        if (!target?.coords) continue;
        const dir = directionFor(
          target.coords.x - here.coords.x,
          target.coords.y - here.coords.y,
        );
        const slot = slots.get(dir) ?? 0;
        slots.set(dir, slot + 1);
        const type = conn.locationType ? t(`ui.location.type.${conn.locationType}`) : '';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `scene-exit scene-exit-${dir}`;
        btn.style.setProperty('--slot', String(slot));
        const tip = type ? `${t(conn.nameKey ?? '')} · ${type}` : t(conn.nameKey ?? '');
        btn.dataset.tooltip = tip;
        btn.title = tip;
        btn.setAttribute('aria-label', t('ui.location.scene.exit_to', {
          name: t(conn.nameKey ?? ''),
        }));
        btn.addEventListener('click', () => void travelFromScene(conn));
        scene.append(btn);
        sceneHasArrows = true;
      }
    }
  }

  /**
   * @param {PoiView} poi
   * @param {number} index
   * @param {{ x: number, y: number }[]} used
   * @returns {{ x: number, y: number }}
   */
  function poiPlacement(poi, index, used) {
    const hash = hashString(`${currentLoc?.id ?? ''}:${poi.id}:${poi.siteKey}`);
    const start = hash % POI_SLOTS.length;
    // Walk the slot ring from the hashed start and take the first free cell.
    // A candidate must keep POI_MIN_DX from every already placed prop; a small
    // jitter is applied only after the cell passed that check.
    for (let step = 0; step < POI_SLOTS.length; step += 1) {
      const slot = POI_SLOTS[(start + step) % POI_SLOTS.length];
      const jitterX = ((hash >>> (8 + step * 4)) % 5) - 2;
      const jitterY = ((hash >>> (16 + step * 2)) % 3) - 1;
      const candidate = { x: slot[0] + jitterX, y: slot[1] + jitterY };
      const free = used.every((point) => Math.abs(point.x - candidate.x) >= POI_MIN_DX);
      if (free) {
        used.push(candidate);
        return candidate;
      }
    }
    // Defensive fallback for a future >3 POI set: offset inward instead of
    // drawing two props on the same pixel.
    const fallback = {
      x: 30 + ((index * 17) % 40),
      y: 64 - (index >= POI_SLOTS.length ? 12 : 0),
    };
    used.push(fallback);
    return fallback;
  }

  /** @param {PoiView} poi */
  function poiPropFor(poi) {
    const variants =
      POI_PROP_SETS[poi.siteKey ?? ''] ?? POI_PROP_SETS.abandoned;
    const hash = hashString(`${currentLoc?.id ?? ''}:${poi.id}:${poi.siteKey}`);
    return variants[hash % variants.length] ?? variants[0] ?? '';
  }

  /**
   * @param {HTMLElement | null} anchor
   * @param {any} loot
   */
  function showPoiFoundLabel(anchor, loot) {
    if (!sceneEl) return;
    const label = document.createElement('span');
    label.className = 'scene-poi-found';
    label.textContent = t('ui.location.poi.found', { loot });
    label.style.left = anchor?.style.left || '50%';
    label.style.top = anchor?.style.top || '70%';
    sceneEl.append(label);
    const remove = () => label.remove();
    label.addEventListener('animationend', remove, { once: true });
    window.setTimeout(remove, 2600);
  }

  /**
   * @param {PoiView} poi
   * @param {HTMLButtonElement} button
   */
  async function searchPoiFromScene(poi, button) {
    if (busy) return;
    busy = true;
    errorEl.textContent = '';
    messageEl.textContent = '';
    button.disabled = true;
    const res = await searchPoi(String(poi.id), getLang());
    busy = false;
    if (res.status === 200 && res.data) {
      if (currentLoc) {
        currentLoc.pois = (currentLoc.pois ?? []).filter((entry) => entry.id !== poi.id);
      }
      if (res.data.outcome === 'ambush' && res.data.battleId) {
        options.onBattle?.(res.data.battleId);
        return;
      }
      character = res.data.character ?? character;
      options.onCharacterUpdated?.(character);
      const loot = (res.data.loot ?? [])
        .map((/** @type {any} */ entry) => `${t(entry.nameKey)} ×${entry.qty}`)
        .join(', ');
      // Keep the result on the object the player clicked instead of moving
      // their eyes to the action-panel footer.
      showPoiFoundLabel(button, loot);
      renderActions();
      refreshScenePois();
      return;
    }
    if (res.data?.error === 'poi_unavailable') {
      if (currentLoc) {
        currentLoc.pois = (currentLoc.pois ?? []).filter((entry) => entry.id !== poi.id);
      }
      messageEl.textContent = t('ui.location.poi.empty');
      renderActions();
      refreshScenePois();
      return;
    }
    errorEl.textContent = t('ui.location.poi.error');
    button.disabled = false;
  }

  /**
   * @param {HTMLElement} scene
   * @param {LocationView} loc
   */
  function buildScenePois(scene, loc) {
    const pois = loc.isCurrent ? (loc.pois ?? []) : [];
    if (pois.length === 0) return;
    const layer = document.createElement('div');
    layer.className = 'scene-pois';
    /** @type {{ x: number, y: number }[]} */
    const placed = [];
    pois.forEach((poi, index) => {
      const point = poiPlacement(poi, index, placed);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'scene-poi';
      button.dataset.poiId = String(poi.id);
      button.style.left = `${point.x}%`;
      button.style.top = `${point.y}%`;
      const title = t(poi.titleKey ?? '');
      const hint = `${title} · ${t('ui.location.poi.search')}`;
      button.dataset.tooltip = hint;
      button.title = hint;
      button.setAttribute('aria-label', hint);
      const image = document.createElement('img');
      image.className = 'scene-poi-img';
      image.src = `/assets/poi/${poiPropFor(poi)}.png`;
      image.alt = '';
      image.draggable = false;
      button.append(image);
      const badge = document.createElement('span');
      badge.className = 'scene-poi-badge';
      badge.textContent = '🔍';
      badge.setAttribute('aria-hidden', 'true');
      button.append(badge);
      button.addEventListener('click', () => void searchPoiFromScene(poi, button));
      layer.append(button);
    });
    scene.append(layer);
    scenePoiLayer = layer;
  }

  function refreshScenePois() {
    scenePoiLayer?.remove();
    scenePoiLayer = null;
    if (sceneEl && currentLoc) buildScenePois(sceneEl, currentLoc);
  }

  /** @param {CaravanView} caravan */
  async function startCaravanBattle(caravan) {
    if (busy) return;
    busy = true;
    errorEl.textContent = '';
    messageEl.textContent = '';
    renderActions();
    const res = await attackCaravan(String(caravan.id), getLang());
    busy = false;
    if (res.status === 200 && res.data?.battleId) {
      options.onBattle?.(res.data.battleId);
      return;
    }
    errorEl.textContent = t('ui.location.caravan.error');
    renderActions();
  }

  /** @param {ActivityView} activity */
  async function joinSceneActivity(activity) {
    if (busy) return;
    busy = true;
    errorEl.textContent = '';
    messageEl.textContent = '';
    const res = await joinActivity(activity.id, getLang());
    busy = false;
    if (res.status === 200 && res.data?.battle?.id) {
      options.onBattle?.(res.data.battle.id);
      return;
    }
    errorEl.textContent = t('ui.world.error.unavailable');
    renderActions();
  }

  function clearSceneActivities() {
    sceneActivityLayer?.remove();
    sceneActivityLayer = null;
  }

  /** @param {LocationView} loc */
  function scheduleSceneActivities(loc) {
    const generation = ++sceneActivityGeneration;
    clearSceneActivities();
    if (!sceneEl || !loc.isCurrent) return;
    getActivities()
      .then((res) => {
        if (generation !== sceneActivityGeneration || currentLoc?.id !== loc.id || !sceneEl) {
          return;
        }
        try {
          buildSceneActivities(
            sceneEl,
            loc,
            res?.status === 200 ? res.data?.activities : null,
          );
        } catch (err) {
          console.warn('scene activities unavailable', err);
        }
      })
      .catch(() => {
        // The location screen already works without the decorative layer.
      });
  }

  /**
   * @param {HTMLElement} scene
   * @param {LocationView} loc
   * @param {ActivityView[]} activities
   */
  function buildSceneActivities(scene, loc, activities) {
    if (!loc.isCurrent) return;
    const entries = [];
    for (const caravan of loc.caravans ?? []) {
      entries.push({
        kind: 'caravan',
        title: t(caravan.nameKey ?? ''),
        description: t('ui.location.caravan.event', { item: t(caravan.nameKey ?? '') }),
        badge: '🚚',
        caravan,
      });
    }
    for (const activity of activities ?? []) {
      if (
        activity.kind !== 'solo_battle' ||
        activity.locationId !== loc.id
      ) {
        continue;
      }
      entries.push({
        kind: activitySceneKind(activity),
        title: t(activity.titleKey),
        description: t(activity.descriptionKey, {
          location: t(activity.locationNameKey ?? ''),
        }),
        badge: '⚔',
        activity,
      });
    }
    if (entries.length === 0) return;

    clearSceneActivities();
    const layer = document.createElement('div');
    layer.className = 'scene-activities';
    // Between the title and the top-right info chip: the art is square now,
    // so it must sit beside those overlays instead of covering them.
    const slots = [[40, 56], [62, 56], [51, 38]];
    /** @type {{ x: number, y: number }[]} */
    const used = [];
    entries.forEach((entry, index) => {
      let point = null;
      for (let step = 0; step < slots.length; step += 1) {
        const slot = slots[(index + step) % slots.length];
        if (used.every((other) => Math.abs(other.x - slot[0]) >= 18)) {
          point = { x: slot[0], y: slot[1] };
          break;
        }
      }
      if (!point) {
        point = { x: 28 + ((index * 22) % 44), y: 40 + (index % 2) * 10 };
      }
      used.push(point);

      const button = document.createElement('button');
      button.type = 'button';
      button.className = `scene-activity kind-${entry.kind}`;
      button.style.left = `${point.x}%`;
      button.style.top = `${point.y}%`;
      const hint = entry.description ? `${entry.title} · ${entry.description}` : entry.title;
      button.dataset.tooltip = hint;
      button.title = hint;
      button.setAttribute('aria-label', hint);
      button.append(buildSceneActivityStage(
        /** @type {'caravan' | 'crossfire' | 'faction' | 'stalker'} */ (entry.kind),
        {
        seed: hashString(`${loc.id}:${entry.activity?.id ?? entry.caravan?.id ?? index}`),
          controllingFaction: loc.activeControllerId ?? loc.controllingFaction,
        },
      ));
      const badge = document.createElement('span');
      badge.className = 'scene-activity-badge';
      badge.textContent = entry.badge;
      badge.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'scene-activity-label';
      label.textContent = entry.title;
      button.append(badge, label);
      button.addEventListener('click', () => {
        if (entry.caravan) void startCaravanBattle(entry.caravan);
        else if (entry.activity) void joinSceneActivity(entry.activity);
      });
      layer.append(button);
    });
    scene.append(layer);
    sceneActivityLayer = layer;
  }

  /**
   * @param {() => Promise<any>} request
   * @param {(data: any) => void} onSuccess
   */
  async function runAction(request, onSuccess) {
    if (busy) return;
    busy = true;
    errorEl.textContent = '';
    messageEl.textContent = '';
    renderActions();

    let status = 0;
    let data = null;
    try {
      ({ status, data } = await request());
    } catch (err) {
      console.error(err);
    }
    busy = false;
    if (status === 200 && data) {
      character = data.character ?? character;
      onSuccess(data);
    } else {
      errorEl.textContent = describeError(data);
    }
    renderActions();
  }

  async function attackLocalGarrison() {
    const loc = currentLoc;
    if (busy || !options.onBattle || !loc) return;
    busy = true;
    errorEl.textContent = '';
    messageEl.textContent = '';
    renderActions();
    const { status, data } = await attackGarrison(loc.id).catch(() => ({
      status: 0,
      data: null,
    }));
    busy = false;
    if (status === 201 && data?.battleId) {
      options.onBattle(data.battleId);
      return;
    }
    errorEl.textContent = describeError(data);
    renderActions();
  }

  (async () => {
    const [
      { status, data: loc },
      worldRes,
      charRes,
      invRes,
      dungeonRes,
      catalog,
      questRes,
      teleportRes,
      cityReportRes,
    ] = await Promise.all([
      getLocation(locationId),
      getWorld(),
      getCharacter(),
      getInventory(),
      getDungeonCurrent().catch(() => ({ status: 0, data: null })),
      loadDungeons(),
      getQuests().catch(() => ({ status: 0, data: null })),
      getTeleports().catch(() => ({ status: 0, data: null })),
      getCityReport().catch(() => ({ status: 0, data: null })),
    ]);
    if (status !== 200) {
      // Not visible / unknown — fall back to the map.
      options.onMap?.();
      return;
    }
    const currentId = worldRes.status === 200 ? worldRes.data.current : null;
    canTravelFrom = loc.isCurrent && currentId === loc.id;
    const questBadges = npcQuestBadges(
      questRes.status === 200 ? questRes.data : null,
      loc.isCurrent && currentId === loc.id,
    );

    currentLoc = loc;
    buildLocationLore(loc);
    const locationBg = locationBackgroundUrl(loc.id);
    if (locationBg) wrap.style.setProperty('--location-bg', `url(${locationBg})`);
    sceneEl = buildLocationScene(loc, locationBg);
    if (sceneEl) {
      buildSceneOverlays(sceneEl, loc, worldRes.status === 200 ? worldRes.data : null, questBadges);
      buildScenePois(sceneEl, loc);
      // Activities are decorative: fetch them after the screen is already on
      // screen so a slow/failing /api/activities can never blank the Location
      // tab or hold up shops, quests, travel and services.
      scheduleSceneActivities(loc);
    }
    if (charRes.status === 200) character = charRes.data.character;
    if (invRes.status === 200) inventory = invRes.data.items ?? [];
    // v0.2-C2b-fix: GET /current also reports finished runs (the result screen
    // needs them), so only an active one offers "Continue dungeon".
    activeDungeonRun =
      dungeonRes.status === 200 && dungeonRes.data?.run?.status === 'active'
        ? dungeonRes.data.run
        : null;
    dungeonCatalog = catalog;
    teleportRoutes =
      teleportRes.status === 200 && Array.isArray(teleportRes.data?.routes)
        ? teleportRes.data.routes
        : [];

    title.textContent = `${t(loc.nameKey)}${loc.isCurrent ? ` — ${t('ui.location.current')}` : ''}`;
    routeBtn.hidden = loc.isCurrent;

    const hazardEl = document.createElement('p');
    hazardEl.className = 'location-hazard';
    const hazardParts = [];
    if (loc.radiation) {
      hazardParts.push(t('ui.location.radiation', {
        min: loc.radiation.min,
        max: loc.radiation.max,
      }));
    }
    if (loc.blockade) {
      const band = t(`ui.blockade.band.${loc.blockade.dangerBand}`);
      hazardParts.push(loc.blockade.status === 'safe'
        ? t('ui.location.blockade.cleared')
        : t('ui.location.blockade', {
            name: t(loc.blockade.nameKey),
            band,
          }));
    }
    hazardEl.textContent = hazardParts.join(' ? ');
    hazardEl.hidden = hazardParts.length === 0;

    // Stage 7: respawn status is shown for non-city locations.
    const respawnEl = document.createElement('p');
    respawnEl.className = 'location-meta';
    if (loc.type !== 'city') {
      const respawnAt = loc.respawnAt ? parseDbTime(loc.respawnAt) : 0;
      if (respawnAt > Date.now()) {
        const min = Math.ceil((respawnAt - Date.now()) / 60_000);
        respawnEl.textContent = t('ui.location.respawn_wait', { min });
      } else {
        respawnEl.textContent = t('ui.location.respawn_ready');
      }
    }

    const desc = document.createElement('p');
    desc.className = 'location-desc';
    desc.textContent = t(loc.descriptionKey);

    const ambient = document.createElement('div');
    ambient.className = 'location-ambient';
    for (const key of loc.ambientKeys) {
      const line = document.createElement('p');
      line.textContent = t(key);
      ambient.append(line);
    }

    // v0.6-LAN3: deterministic world event + faction control.
    const worldInfo = document.createElement('div');
    worldInfo.className = 'location-world-info';
    if (loc.event) {
      const event = document.createElement('div');
      event.className = `location-event tone-${loc.event.tone}`;
      const name = document.createElement('strong');
      name.textContent = t(loc.event.nameKey);
      const desc = document.createElement('span');
      desc.textContent = t(loc.event.descriptionKey);
      const until = document.createElement('span');
      until.className = 'location-event-until';
      until.textContent = t('ui.location.event.until', {
        when: new Date(loc.event.windowEnd).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      });
      event.append(name, desc, until);
      worldInfo.append(event);
    }
    const controllerId = loc.activeControllerId ?? loc.controllingFaction;
    if (controllerId) {
      const control = document.createElement('p');
      control.className = 'location-faction-control';
      control.textContent = t('ui.location.faction_control', {
        faction: t(`faction.${controllerId}.name`),
      });
      worldInfo.append(control);
    } else if (loc.freeCity) {
      const control = document.createElement('p');
      control.className = 'location-faction-control';
      control.textContent = t('ui.map.free_city');
      worldInfo.append(control);
    }

    // Stage 8: named NPCs of the location; a click opens the dialog modal.
    const npcList = document.createElement('div');
    npcList.className = 'npc-list';
    for (const npcId of loc.npcIds ?? []) {
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary npc-item';
      const body = document.createElement('span');
      body.className = 'npc-item-body';
      const label = document.createElement('span');
      label.className = 'npc-item-name';
      label.textContent = t(`npc.${npcId}.name`);
      body.append(label);
      const envoyFaction = ENVOY_FACTIONS[npcId];
      if (envoyFaction) {
        btn.classList.add('npc-item-envoy');
        const role = document.createElement('span');
        role.className = 'npc-item-role';
        role.append(
          spriteIcon(
            [`/assets/icons/factions/${envoyFaction}.png`],
            '🏳',
            'npc-item-flag',
          ),
        );
        const roleText = document.createElement('span');
        roleText.textContent = t('ui.npc.role.envoy');
        role.append(roleText);
        body.append(role);
      }
      btn.append(
        npcPortrait(
          { id: npcId, portrait: loc.npcPortraits?.[npcId] },
          '💬',
          'npc-portrait',
        ),
        body,
      );
      btn.addEventListener('click', () => {
        errorEl.textContent = '';
        openNpcDialog(npcId, errorEl, npcDialogHandlers());
      });
      npcList.append(btn);
    }

    // v0.6-LAN: every active battle in this location is listed separately, so
    // a location with several fights no longer hides all but the first one.
    const battleEntries = loc.activeBattles ?? (loc.activeBattle ? [loc.activeBattle] : []);
    let battleTitle = null;
    let battleSection = null;
    if (battleEntries.length > 0) {
      battleTitle = document.createElement('h3');
      battleTitle.className = 'location-connections-title';
      battleTitle.textContent = t('ui.location.battle.local_title');
      battleSection = document.createElement('div');
      battleSection.className = 'location-battles';
      for (const battle of battleEntries) {
        const panel = document.createElement('div');
        panel.className = 'panel location-battle';
        const hostLine = document.createElement('p');
        hostLine.className = 'location-battle-host';
        hostLine.textContent = t('ui.location.battle.host', {
          name: battle.hostName || '—',
        });
        const roster = document.createElement('div');
        roster.className = 'location-battle-roster';
        for (const participant of battle.participants) {
          const row = document.createElement('span');
          row.className = `location-battle-player side-${participant.side}`;
          row.textContent = `${participant.name} · ${t(
            `ui.location.battle.side.${participant.side}`,
          )} · ${participant.hp}/${participant.hpMax}${participant.disconnectedAt ? ` · ${t('ui.battle.participant.offline')}` : ''}`;
          roster.append(row);
        }
        panel.append(hostLine, roster);
        if (!battle.joined) {
          const note = document.createElement('p');
          note.className = 'location-meta location-battle-note';
          note.textContent = t('ui.location.battle.not_joined');
          panel.append(note);
        }
        if (battle.joined) {
          const joinBtn = document.createElement('button');
          joinBtn.className = 'btn';
          joinBtn.textContent = t('ui.location.battle.open');
          joinBtn.addEventListener('click', () => options.onBattle?.(battle.id));
          panel.append(joinBtn);
        } else if (battle.canJoin) {
          const actions = document.createElement('div');
          actions.className = 'screen-buttons location-battle-actions';
          const ally = document.createElement('button');
          ally.className = 'btn';
          ally.textContent = t('ui.location.battle.ally');
          const enemy = document.createElement('button');
          enemy.className = 'btn btn-danger';
          enemy.textContent = t('ui.location.battle.enemy');
          /** @param {string} side */
          const join = async (side) => {
            ally.disabled = true;
            enemy.disabled = true;
            errorEl.textContent = '';
            const res = await joinBattle(battle.id, side, getLang());
            if (res.status === 200 && res.data?.state?.id) {
              options.onBattle?.(res.data.state.id);
              return;
            }
            ally.disabled = false;
            enemy.disabled = false;
            errorEl.textContent = t('ui.location.battle.error');
          };
          ally.addEventListener('click', () => void join('ally'));
          enemy.addEventListener('click', () => void join('enemy'));
          actions.append(ally, enemy);
          panel.append(actions);
        } else {
          const note = document.createElement('p');
          note.className = 'location-meta';
          note.textContent = t('ui.location.battle.cannot_join');
          panel.append(note);
        }
        battleSection.append(panel);
      }
    }

    const connTitle = document.createElement('h3');
    connTitle.className = 'location-connections-title';
    connTitle.textContent = t('ui.location.connections');

    const connList = document.createElement('div');
    connList.className = 'location-connections';
    let traveling = false;
    for (const conn of loc.connections) {
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary connection-btn';
      btn.textContent = `${TYPE_ICONS[conn.locationType] ?? '❓'} ${t(conn.nameKey ?? '')}`;
      btn.addEventListener('click', async () => {
        if (traveling) return;
        errorEl.textContent = '';
        if (!canTravelFrom) {
          // Not standing here — traveling is impossible, go look at the map.
          options.onMap?.();
          return;
        }
        traveling = true;
        const result = await travelWithProgress(
          progressEl,
          conn.to,
          t(conn.nameKey ?? ''),
          TRAVEL_TIME_MS[conn.type] ?? TRAVEL_TIME_MS.plain,
        );
        traveling = false;
        if (result.status === 200) {
          options.onTraveled?.(result.data);
        } else {
          const code = result.data?.error ?? 'unknown_location';
          errorEl.textContent =
            code === 'active_dungeon_run'
              ? t('ui.dungeon.error.active_dungeon_run')
              : t(`ui.map.error.${code}`);
        }
      });
      connList.append(btn);
    }

    // The scene and the action panel are the main window and must stay in the
    // first viewport. Story text, NPCs and connections follow below.
    if (sceneEl) {
      sceneEl.append(head);
      body.append(sceneEl);
    } else {
      body.append(head);
    }
    body.append(actionsEl, messageEl);
    if (!hazardEl.hidden) body.append(hazardEl);
    if (loc.type !== 'city') body.append(respawnEl);
    if (sceneLoreBody) {
      sceneLoreBody.append(desc, ambient, worldInfo);
    } else {
      body.append(desc, ambient, worldInfo);
    }
    if (!sceneHasNpcs && npcList.children.length > 0) body.append(npcList);
    if (battleTitle && battleSection) body.append(battleTitle, battleSection);
    if (!sceneHasArrows) body.append(connTitle, connList);
    renderActions();
    renderNearbyPanel(loc, {
      onBattle: options.onBattle,
      onOpenLocation: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
    });
    const report = cityReportRes?.data?.report;
    if (report) showCityReport(report);
  })();
}
