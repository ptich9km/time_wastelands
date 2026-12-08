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
  travel,
  rest,
  heal,
  useItem,
  getDungeonCurrent,
  enterDungeon,
  trainRecipe,
  attackCaravan,
  joinBattle,
  searchPoi,
} from '../api.js';
import { getLang, t } from '../i18n.js';
import { TYPE_ICONS, TRAVEL_TIME_MS, travelWithProgress } from './map.js';
import { availableDungeons, loadDungeons } from '../dungeon-catalog.js';
import { npcPortrait, spriteIcon } from '../icons.js';
import { locationBackgroundUrl } from '../battle/backgrounds.js';
import { hotspotsForLocation } from '../location-hotspots.js';
import { openProfessionModal } from './profession.js';
import { compareNpcQuests, questErrorText, questLockedText, rewardsText } from './quests.js';
import { dungeonErrorText } from './dungeon.js';
import { renderNearbyPanel } from './nearby-panel.js';

const REST_COOLDOWN_MS = 5 * 60 * 1000;

// v0.8: envoys are people with a name and a faction, not "Soviet Envoy".
// The city button shows the faction flag and the role label under the name.
const ENVOY_FACTIONS = {
  soviet_envoy: 'soviet',
  usa_envoy: 'usa',
  europe_envoy: 'europe',
  china_envoy: 'china',
};

function cooldownRemainingSec(lastRestAt) {
  if (!lastRestAt) return 0;
  const elapsed = Date.now() - Date.parse(lastRestAt);
  if (!Number.isFinite(elapsed) || elapsed >= REST_COOLDOWN_MS) return 0;
  return Math.ceil((REST_COOLDOWN_MS - elapsed) / 1000);
}

// world_state timestamps written by SQLite datetime('now') carry no timezone;
// treat them as UTC, matching the server-side comparison.
function parseDbTime(value) {
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  return Date.parse(normalized);
}

function describeError(data) {
  const code = data?.error;
  if (code === 'rest_cooldown') {
    return t('ui.location.rest.cooldown', { sec: data.remainingSec });
  }
  if (code === 'full_hp') return t('ui.location.rest.full_hp');
  // v0.2-C2b-fix: travel/rest/heal are blocked while a dungeon run is active.
  if (code === 'active_dungeon_run') return t('ui.dungeon.error.active_dungeon_run');
  if (code === 'active_mission_run') return t('ui.location.error.active_mission_run');
  if (code === 'not_in_city' || code === 'not_enough_money' || code === 'no_medkit') {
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
async function renderNpcQuests(npcId, container, handlers, message = '') {
  container.replaceChildren();
  const { status, data } = await getQuests();
  if (status !== 200 || !data) return;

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

const TRAINER_ERRORS = new Set([
  'already_known',
  'not_enough_money',
  'level',
  'profession',
  'not_here',
  'not_found',
  'no_character',
]);

function trainerErrorText(code) {
  return TRAINER_ERRORS.has(code) ? t(`ui.trainer.error.${code}`) : t('ui.error.data');
}

// v0.3: trainer block of the NPC dialog. A successful purchase re-fetches the
// list so prices, money-dependent buttons and "known" states stay correct.
export async function renderNpcTraining(
  npcId,
  container,
  handlers = {},
  note = '',
  initialTraining = null,
) {
  container.replaceChildren();
  let entries = initialTraining;
  if (!entries) {
    const { status, data } = await getNpc(npcId, getLang());
    if (status !== 200 || !data?.npc) return;
    entries = data.npc.training ?? [];
  }
  if (entries.length === 0 && !note) return;

  const title = document.createElement('h4');
  title.className = 'npc-training-title';
  title.textContent = t('ui.trainer.title');
  const message = document.createElement('p');
  message.className = 'npc-training-message';
  message.textContent = note;
  container.append(title, message);

  const refresh = (text) => renderNpcTraining(npcId, container, handlers, text);

  for (const entry of entries) {
    const row = document.createElement('div');
    row.className = `npc-training-row${entry.known ? ' known' : ''}`;

    const name = document.createElement('span');
    name.className = 'npc-training-name';
    name.textContent = t(entry.nameKey);

    const price = document.createElement('span');
    price.className = 'npc-training-price';
    price.textContent = entry.price > 0
      ? t('ui.trainer.price', { price: entry.price })
      : t('ui.trainer.free');

    row.append(name, price);

    if (entry.known) {
      const known = document.createElement('span');
      known.className = 'npc-training-status';
      known.textContent = t('ui.trainer.known');
      row.append(known);
    } else if (entry.canBuy) {
      const btn = document.createElement('button');
      btn.className = 'btn npc-training-btn';
      btn.textContent = t('ui.trainer.button.buy');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await trainRecipe(npcId, entry.recipeId);
        if (res.status === 200) {
          handlers.onCharacter?.(res.data.character);
          await refresh(t('ui.trainer.learned', { name: t(entry.nameKey) }));
        } else {
          await refresh(trainerErrorText(res.data?.error));
        }
      });
      row.append(btn);
    } else {
      const error = document.createElement('span');
      error.className = 'npc-training-status error';
      error.textContent = trainerErrorText(entry.error);
      row.append(error);
    }

    container.append(row);
  }
}

// Stage 8: NPC dialog modal — line plus an optional rumor.
// v0.2-C1b: quest actions for the giver NPC and an entry to the quest log.
// v0.3: trainer NPCs sell recipes.
// handlers: { onQuests(), onCharacter(character) }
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

  const trainingSection = document.createElement('div');
  trainingSection.className = 'npc-training';
  dialog.append(trainingSection);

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
  renderNpcTraining(npcId, trainingSection, handlers, '', data.npc.training ?? []);
}

// options: { onMap(), onCharacter(), onTraveled(travelResult) }
export function renderLocation(root, locationId, options) {
  const wrap = document.createElement('div');
  wrap.className = 'location-screen';

  const head = document.createElement('div');
  head.className = 'location-head';
  const title = document.createElement('h2');
  title.className = 'location-title';
  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const mapBtn = document.createElement('button');
  mapBtn.className = 'btn btn-secondary';
  mapBtn.textContent = t('ui.location.button.map');
  mapBtn.prepend(spriteIcon(['/assets/icons/ui/nav_map.png'], '🗺', 'ui-icon'));
  mapBtn.addEventListener('click', () => options.onMap());
  const routeBtn = document.createElement('button');
  routeBtn.className = 'btn btn-secondary location-route-btn';
  routeBtn.textContent = t('ui.location.button.route');
  routeBtn.prepend(spriteIcon(['/assets/icons/ui/battle_move.png'], '➜', 'ui-icon'));
  routeBtn.hidden = true;
  routeBtn.addEventListener('click', () => options.onMap(currentLoc?.id));
  const charBtn = document.createElement('button');
  charBtn.className = 'btn btn-secondary';
  charBtn.textContent = t('ui.location.button.character');
  charBtn.prepend(spriteIcon(['/assets/icons/ui/nav_character.png'], '👤', 'ui-icon'));
  charBtn.addEventListener('click', () => options.onCharacter());
  buttons.append(mapBtn, routeBtn, charBtn);
  head.append(title, buttons);

  const body = document.createElement('div');
  body.append(head);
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

  let currentLoc = null;
  let character = null;
  let inventory = [];
  let activeDungeonRun = null;
  let dungeonCatalog = [];
  let busy = false;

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

  // v0.2-C2b: the server owns every rule (location, level, no other run/battle);
  // the client only forwards the id and shows the error inline.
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

  function renderActions() {
    actionsEl.replaceChildren();
    if (!currentLoc || !character) return;

    const sectionTitle = document.createElement('h3');
    sectionTitle.textContent = t('ui.location.actions');
    actionsEl.append(sectionTitle);

    const hpPct = character.hp_max > 0
      ? Math.round((character.hp_current / character.hp_max) * 100)
      : 0;
    const status = document.createElement('div');
    status.innerHTML = `
      <div class="hp-bar"><div class="hp-bar-fill" style="width:${hpPct}%"></div>
        <span class="bar-label">${t('ui.character.hp', { cur: character.hp_current, max: character.hp_max })}</span>
      </div>
      <p class="location-meta">${t('ui.character.money', { money: character.money })}</p>
    `;
    actionsEl.append(status);

    // v0.21: procedural points of interest. The outcome is hidden until the
    // player spends the search: a cache pays loot, an ambush starts a battle.
    if (currentLoc.isCurrent && currentLoc.pois?.length > 0) {
      const poiTitle = document.createElement('h4');
      poiTitle.className = 'location-poi-title';
      poiTitle.textContent = t('ui.location.poi.title');
      actionsEl.append(poiTitle);
      for (const poi of currentLoc.pois) {
        const row = document.createElement('div');
        row.className = 'location-poi';
        const text = document.createElement('div');
        text.className = 'location-poi-text';
        const name = document.createElement('strong');
        name.textContent = t(poi.titleKey);
        const desc = document.createElement('span');
        desc.textContent = t(poi.descriptionKey);
        text.append(name, desc);
        const btn = makeButton(t('ui.location.poi.search'), busy, async () => {
          if (busy) return;
          busy = true;
          errorEl.textContent = '';
          messageEl.textContent = '';
          renderActions();
          const res = await searchPoi(poi.id, getLang());
          busy = false;
          if (res.status === 200 && res.data) {
            currentLoc.pois = currentLoc.pois.filter((entry) => entry.id !== poi.id);
            if (res.data.outcome === 'ambush' && res.data.battleId) {
              options.onBattle?.(res.data.battleId);
              return;
            }
            character = res.data.character ?? character;
            options.onCharacterUpdated?.(character);
            const loot = (res.data.loot ?? [])
              .map((entry) => `${t(entry.nameKey)} ×${entry.qty}`)
              .join(', ');
            messageEl.textContent = t('ui.location.poi.found', { loot });
          } else if (res.data?.error === 'poi_unavailable') {
            currentLoc.pois = currentLoc.pois.filter((entry) => entry.id !== poi.id);
            messageEl.textContent = t('ui.location.poi.empty');
          } else {
            errorEl.textContent = t('ui.location.poi.error');
          }
          renderActions();
        });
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
      for (const dungeon of availableDungeons(dungeonCatalog, currentLoc.id, character.level)) {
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

    const fullHp = character.hp_current >= character.hp_max;

    if (currentLoc.type === 'city') {
      const remainingSec = cooldownRemainingSec(character.last_rest_at);
      let restText = t('ui.location.button.rest');
      if (fullHp) restText = t('ui.location.rest.full_hp');
      else if (remainingSec > 0) restText = t('ui.location.rest.cooldown', { sec: remainingSec });
      const restBtn = makeButton(restText, busy || fullHp || remainingSec > 0, () =>
        runAction(rest, () => {
          messageEl.textContent = t('ui.location.rest_done');
        }),
        'service_rest',
      );
      actionsEl.append(restBtn);

      const healCost = Math.max(5, character.hp_max - character.hp_current);
      const healBtn = makeButton(
        t('ui.location.button.heal', { cost: healCost }),
        busy || fullHp || character.money < healCost,
        () => {
          const healed = character.hp_max - character.hp_current;
          return runAction(heal, () => {
            messageEl.textContent = t('ui.location.healed', { hp: healed });
          });
        },
        'service_hospital',
      );
      if (!fullHp && character.money < healCost) {
        healBtn.title = t('ui.location.error.not_enough_money');
      }
      actionsEl.append(healBtn);

      // v0.5: the Arena belongs to Zarya, not to the character sheet. It is a
      // repeatable training fight: the trial quest is only the first reward.
      if (currentLoc.id === 'zarya' && options.onArena) {
        const arenaBtn = makeButton(t('ui.location.button.arena'), busy, () =>
          options.onArena?.(),
          'service_arena',
        );
        arenaBtn.classList.remove('btn-secondary');
        arenaBtn.classList.add('btn-danger', 'arena-open-btn');
        actionsEl.append(arenaBtn);
      }

      // Stage 8: shop entry point.
      if (currentLoc.shopId) {
        actionsEl.append(
          makeButton(t('ui.location.button.shop'), busy, () =>
            options.onShop(currentLoc.shopId),
            'service_shop',
          ),
        );
      }

      // v0.6: enlistment office (missions). The button appears only in cities
      // that actually host an office, and always when an operation is running.
      if (options.onMissions && (currentLoc.missionOffice || currentLoc.activeMissionRun)) {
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
        );
        craftBtn.classList.add('craft-open-btn');
        actionsEl.append(craftBtn);
      }

      // v0.2-B2b: profession choice and later changes are city services.
      const professionBtn = makeButton(
        character.profession
          ? t('ui.profession.change')
          : t('ui.profession.choose'),
        busy,
        () => {
          errorEl.textContent = '';
          openProfessionModal({
            current: character.profession,
            onChosen: (updated) => {
              character = updated;
              options.onCharacterUpdated?.(updated);
              renderActions();
            },
          });
        },
      );
      professionBtn.classList.add('profession-open-btn');
      actionsEl.append(professionBtn);

      // Stage 8: begging is offered only when truly desperate.
      const beggarEligible =
        character.money < 20 && character.hp_current < character.hp_max * 0.3;
      if (beggarEligible && currentLoc.npcIds?.length > 0) {
        const beggarBtn = makeButton(t('ui.location.button.beggar'), busy, () =>
          runAction(() => beggar(currentLoc.npcIds[0]), (data) => {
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
    if (currentLoc.type !== 'city') {
      if (currentLoc.shopId && options.onShop) {
        actionsEl.append(
          makeButton(t('ui.location.button.shop'), busy, () =>
            options.onShop?.(currentLoc.shopId),
            'service_shop',
          ),
        );
      }
      if (options.onMissions && (currentLoc.missionOffice || currentLoc.activeMissionRun)) {
        actionsEl.append(
          makeButton(t('ui.location.button.missions'), busy, () => options.onMissions?.(), 'service_missions'),
        );
      }
      if ((options.onWorkshop || options.onCraft) && currentLoc.crafting) {
        actionsEl.append(
          makeButton(t('ui.craft.button.workshop'), busy, () =>
            (options.onWorkshop ?? options.onCraft)?.(),
            'service_workshop',
          ),
        );
      }
    }

    // v0.8: caravans travel on roads, so the intercept button must not live
    // inside the city-only branch. Any location with an active caravan gets it.
    for (const caravan of currentLoc.caravans ?? []) {
      const caravanBtn = makeButton(
        t('ui.location.button.caravan', { item: t(caravan.nameKey) }),
        busy,
        async () => {
          if (busy) return;
          busy = true;
          errorEl.textContent = '';
          messageEl.textContent = '';
          renderActions();
          const res = await attackCaravan(caravan.id, getLang());
          busy = false;
          if (res.status === 200 && res.data?.battleId) {
            options.onBattle?.(res.data.battleId);
            return;
          }
          errorEl.textContent = t('ui.location.caravan.error');
          renderActions();
        },
        'service_caravan',
      );
      caravanBtn.classList.remove('btn-secondary');
      caravanBtn.classList.add('btn-danger', 'caravan-open-btn');
      actionsEl.append(caravanBtn);
    }

    // v0.6 Spec-15: a contract board can exist outside a city (camps, ruins).
    if (options.onContracts && currentLoc.contractBoard) {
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
  }

  // v0.5-fix: the generated city view is one image; the regions reserved in
  // the prompt become real buttons with a hover/focus highlight.
  function buildLocationScene(loc, backgroundUrl) {
    const spots = hotspotsForLocation(loc.id);
    if (!backgroundUrl || spots.length === 0) return null;
    const scene = document.createElement('div');
    scene.className = 'location-scene';
    const image = document.createElement('img');
    image.className = 'location-scene-img';
    image.src = backgroundUrl;
    image.alt = t(loc.nameKey);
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
          openNpcDialog(spot.target, errorEl, {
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
          options.onShop?.(spot.target);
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

  (async () => {
    const [{ status, data: loc }, worldRes, charRes, invRes, dungeonRes, catalog] =
      await Promise.all([
        getLocation(locationId),
        getWorld(),
        getCharacter(),
        getInventory(),
        getDungeonCurrent().catch(() => ({ status: 0, data: null })),
        loadDungeons(),
      ]);
    if (status !== 200) {
      // Not visible / unknown — fall back to the map.
      options.onMap();
      return;
    }
    const currentId = worldRes.status === 200 ? worldRes.data.current : null;
    const canTravelFrom = loc.isCurrent && currentId === loc.id;

    currentLoc = loc;
    const locationBg = locationBackgroundUrl(loc.id);
    if (locationBg) wrap.style.setProperty('--location-bg', `url(${locationBg})`);
    sceneEl = buildLocationScene(loc, locationBg);
    if (charRes.status === 200) character = charRes.data.character;
    if (invRes.status === 200) inventory = invRes.data.items ?? [];
    // v0.2-C2b-fix: GET /current also reports finished runs (the result screen
    // needs them), so only an active one offers "Continue dungeon".
    activeDungeonRun =
      dungeonRes.status === 200 && dungeonRes.data?.run?.status === 'active'
        ? dungeonRes.data.run
        : null;
    dungeonCatalog = catalog;

    title.textContent = `${t(loc.nameKey)}${loc.isCurrent ? ` — ${t('ui.location.current')}` : ''}`;
    routeBtn.hidden = loc.isCurrent;

    const meta = document.createElement('p');
    meta.className = 'location-meta';
    meta.textContent = `${t(`ui.location.type.${loc.type}`)} · ${t('ui.location.danger', { level: loc.dangerLevel })}`;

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
    if (loc.controllingFaction) {
      const control = document.createElement('p');
      control.className = 'location-faction-control';
      control.textContent = t('ui.location.faction_control', {
        faction: t(`faction.${loc.controllingFaction}.name`),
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
        openNpcDialog(npcId, errorEl, {
          onQuests: () => options.onQuests?.(),
          onQuestsChanged: () => options.onQuestsChanged?.(),
          onContracts: () => options.onContracts?.(),
          onCharacter: (updated) => {
            character = updated;
            options.onCharacterUpdated?.(updated);
            renderActions();
          },
        });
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
      battleTitle.textContent = t('ui.location.battle.title');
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
      btn.textContent = `${TYPE_ICONS[conn.locationType] ?? '❓'} ${t(conn.nameKey)}`;
      btn.addEventListener('click', async () => {
        if (traveling) return;
        errorEl.textContent = '';
        if (!canTravelFrom) {
          // Not standing here — traveling is impossible, go look at the map.
          options.onMap();
          return;
        }
        traveling = true;
        const result = await travelWithProgress(
          progressEl,
          conn.to,
          t(conn.nameKey),
          TRAVEL_TIME_MS[conn.type] ?? TRAVEL_TIME_MS.plain,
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
      });
      connList.append(btn);
    }

    if (sceneEl) body.append(sceneEl);
    body.append(meta);
    if (!hazardEl.hidden) body.append(hazardEl);
    if (loc.type !== 'city') body.append(respawnEl);
    body.append(desc, ambient, worldInfo, actionsEl, messageEl);
    if (npcList.children.length > 0) body.append(npcList);
    if (battleTitle && battleSection) body.append(battleTitle, battleSection);
    body.append(connTitle, connList);
    renderActions();
    renderNearbyPanel(loc, {
      onBattle: options.onBattle,
      onOpenLocation: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
    });
  })();
}
