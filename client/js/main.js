// Client entry: language + screen routing (create / character / map / location).

import {
  getHealth,
  getCharacter,
  getActiveBattle,
  getDungeonCurrent,
  getLocation,
  startBattle,
  getAuthMe,
  authLogout,
} from './api.js';
import { armAudioOnGesture } from './audio.js';
import { armMusicOnGesture, music } from './music.js';
import { initLang, setLang, t } from './i18n.js';
import { acquireTabLock } from './tab-lock.js';
import { installThemedTooltips } from './tooltip.js';
import {
  installBrowserNavGuard,
  installNavigationHotkeys,
  isEditableTarget,
} from './hotkeys.js';
import { renderAuth } from './screens/auth.js';
import { renderCharacterSelect } from './screens/character-select.js';
import { renderCharacterCreate } from './screens/character-create.js';
import { renderCharacter } from './screens/character.js';
import { clearOnboardingNav } from './screens/onboarding.js';
import { installDragDropGuard } from './item-drag.js';
import { renderMap } from './screens/map.js';
import { renderLocation } from './screens/location.js';

import { renderShop } from './screens/shop.js';
import { renderBank } from './screens/bank.js';
import { renderContracts } from './screens/contracts.js';
import { renderCraft } from './screens/craft.js';
import { renderFaction } from './screens/faction.js';
import { renderLobby, disposeLobbyScreen } from './screens/lobby.js';
import { renderFeed, disposeFeedScreen } from './screens/feed.js';
import { renderLeaderboard } from './screens/leaderboard.js';
import { renderQuests } from './screens/quests.js';
import { renderQuestTracker, removeQuestTracker } from './screens/quest-tracker.js';
import { renderWorldPanel, disposeWorldPanel } from './screens/world-panel.js';
import { disposeNearbyPanel, renderNearbyPanel } from './screens/nearby-panel.js';
import { resetRightRail } from './screens/right-rail.js';
import { renderBattleMap } from './screens/battle-map.js';
import { renderDungeon } from './screens/dungeon.js';
import { renderMissions } from './screens/missions.js';
import { renderExpeditions } from './screens/expeditions.js';
import { renderDungeonResult } from './screens/dungeon-result.js';
import { showTravelEncounter } from './screens/travel-encounter.js';
import { showInterlude } from './screens/interlude.js';
import {
  onInterlude,
  startPlayerEvents,
  stopPlayerEvents,
} from './player-events.js';

/**
 * @typedef {import('./screens/character.js').CharacterSheet & {
 *   id: number,
 *   location_id: string,
 * }} Character
 */

/**
 * @typedef {object} Account
 * @property {string} login
 * @property {number | null} [activeCharacterId]
 */

/**
 * @typedef {'auth' | 'select' | 'create' | 'character' | 'map' | 'location'
 *   | 'inventory' | 'shop' | 'bank' | 'contracts' | 'craft' | 'dungeon'
 *   | 'dungeon-result' | 'missions' | 'faction' | 'quests'
 *   | 'lobby' | 'battle-map' | 'feed' | 'expeditions' | 'leaderboard'} ScreenName
 */

const rootEl = document.getElementById('screen-root');
if (!rootEl) throw new Error('screen-root missing');
const root = rootEl;

/** @type {Character | null} */
let character = null;
// v0.61: a card pushed by the world. It is queued while the battle screen is
// open, because the server never offers one in a fight.
/** @type {any} */
let pendingInterlude = null;
let interludeOpen = false;
// v0.4: logged-in account and the characters it owns.
/** @type {Account | null} */
let account = null;
/** @type {import('./screens/character-select.js').SelectCharacterRow[]} */
let characters = [];
// v0.3: a tab without the single-tab lock must not render or call game APIs.
let tabLocked = true;
// Current screen: 'auth' | 'select' | 'create' | 'character' | 'map' | 'location' | 'inventory' | 'faction' | 'quests' | 'craft' | 'lobby' | 'battle-map'.
/** @type {ScreenName} */
let screen = 'auth';
/** @type {string | null} */
let currentLocationId = null;
/** @type {string | null} */
let currentBattleId = null;
/** @type {string | null} */
let currentShopId = null;
// v0.22: map focus comes from a quest objective or a foreign location preview.
/** @type {string | null} */
let currentMapFocusId = null;
// Screen parameters are kept for the browser history entry and for restoring
// the same view after Back/Forward.
/** @type {string | null} */
let currentParam = null;
// In-memory view state survives screen switches but not a page reload. Screen
// modules receive it as `initialState` and report changes through
// `onStateChange`; direct screen tests therefore still start from defaults.
const viewStates = new Map();
const scrollPositions = new Map();
let historyReady = false;
// v0.9: the quest rail passes the clicked quest id into the quest log.
/** @type {string | null} */
let currentQuestId = null;
// v0.5: the same craft screen can be opened as the Zarya workshop.
let craftTitleKey = 'ui.craft.title';
// v0.2-C2b: payload for the dungeon end screen (completed rewards or failed exit).
/** @type {any} */
let currentDungeonResult = null;
// v0.2-C2b-fix: dungeon of the battle in progress, kept for the failed screen.
/** @type {string | null} */
let currentDungeonId = null;

// v0.5-fix: reloading on a normal screen used to dump the player on the
// character sheet even though a craft job kept running. Remember the last
// stable screen per tab and resume it after authentication.
const RESUME_KEY = 'tw_resume_screen';
const RESUMABLE_SCREENS = new Set([
  'character', 'map', 'location', 'inventory', 'shop', 'craft',
  'faction', 'quests', 'dungeon', 'bank', 'contracts', 'missions',
  'feed', 'leaderboard',
]);

/**
 * @param {ScreenName} next
 * @param {string | null} param
 */
function rememberScreen(next, param) {
  if (!RESUMABLE_SCREENS.has(next)) return;
  try {
    sessionStorage.setItem(
      RESUME_KEY,
      JSON.stringify({ screen: next, param, craftTitleKey }),
    );
  } catch {
    // Private mode / disabled storage: keep the default character screen.
  }
}

function clearRememberedScreen() {
  try {
    sessionStorage.removeItem(RESUME_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** @returns {boolean} */
function resumeScreen() {
  let saved = null;
  try {
    const raw = sessionStorage.getItem(RESUME_KEY);
    if (!raw) return false;
    saved = JSON.parse(raw);
  } catch {
    return false;
  }
  if (saved && saved.screen === 'perks') {
    setViewState('character', { tab: 'perks' });
    go('character');
    return true;
  }
  if (!saved || !RESUMABLE_SCREENS.has(saved.screen)) return false;
  if ((saved.screen === 'location' || saved.screen === 'shop') && !saved.param) {
    return false;
  }
  if (saved.screen === 'craft' && saved.craftTitleKey) {
    craftTitleKey = saved.craftTitleKey;
  }
  go(/** @type {ScreenName} */ (saved.screen), saved.param ?? null);
  return true;
}

function openDefaultScreen() {
  if (!resumeScreen()) go('character');
}

/**
 * @param {string} name
 * @param {string | null} [param]
 * @returns {string}
 */
function viewKey(name, param = null) {
  if (name === 'location' || name === 'shop') return `${name}:${param ?? ''}`;
  return name;
}

/**
 * @param {string} name
 * @returns {Record<string, any>}
 */
function getViewState(name) {
  return viewStates.get(viewKey(name)) ?? {};
}

/**
 * @param {string} name
 * @param {Record<string, any>} patch
 */
function setViewState(name, patch) {
  viewStates.set(viewKey(name), { ...getViewState(name), ...patch });
}

function restoreScroll() {
  const y = scrollPositions.get(viewKey(screen, currentParam));
  if (!y) return;
  const apply = () => window.scrollTo(0, y);
  // Screens fetch their data asynchronously; retry after the first paint so a
  // short list does not clamp the scroll before the real content arrives.
  requestAnimationFrame(() => {
    apply();
    setTimeout(apply, 120);
  });
}

/** @param {ScreenName} name */
function navGroupForScreen(name) {
  if (name === 'map') return 'map';
  if (name === 'quests') return 'quests';
  if (name === 'faction') return 'faction';
  if (name === 'lobby') return 'lobby';
  if (
    name === 'location' || name === 'shop' || name === 'bank'
    || name === 'contracts' || name === 'craft' || name === 'dungeon'
    || name === 'dungeon-result' || name === 'missions'
  ) {
    return 'location';
  }
  if (name === 'character' || name === 'inventory') {
    return 'character';
  }
  return null;
}

function syncGameNav() {
  const nav = document.getElementById('game-nav');
  if (!nav) return;
  clearOnboardingNav();
  const hidden = !character || tabLocked || RAIL_HIDDEN.has(screen);
  nav.hidden = hidden;
  if (hidden) return;
  const active = navGroupForScreen(screen);
  for (const btn of nav.querySelectorAll('[data-nav]')) {
    const key = btn.getAttribute('data-nav');
    btn.classList.toggle('active', key === active);
    btn.setAttribute('aria-current', key === active ? 'page' : 'false');
  }
  const locationBtn = nav.querySelector('[data-nav="location"]');
  if (locationBtn instanceof HTMLButtonElement) {
    locationBtn.disabled = !character?.location_id;
  }
  // v0.58: the map shortcut is discoverable from the nav tooltip.
  const mapBtn = nav.querySelector('[data-nav="map"]');
  if (mapBtn instanceof HTMLButtonElement) {
    mapBtn.title = `${t('ui.nav.map')} (M)`;
  }
}

/** @param {string} key */
function navigateFromNav(key) {
  if (!character) return;
  if (key === 'character') {
    if (screen !== 'character') go('character');
  } else if (key === 'location' && character.location_id) {
    if (screen !== 'location' || currentLocationId !== character.location_id) {
      go('location', character.location_id);
    }
  } else if (key === 'map') {
    if (screen !== 'map') go('map');
  } else if (key === 'quests') {
    if (screen !== 'quests') go('quests');
  } else if (key === 'faction') {
    if (screen !== 'faction') go('faction');
  } else if (key === 'lobby') {
    if (screen === 'lobby') return;
    // v0.3-LANa1b: the lobby is not entered while a battle is active.
    getActiveBattle()
      .then(({ status }) => {
        if (status === 404) go('lobby');
      })
      .catch(() => {});
  }
}

// v0.58: the inventory hotkey opens the character sheet's equipment tab, which
// is where the item grid lives since v0.37 (the standalone inventory screen is
// no longer routed).
function openEquipmentTab() {
  if (screen === 'character' && getViewState('character').tab === 'equipment') {
    return;
  }
  setViewState('character', { tab: 'equipment' });
  go('character');
}

function syncUrl() {
  const url = new URL(window.location.href);
  if (screen === 'battle-map' && currentBattleId) {
    url.searchParams.set('battle', currentBattleId);
  } else {
    url.searchParams.delete('battle');
  }
  window.history.replaceState(
    { screen, param: currentParam },
    '',
    url,
  );
}

/**
 * @param {ScreenName} next
 * @param {string | null} [param]
 * @param {{ history?: 'none' }} [options]
 */
function go(next, param = null, options = {}) {
  const previousScreen = screen;
  // The lobby socket dies with the screen: the server treats a disconnect as
  // leaving the room, so keeping it open in the background would be a lie.
  if (screen === 'lobby' && next !== 'lobby') disposeLobbyScreen();
  if (screen === 'feed' && next !== 'feed') disposeFeedScreen();
  if (screen) {
    scrollPositions.set(viewKey(screen, currentParam), window.scrollY);
  }
  screen = next;
  currentParam = param;
  currentLocationId = next === 'location' ? param : null;
  currentBattleId = next === 'battle-map' ? param : null;
  currentShopId = next === 'shop' ? param : null;
  currentMapFocusId = next === 'map' ? param : null;
  currentQuestId = next === 'quests' ? param : null;
  if (next !== 'dungeon-result') currentDungeonResult = null;
  rememberScreen(next, param);

  // v0.22: the browser Back button follows the in-game screens. The first
  // render, both sides of a battle and same-screen parameter changes replace
  // the current entry; a battle cannot be left through history (see the
  // popstate guard in init()). Replacing on exit is what keeps a finished
  // battle out of the Back stack.
  if (options.history !== 'none') {
    const replace = !historyReady
      || next === 'battle-map'
      || previousScreen === 'battle-map'
      || next === previousScreen;
    const state = { screen: next, param };
    window.history[replace ? 'replaceState' : 'pushState'](state, '', window.location.href);
    syncUrl();
    historyReady = true;
  }
  renderCurrent();
  restoreScroll();
  maybeShowInterlude();
}

// v0.5 Arena: the old test battle is now the in-world first-fight trial.
// Starts a fight with pipe_rat, or rejoins the already active battle on 409.
async function startArenaBattle() {
  const { status, data } = await startBattle(['pipe_rat']);
  if (status === 201) {
    go('battle-map', data.battleId);
    return;
  }
  if (status === 409) {
    const active = await getActiveBattle();
    if (active.status === 200) {
      go('battle-map', active.data.state.id);
      return;
    }
  }
  root.querySelector('.battle-arena-error')?.remove();
  const err = document.createElement('p');
  err.className = 'battle-arena-error';
  /** @type {Record<string, string>} */
  const arenaErrors = {
    no_weapon: 'ui.battle.error.no_weapon',
    arena_cooldown: 'ui.battle.error.arena_cooldown',
    not_in_arena: 'ui.battle.error.not_in_arena',
    invalid_arena_mob: 'ui.battle.error.start',
  };
  err.textContent = t(arenaErrors[data?.error] ?? 'ui.battle.error.start');
  root.append(err);
}

// v0.5: shared post-travel routing. A mob battle wins over a road patrol;
// otherwise a patrol chat appears and the player chooses to attack or pass.
/** @param {any} result */
function handleTravelResult(result) {
  character = result.character;
  if (result.battle) {
    go('battle-map', result.battle.id);
    return;
  }
  if (result.npcEncounter) {
    showTravelEncounter(result.npcEncounter, {
      onPass: () => go('location', result.toLocationId),
      onAttack: (battleId) => go('battle-map', battleId),
    });
    return;
  }
  go('location', result.toLocationId);
}

function refreshTopbar() {
  const chars = document.getElementById('characters-toggle');
  const exit = document.getElementById('logout-toggle');
  const feed = document.getElementById('feed-toggle');
  const leaderboard = document.getElementById('leaderboard-toggle');
  if (chars) chars.hidden = !account;
  if (exit) exit.hidden = !account;
  if (feed) feed.hidden = !account;
  if (leaderboard) leaderboard.hidden = !account && !character;
}

async function logoutToAuth() {
  const exit = /** @type {HTMLButtonElement | null} */ (document.getElementById('logout-toggle'));
  if (exit) exit.disabled = true;
  try {
    await authLogout().catch(() => null);
  } finally {
    account = null;
    characters = [];
    character = null;
    pendingInterlude = null;
    stopRegenPoll();
    stopPlayerEvents();
    clearRememberedScreen();
    go('auth');
    if (exit) exit.disabled = false;
  }
}

// v0.8: the right rail is a persistent "pocket computer" shell. It follows the
// player through every in-game menu, not just map/location. Login, character
// selection/creation and the battle board keep the whole screen.
const RAIL_HIDDEN = new Set(['auth', 'select', 'create', 'battle-map', 'battle-result']);
/** @type {any} */
let railLocation = null;
let railLocationAt = 0;

async function refreshRightRail() {
  if (!character || RAIL_HIDDEN.has(screen)) return;
  const activeScreen = screen;
  renderWorldPanel({
    onOpenFeed: () => go('feed'),
    onBattle: (battleId) => go('battle-map', battleId),
  });
  renderQuestTracker({ onOpen: (questId) => go('quests', questId) });

  // The location screen paints its own nearby panel from the location data it
  // already fetched. Every other screen re-reads the current location here.
  if (activeScreen === 'location') return;
  let loc = null;
  if (
    railLocation
    && railLocation.id === character.location_id
    && Date.now() - railLocationAt < 15_000
  ) {
    loc = railLocation;
  } else {
    const res = await getLocation(character.location_id).catch(() => ({ status: 0, data: null }));
    if (res.status === 200 && res.data) {
      loc = res.data;
      railLocation = loc;
      railLocationAt = Date.now();
    }
  }
  if (!loc || activeScreen !== screen || !character || RAIL_HIDDEN.has(screen)) return;
  renderNearbyPanel(loc, {
    onBattle: (battleId) => go('battle-map', battleId),
    onOpenLocation: () => go('location', loc.id),
    onCharacterUpdated: (updated) => { applyCharacterUpdate(updated); },
    onInventoryChanged: () => {
      window.dispatchEvent(new CustomEvent('tw:inventory-changed'));
    },
  });
}

function syncLanguageButtons() {
  // v0.8: language switching is an account/selection action. Switching it
  // mid-session used to re-render a stale cached character (the stat-spend
  // callback did not update the shell cache), which made free points appear
  // or disappear depending on the dictionary.
  const visible = screen === 'auth' || screen === 'select';
  for (const btn of /** @type {NodeListOf<HTMLElement>} */ (
    document.querySelectorAll('.lang-btn[data-lang]')
  )) {
    btn.hidden = !visible;
  }
}

function renderCurrent() {  // A blocked tab shows only the lock overlay; the first tab keeps the game.
  if (tabLocked) return;
  document.body.dataset.screen = screen;
  syncLanguageButtons();
  syncGameNav();
  refreshTopbar();
  // The rail survives normal navigation. It is removed only when the player
  // leaves the game shell (login / character select / creation / battle).
  if (RAIL_HIDDEN.has(screen)) {
    disposeWorldPanel();
    disposeNearbyPanel();
    resetRightRail();
    removeQuestTracker();
  }
  if (screen === 'auth') {
    renderAuth(root, {
      onAuthenticated: async (data) => {
        account = data?.account ?? null;
        characters = data?.characters ?? [];
        character = null;
        if (data?.activeCharacterId) {
          await loadCharacter().catch(() => null);
          if (character) {
            openDefaultScreen();
            return;
          }
        }
        go('select');
      },
    });
    return;
  }
  if (screen === 'select') {
    renderCharacterSelect(root, {
      account,
      characters,
      onCreate: () => go('create'),
      onCharacterSelected: async () => {
        await loadCharacter().catch(() => null);
        go('character');
      },
      onCharactersChanged: (list) => {
        characters = list;
        if (character && !list.some((c) => c.id === character?.id)) {
          character = null;
          stopRegenPoll();
        }
      },
      onLogout: () => {
        account = null;
        characters = [];
        character = null;
        clearRememberedScreen();
        go('auth');
      },
    });
    return;
  }
  if (screen === 'create') {
    renderCharacterCreate(root, {
      onBack: () => go('select'),
      onCreated: async (created, list) => {
        if (Array.isArray(list)) characters = list;
        try {
          await loadCharacter();
        } catch (_err) {
          // The API already selected the new character; use the create payload
          // as a fallback so a transient reload does not resurrect a stale one.
          if (created) {
            character = created;
            startRegenPoll();
          }
        }
        go('character');
      },
    });
    return;
  }
  if (!character) {
    go('select');
    return;
  }
  if (screen === 'map') {
    renderMap(root, {
      onCharacter: () => go('character'),
      onLocation: (id) => go('location', id),
      onQuests: () => go('quests'),
      onQuestsChanged: () => { void refreshRightRail(); },
      onTraveled: (result) => handleTravelResult(result),
      focusLocationId: currentMapFocusId ?? undefined,
      initialState: getViewState('map'),
      onStateChange: (patch) => setViewState('map', patch),
    });
  } else if (screen === 'location' && currentLocationId) {
    renderLocation(root, currentLocationId, {
      onMap: (focusId) => go('map', focusId ?? null),
      onCharacter: () => go('character'),
      onQuests: () => go('quests'),
      onQuestsChanged: () => { void refreshRightRail(); },
      onTraveled: (result) => handleTravelResult(result),
      onShop: (shopId) => go('shop', shopId),
      onBank: () => go('bank'),
      onContracts: () => go('contracts'),
      // v0.2-C6a: workbench entry (the craft screen itself is C6b).
      onCraft: () => { craftTitleKey = 'ui.craft.title'; go('craft'); },
      onWorkshop: currentLocationId === 'zarya'
        ? () => { craftTitleKey = 'ui.craft.workshop_title'; go('craft'); }
        : undefined,
      // v0.2-C2b: the dungeon screen refetches the run; entering needs no
      // character reload because location and stats do not change.
      onDungeon: () => go('dungeon'),
      onMissions: () => go('missions'),
      onExpeditions: () => go('expeditions'),
      onBattle: (battleId) => go('battle-map', battleId),
      // v0.5: the Arena is a repeatable Zarya location action, not a
      // character-screen entry and not gated by the one-time trial quest.
      onArena: () => startArenaBattle(),
      // v0.2-B2b: taking a profession changes HP/AP, so the cached character is
      // updated from the POST reply.
      onCharacterUpdated: (updated) => { applyCharacterUpdate(updated); },
    });
  } else if (screen === 'expeditions') {
    renderExpeditions(root, {
      onBack: () => go('location', character?.location_id ?? null),
      onBattle: (battleId) => go('battle-map', battleId),
    });
  } else if (screen === 'shop' && currentShopId) {
    renderShop(root, currentShopId, {
      onBack: () => go('location', character?.location_id ?? null),
      onCharacterUpdated: (updated) => { applyCharacterUpdate(updated); },
      initialState: getViewState(`shop:${currentShopId}`),
      onStateChange: (patch) => setViewState(`shop:${currentShopId}`, patch),
    });
  } else if (screen === 'bank') {
    renderBank(root, {
      onBack: () => go('location', character?.location_id ?? null),
      onCharacter: () => go('character'),
      onCharacterUpdated: (updated) => { applyCharacterUpdate(updated); },
    });
  } else if (screen === 'contracts') {
    renderContracts(root, {
      onBack: () => go('location', character?.location_id ?? null),
      onCharacter: () => go('character'),
      onCharacterUpdated: (updated) => { applyCharacterUpdate(updated); },
    });
  } else if (screen === 'craft') {
    // v0.2-C6b: crafting changes money and inventory, so the cached character
    // is refreshed from the POST reply; the other two routes are shortcuts.
    renderCraft(root, {
      onBack: () => go('location', character?.location_id ?? null),
      onInventory: () => go('character'),
      onCharacterUpdated: (updated) => { applyCharacterUpdate(updated); },
      titleKey: craftTitleKey,
      initialState: getViewState('craft'),
      onStateChange: (patch) => setViewState('craft', patch),
    });
  } else if (screen === 'faction') {
    renderFaction(root, {
      onCharacterUpdated: (updated) => { applyCharacterUpdate(updated); },
    });
  } else if (screen === 'quests') {
    // C1b: claiming a quest grants XP/money/items, so the cached character is
    // refreshed from the POST reply.
    renderQuests(root, {
      onBack: () => go('character'),
      onCharacterUpdated: (updated) => { applyCharacterUpdate(updated); },
      onQuestsChanged: () => { void refreshRightRail(); },
      focusQuestId: currentQuestId ?? undefined,
      onShowOnMap: (locationId) => go('map', locationId),
      initialState: getViewState('quests'),
      onStateChange: (patch) => setViewState('quests', patch),
    });
    // The focus is one-shot: renderCurrent() can run again without the player
    // clicking another tracker row, and the log must not jump back.
    currentQuestId = null;
  } else if (screen === 'dungeon') {
    renderDungeon(root, {
      onLocation: (id) => go('location', id ?? character?.location_id),
      onCharacter: () => go('character'),
      onBattle: (battleId, dungeonId) => {
        currentDungeonId = dungeonId ?? null;
        go('battle-map', battleId);
      },
      onResult: (result) => {
        if (result.character) character = result.character;
        currentDungeonResult = result;
        go('dungeon-result');
      },
    });
  } else if (screen === 'missions') {
    renderMissions(root, {
      onBack: (locationId) => go('location', locationId ?? character?.location_id),
      onBattle: (battleId) => go('battle-map', battleId),
      onCharacterUpdated: (updated) => { applyCharacterUpdate(updated); },
    });
  } else if (screen === 'dungeon-result' && currentDungeonResult) {
    renderDungeonResult(root, {
      ...currentDungeonResult,
      onLocation: () => go('location', character?.location_id),
      onCharacter: () => go('character'),
    });
  } else if (screen === 'feed') {
    renderFeed(root, {
      onBack: () => go('character'),
    });
  } else if (screen === 'leaderboard') {
    renderLeaderboard(root, {
      onBack: () => go('character'),
      initialState: getViewState('leaderboard'),
      onStateChange: (patch) => setViewState('leaderboard', patch),
    });
  } else if (screen === 'lobby') {
    renderLobby(root, {
      character,
      onCharacterUpdated: (updated) => { applyCharacterUpdate(updated); },
      onBattle: (battleId) => go('battle-map', battleId),
    });
  } else if (screen === 'battle-map' && currentBattleId) {
    renderBattleMap(root, currentBattleId, {
      characterId: character?.id,
      character,
      // Stage 6a: sync changes HP/XP/level/money/location, so the cached
      // character must be reloaded before showing any other screen.
      onAbandoned: async (locationId) => {
        const updated = await loadCharacter().catch(() => null);
        go('location', updated?.location_id ?? locationId);
      },
      // v0.2-C2b-fix: the server advanced the run inside syncAfterBattle, so the
      // dungeon screen only has to re-read GET /api/dungeon/current.
      onDungeonReturn: async () => {
        await loadCharacter().catch(() => null);
        currentDungeonId = null;
        go('dungeon');
      },
      // A defeat closes the run on the server, so there is no active run left
      // to read: show the failure screen directly.
      // v0.2-C2b-fix: the dungeon id is kept for the result heading; after a
      // reload it is recovered from the finished run in GET /dungeon/current.
      onDungeonFailed: async () => {
        await loadCharacter().catch(() => null);
        const current = await getDungeonCurrent().catch(() => ({ status: 0, data: null }));
        const dungeonId = current?.data?.run?.dungeonId ?? currentDungeonId ?? null;
        currentDungeonId = null;
        currentDungeonResult = { status: 'failed', dungeonId };
        go('dungeon-result');
      },
      // v0.6: a won mission room returns to the missions screen, which reads
      // the advanced (or completed) run from GET /api/missions.
      onMissionReturn: async () => {
        await loadCharacter().catch(() => null);
        go('missions');
      },
      onMissionFailed: async () => {
        await loadCharacter().catch(() => null);
        go('missions');
      },
    });
  } else {
    renderCharacter(root, character, {
      onOpenMap: () => go('map'),
      onLocation: () => go('location', character?.location_id ?? null),
      onOpenQuests: () => go('quests'),
      initialState: getViewState('character'),
      onStateChange: (patch) => setViewState('character', patch),
      // v0.8: stat-point spending re-renders the sheet from a fresh GET; the
      // shell cache must follow it or the next language switch shows old points.
      onCharacterUpdated: (updated) => { applyCharacterUpdate(updated); },
    });
  }
  void refreshRightRail();
}

// Mutation replies (perks, bank, quests, profession) return the character row
// but not the GET-only `regen` block; keep the last known rate so the sheet does
// not lose its regeneration line until the next poll.
/** @param {Character} updated */
function applyCharacterUpdate(updated) {
  if (!updated) return;
  character = {
    ...character,
    ...updated,
    regen: updated.regen ?? character?.regen,
  };
}

function maybeShowInterlude() {
  if (interludeOpen || !pendingInterlude || !character) return;
  if (screen === 'auth' || screen === 'select' || screen === 'create' || screen === 'battle-map') {
    return;
  }
  const offer = pendingInterlude;
  pendingInterlude = null;
  interludeOpen = true;
  showInterlude(offer, {
    onCharacter: (next) => {
      if (character) Object.assign(character, next);
    },
    onBattle: (battleId) => {
      interludeOpen = false;
      go('battle-map', battleId);
    },
    onClosed: () => {
      interludeOpen = false;
      renderCurrent();
      maybeShowInterlude();
    },
  });
}

onInterlude((offer) => {
  pendingInterlude = offer;
  maybeShowInterlude();
});

async function loadCharacter() {
  const { status, data } = await getCharacter();
  if (status === 200) {
    character = data.character;
    startRegenPoll();
    startPlayerEvents();
  } else if (status === 404) {
    character = null;
    stopRegenPoll();
    stopPlayerEvents();
  } else {
    throw new Error(`GET /api/character: ${status}`);
  }
  return character;
}

// v0.10: out-of-battle regeneration is online-only. This poll is both the
// presence signal and the client update: the server grants at most one tick per
// minute, and a hidden/closed tab simply stops asking.
const REGEN_POLL_MS = 60_000;
/** @type {ReturnType<typeof setInterval> | null} */
let regenTimer = null;

function startRegenPoll() {
  if (regenTimer) return;
  regenTimer = setInterval(() => { void refreshOnlineRegen(); }, REGEN_POLL_MS);
}

function stopRegenPoll() {
  if (regenTimer) {
    clearInterval(regenTimer);
    regenTimer = null;
  }
}

async function refreshOnlineRegen() {
  if (!character || document.visibilityState === 'hidden') return;
  if (RAIL_HIDDEN.has(screen)) return;
  const { status, data } = await getCharacter().catch(() => ({ status: 0, data: null }));
  if (status === 401 || status === 404) {
    stopRegenPoll();
    return;
  }
  if (status !== 200 || !data?.character) return;
  const next = data.character;
  const beforeHp = character.hp_current;
  const changed =
    next.hp_current !== character.hp_current ||
    next.hp_max !== character.hp_max ||
    next.regen?.perMinute !== character.regen?.perMinute;
  character = next;
  if (changed) updateHpBars(next);
  const lost = beforeHp - next.hp_current;
  if (lost > 0 && data.radiation?.damage > 0) {
    showRadiationTick(lost);
  }
}

/** @type {ReturnType<typeof setTimeout> | null} */
let radiationToastTimer = null;

/** @param {number} lost */
function showRadiationTick(lost) {
  let toast = document.getElementById('radiation-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'radiation-toast';
    toast.className = 'radiation-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.append(toast);
  }
  toast.textContent = `☢ ${t('ui.character.radiation_toast', { hp: lost })}`;
  toast.classList.remove('visible');
  // Force the CSS transition to restart for a repeated tick.
  void toast.offsetWidth;
  toast.classList.add('visible');
  if (radiationToastTimer) clearTimeout(radiationToastTimer);
  radiationToastTimer = setTimeout(() => {
    toast.classList.remove('visible');
    radiationToastTimer = null;
  }, 2600);
}

// Targeted HP refresh: re-rendering the whole screen would reset scroll and the
// selected inventory row once a minute.
/** @param {Character} next */
function updateHpBars(next) {
  for (const bar of document.querySelectorAll('.hp-bar:not(.battle-hp-bar)')) {
    const inSheet = bar.closest('.char-sheet') !== null;
    const max = inSheet
      ? (next.hpBreakdown?.total ?? next.hp_max)
      : next.hp_max;
    if (max <= 0) continue;
    const pct = Math.max(0, Math.min(100, Math.round((next.hp_current / max) * 100)));
    const fill = bar.querySelector('.hp-bar-fill');
    if (fill) /** @type {HTMLElement} */ (fill).style.width = `${pct}%`;
    const label = bar.querySelector('.bar-label');
    if (label) {
      label.textContent = t('ui.character.hp', {
        cur: next.hp_current,
        max,
      });
    }
  }
}

function renderMusicButton() {
  const on = music.enabled;
  const label = t(on ? 'ui.music.turn_off' : 'ui.music.turn_on');
  for (const btn of /** @type {NodeListOf<HTMLElement>} */ (
    document.querySelectorAll('.music-btn')
  )) {
    btn.textContent = on ? '🎵' : '🔇';
    btn.classList.toggle('off', !on);
    btn.setAttribute('aria-pressed', String(on));
    btn.title = label;
    btn.setAttribute('aria-label', label);
  }
}

async function init() {
  installDragDropGuard();
  installThemedTooltips();
  // v0.58: global out-of-battle shortcuts. The context is read per keypress so
  // the handler always sees the current screen, tab lock and open dialog.
  installNavigationHotkeys({
    getContext: (target) => ({
      screen,
      hasCharacter: Boolean(character),
      tabLocked,
      modalOpen: Boolean(document.querySelector('.npc-dialog-overlay')),
      editable: isEditableTarget(target),
    }),
    onHotkey: (action) => {
      if (action === 'inventory') {
        openEquipmentTab();
      } else {
        navigateFromNav('map');
      }
    },
  });
  // v0.60: Backspace and Alt+Arrow are browser history commands. A stray press
  // during a fight threw the player out of the game to the previous page (for
  // most players: the Yandex start page). The game owns those keys on every
  // in-game screen; text fields keep their normal behaviour.
  installBrowserNavGuard({
    isActive: (target) =>
      Boolean(character) &&
      screen !== 'auth' &&
      screen !== 'select' &&
      screen !== 'create' &&
      !isEditableTarget(target),
  });
  // Our own per-screen scroll memory replaces the browser's guess, which
  // otherwise restores scroll before the async screen content exists.
  if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  for (const btn of /** @type {NodeListOf<HTMLElement>} */ (
    document.querySelectorAll('#game-nav [data-nav]')
  )) {
    btn.addEventListener('click', () => navigateFromNav(btn.dataset.nav ?? ''));
  }
  window.addEventListener('popstate', (event) => {
    if (!historyReady) return;
    if (screen === 'battle-map') {
      // A fight owns the tab: restore the battle entry instead of leaving it.
      const url = new URL(window.location.href);
      if (currentBattleId) url.searchParams.set('battle', currentBattleId);
      window.history.pushState(
        { screen: 'battle-map', param: currentBattleId },
        '',
        url,
      );
      return;
    }
    const state = event.state;
    if (!state || typeof state.screen !== 'string') return;
    if (state.screen === screen && (state.param ?? null) === currentParam) return;
    go(state.screen, state.param ?? null, { history: 'none' });
  });
  for (const btn of /** @type {NodeListOf<HTMLElement>} */ (
    document.querySelectorAll('.lang-btn[data-lang]')
  )) {
    btn.addEventListener('click', async () => {
      await setLang(btn.dataset.lang ?? 'ru');
      renderCurrent(); // language switch re-renders the current screen
      renderMusicButton();
    });
  }
  document.getElementById('feed-toggle')?.addEventListener('click', () => {
    if (account) go('feed');
  });
  document.getElementById('leaderboard-toggle')?.addEventListener('click', () => {
    if (account || character) go('leaderboard');
  });
  document.getElementById('characters-toggle')?.addEventListener('click', () => {
    if (account) go('select');
  });
  document.getElementById('logout-toggle')?.addEventListener('click', () => {
    if (!account) return;
    const exit = /** @type {HTMLButtonElement | null} */ (
      document.getElementById('logout-toggle')
    );
    if (!exit) return;
    if (exit.dataset.armed !== 'true') {
      // A single click next to the music toggle used to end the session. Arm
      // the button for three seconds instead of opening a browser confirm.
      exit.dataset.armed = 'true';
      exit.textContent = t('ui.topbar.exit_confirm');
      setTimeout(() => {
        if (exit.dataset.armed !== 'true') return;
        delete exit.dataset.armed;
        exit.textContent = t('ui.topbar.exit');
      }, 3000);
      return;
    }
    delete exit.dataset.armed;
    exit.textContent = t('ui.topbar.exit');
    void logoutToAuth();
  });

  armAudioOnGesture();
  armMusicOnGesture();
  await setLang(initLang());
  for (const btn of /** @type {NodeListOf<HTMLElement>} */ (
    document.querySelectorAll('.music-btn')
  )) {
    btn.addEventListener('click', () => {
      music.setEnabled(!music.enabled);
      renderMusicButton();
    });
  }
  renderMusicButton();

  // v0.3: hold the game lock for the whole tab lifetime. A second tab waits
  // on the lock overlay and boots automatically when this tab closes.
  await acquireTabLock({
    onAcquired: () => { tabLocked = false; },
    onLost: () => { tabLocked = true; },
  });

  try {
    // Sanity-check the server (health is kept for /health diagnostics).
    await getHealth();
    const me = await getAuthMe();
    if (me.status === 200) {
      account = me.data?.account ?? null;
      characters = me.data?.characters ?? [];
      const activeCharacterId = me.data?.activeCharacterId ?? null;
      // Deep link: ?battle=<id> restores the battle map after a page reload.
      const battleParam = new URLSearchParams(window.location.search).get('battle');
      if (activeCharacterId) {
        await loadCharacter().catch(() => null);
        if (character) {
          if (battleParam) go('battle-map', battleParam);
          else {
            // A fight owns the tab: restore it instead of opening a city screen
            // on top of an alive battle the server still holds.
            const active = await Promise.resolve(getActiveBattle()).catch(() => null);
            const activeId =
              active?.status === 200 ? active.data?.state?.id ?? null : null;
            if (activeId) go('battle-map', activeId);
            else openDefaultScreen();
          }
          return;
        }
      }
      // No selected character (or several characters and none chosen yet).
      go('select');
    } else {
      go('auth');
    }
  } catch (err) {
    console.error(err);
    root.textContent = t('ui.error.data');
  }
}

init();
