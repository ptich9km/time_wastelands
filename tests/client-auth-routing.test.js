// @vitest-environment jsdom
// A stored session with a selected character resumes the game; selection is
// opened only when no character is active.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getHealth: vi.fn(),
  getCharacter: vi.fn(),
  getActiveBattle: vi.fn(),
  getDungeonCurrent: vi.fn(),
  getLocation: vi.fn(),
  startBattle: vi.fn(),
  getAuthMe: vi.fn(),
  armAudioOnGesture: vi.fn(),
  initLang: vi.fn(),
  setLang: vi.fn(),
  t: vi.fn(),
  acquireTabLock: vi.fn(),
  renderAuth: vi.fn(),
  renderCharacterSelect: vi.fn(),
  renderCharacterCreate: vi.fn(),
  renderCharacter: vi.fn(),
  renderMap: vi.fn(),
  renderLocation: vi.fn(),
  renderInventory: vi.fn(),
  renderShop: vi.fn(),
  renderCraft: vi.fn(),
  renderPerks: vi.fn(),
  renderLobby: vi.fn(),
  disposeLobbyScreen: vi.fn(),
  renderQuests: vi.fn(),
  renderQuestTracker: vi.fn(),
  removeQuestTracker: vi.fn(),
  renderWorldPanel: vi.fn(),
  disposeWorldPanel: vi.fn(),
  renderNearbyPanel: vi.fn(),
  disposeNearbyPanel: vi.fn(),
  renderBattleMap: vi.fn(),
  renderDungeon: vi.fn(),
  renderDungeonResult: vi.fn(),
}));

vi.mock('../client/js/api.js', () => ({
  getHealth: mocks.getHealth,
  getCharacter: mocks.getCharacter,
  getActiveBattle: mocks.getActiveBattle,
  getDungeonCurrent: mocks.getDungeonCurrent,
  getLocation: mocks.getLocation,
  startBattle: mocks.startBattle,
  getAuthMe: mocks.getAuthMe,
}));
vi.mock('../client/js/audio.js', () => ({
  armAudioOnGesture: mocks.armAudioOnGesture,
  audio: { volume: 0.5, muted: true, onChange: null },
}));
vi.mock('../client/js/music.js', () => ({
  armMusicOnGesture: vi.fn(),
  music: { enabled: true, setEnabled: vi.fn() },
}));
vi.mock('../client/js/i18n.js', () => ({
  initLang: mocks.initLang,
  setLang: mocks.setLang,
  t: mocks.t,
}));
vi.mock('../client/js/tab-lock.js', () => ({ acquireTabLock: mocks.acquireTabLock }));
vi.mock('../client/js/screens/auth.js', () => ({ renderAuth: mocks.renderAuth }));
vi.mock('../client/js/screens/character-select.js', () => ({
  renderCharacterSelect: mocks.renderCharacterSelect,
}));
vi.mock('../client/js/screens/character-create.js', () => ({
  renderCharacterCreate: mocks.renderCharacterCreate,
}));
vi.mock('../client/js/screens/character.js', () => ({ renderCharacter: mocks.renderCharacter }));
vi.mock('../client/js/screens/map.js', () => ({ renderMap: mocks.renderMap }));
vi.mock('../client/js/screens/location.js', () => ({ renderLocation: mocks.renderLocation }));
vi.mock('../client/js/screens/inventory.js', () => ({ renderInventory: mocks.renderInventory }));
vi.mock('../client/js/screens/shop.js', () => ({ renderShop: mocks.renderShop }));
vi.mock('../client/js/screens/craft.js', () => ({ renderCraft: mocks.renderCraft }));
vi.mock('../client/js/screens/perks.js', () => ({ renderPerks: mocks.renderPerks }));
vi.mock('../client/js/screens/lobby.js', () => ({
  renderLobby: mocks.renderLobby,
  disposeLobbyScreen: mocks.disposeLobbyScreen,
}));
vi.mock('../client/js/screens/quests.js', () => ({ renderQuests: mocks.renderQuests }));
vi.mock('../client/js/screens/quest-tracker.js', () => ({
  renderQuestTracker: mocks.renderQuestTracker,
  removeQuestTracker: mocks.removeQuestTracker,
}));
vi.mock('../client/js/screens/world-panel.js', () => ({
  renderWorldPanel: mocks.renderWorldPanel,
  disposeWorldPanel: mocks.disposeWorldPanel,
}));
vi.mock('../client/js/screens/nearby-panel.js', () => ({
  renderNearbyPanel: mocks.renderNearbyPanel,
  disposeNearbyPanel: mocks.disposeNearbyPanel,
}));
vi.mock('../client/js/screens/battle-map.js', () => ({ renderBattleMap: mocks.renderBattleMap }));
vi.mock('../client/js/screens/dungeon.js', () => ({ renderDungeon: mocks.renderDungeon }));
vi.mock('../client/js/screens/dungeon-result.js', () => ({
  renderDungeonResult: mocks.renderDungeonResult,
}));

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function resetMocks() {
  for (const fn of Object.values(mocks)) fn.mockReset();
  mocks.getHealth.mockResolvedValue({ status: 200, data: {} });
  mocks.initLang.mockReturnValue('ru');
  mocks.setLang.mockResolvedValue(undefined);
  mocks.t.mockImplementation((key) => key);
  mocks.acquireTabLock.mockImplementation(async ({ onAcquired }) => onAcquired());
  mocks.getCharacter.mockResolvedValue({ status: 200, data: { character: { id: 1 } } });
  mocks.getLocation.mockResolvedValue({
    status: 200,
    data: { id: 'zarya', npcIds: [], actors: [], lanPlayers: [] },
  });
  mocks.getAuthMe.mockResolvedValue({ status: 401, data: {} });
}

describe('account entry routing', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="screen-root"></div>'
      + '<nav id="game-nav" hidden>'
      + '<button data-nav="character"></button><button data-nav="location"></button>'
      + '<button data-nav="map"></button><button data-nav="quests"></button></nav>'
      + '<button class="lang-btn" data-lang="ru"></button><button class="lang-btn" data-lang="en"></button>';
    window.history.replaceState(null, '', 'http://localhost:3000/');
    sessionStorage.clear();
    resetMocks();
    vi.resetModules();
  });

  it('shows language buttons only on auth/select and wires the stat cache', async () => {
    mocks.getAuthMe.mockResolvedValue({ status: 401, data: {} });

    await import('../client/js/main.js');
    await flush();
    const ru = document.querySelector('.lang-btn[data-lang="ru"]');
    expect(ru.hidden).toBe(false);

    const authOptions = mocks.renderAuth.mock.calls[0][1];
    await authOptions.onAuthenticated({
      account: { id: 1, login: 'player1' },
      characters: [{ id: 1, name: 'First' }],
      activeCharacterId: 1,
    });
    await flush();

    expect(ru.hidden).toBe(true);
    expect(mocks.renderCharacter.mock.calls[0][2].onCharacterUpdated).toBeTypeOf('function');
  });

  it('shows the global nav and follows it without duplicating the active entry', async () => {
    mocks.getAuthMe.mockResolvedValue({
      status: 200,
      data: {
        account: { id: 1, login: 'player1' },
        characters: [{ id: 1, name: 'First' }],
        activeCharacterId: 1,
      },
    });
    mocks.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { id: 1, location_id: 'zarya' } },
    });

    await import('../client/js/main.js');
    await flush();

    const nav = document.getElementById('game-nav');
    expect(nav.hidden).toBe(false);
    expect(nav.querySelector('[data-nav="character"]').classList.contains('active')).toBe(true);

    nav.querySelector('[data-nav="map"]').click();
    await flush();
    expect(mocks.renderMap).toHaveBeenCalledTimes(1);
    expect(nav.querySelector('[data-nav="map"]').classList.contains('active')).toBe(true);

    nav.querySelector('[data-nav="map"]').click();
    await flush();
    expect(mocks.renderMap).toHaveBeenCalledTimes(1);

    nav.querySelector('[data-nav="location"]').click();
    await flush();
    expect(mocks.renderLocation).toHaveBeenCalledWith(
      expect.anything(),
      'zarya',
      expect.any(Object),
    );
  });

  it('blocks browser Back while a battle is active', async () => {
    mocks.getAuthMe.mockResolvedValue({
      status: 200,
      data: {
        account: { id: 1, login: 'player1' },
        characters: [{ id: 1, name: 'First' }],
        activeCharacterId: 1,
      },
    });
    mocks.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { id: 1, location_id: 'zarya' } },
    });

    await import('../client/js/main.js');
    await flush();

    const locationOptions = mocks.renderCharacter.mock.calls[0][2];
    locationOptions.onLocation();
    await flush();
    const battleOptions = mocks.renderLocation.mock.calls[0][2];
    battleOptions.onBattle('battle-1');
    await flush();

    window.dispatchEvent(new PopStateEvent('popstate', { state: { screen: 'character' } }));
    await flush();

    expect(mocks.renderBattleMap).toHaveBeenCalledTimes(1);
    expect(window.history.state.screen).toBe('battle-map');
    expect(window.location.search).toContain('battle=battle-1');
  });

  it('does not put a finished battle back into the Back stack', async () => {
    mocks.getAuthMe.mockResolvedValue({
      status: 200,
      data: {
        account: { id: 1, login: 'player1' },
        characters: [{ id: 1, name: 'First' }],
        activeCharacterId: 1,
      },
    });
    mocks.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { id: 1, location_id: 'zarya' } },
    });

    const pushSpy = vi.spyOn(window.history, 'pushState');
    const replaceSpy = vi.spyOn(window.history, 'replaceState');
    await import('../client/js/main.js');
    await flush();

    mocks.renderCharacter.mock.calls[0][2].onLocation();
    await flush();
    mocks.renderLocation.mock.calls[0][2].onBattle('battle-1');
    await flush();
    expect(window.history.state.screen).toBe('battle-map');

    await mocks.renderBattleMap.mock.calls[0][2].onAbandoned('zarya');
    await flush();
    expect(window.history.state.screen).toBe('location');
    expect(mocks.renderBattleMap).toHaveBeenCalledTimes(1);

    // Entering and leaving the battle must replace the current entry, not
    // push another one, otherwise Back reopens the finished fight.
    const pushedScreens = pushSpy.mock.calls.map(([state]) => state?.screen);
    expect(pushedScreens.filter((name) => name === 'location')).toHaveLength(1);
    expect(replaceSpy.mock.calls.some(([state]) => state?.screen === 'battle-map'))
      .toBe(true);
    expect(replaceSpy.mock.calls.some(([state]) => state?.screen === 'location'))
      .toBe(true);
  });

  it('resumes the selected character on reload', async () => {
    mocks.getAuthMe.mockResolvedValue({
      status: 200,
      data: {
        account: { id: 1, login: 'player1' },
        characters: [{ id: 1, name: 'First' }],
        activeCharacterId: 1,
      },
    });

    await import('../client/js/main.js');
    await flush();

    expect(mocks.getCharacter).toHaveBeenCalledTimes(1);
    expect(mocks.renderCharacter).toHaveBeenCalledTimes(1);
    expect(mocks.renderCharacterSelect).not.toHaveBeenCalled();
  });

  it('resumes the last stable screen after a reload', async () => {
    mocks.getAuthMe.mockResolvedValue({
      status: 200,
      data: {
        account: { id: 1, login: 'player1' },
        characters: [{ id: 1, name: 'First' }],
        activeCharacterId: 1,
      },
    });
    sessionStorage.setItem(
      'tw_resume_screen',
      JSON.stringify({
        screen: 'craft',
        param: null,
        craftTitleKey: 'ui.craft.workshop_title',
      }),
    );

    await import('../client/js/main.js');
    await flush();

    expect(mocks.renderCraft).toHaveBeenCalledTimes(1);
    expect(mocks.renderCraft.mock.calls[0][1].titleKey).toBe(
      'ui.craft.workshop_title',
    );
    expect(mocks.renderCharacter).not.toHaveBeenCalled();
  });

  it('opens character selection when the session has no selected character', async () => {
    mocks.getAuthMe.mockResolvedValue({
      status: 200,
      data: {
        account: { id: 1, login: 'player1' },
        characters: [
          { id: 1, name: 'First' },
          { id: 2, name: 'Second' },
        ],
        activeCharacterId: null,
      },
    });

    await import('../client/js/main.js');
    await flush();

    expect(mocks.renderCharacterSelect).toHaveBeenCalledTimes(1);
    expect(mocks.renderCharacter).not.toHaveBeenCalled();
    expect(mocks.getCharacter).not.toHaveBeenCalled();
  });

  it('resumes a single character immediately after login', async () => {
    mocks.getAuthMe.mockResolvedValue({ status: 401, data: {} });

    await import('../client/js/main.js');
    await flush();

    const options = mocks.renderAuth.mock.calls[0][1];
    await options.onAuthenticated({
      account: { id: 1, login: 'player1' },
      characters: [{ id: 1, name: 'First' }],
      activeCharacterId: 1,
    });
    await flush();

    expect(mocks.getCharacter).toHaveBeenCalledTimes(1);
    expect(mocks.renderCharacter).toHaveBeenCalledTimes(1);
    expect(mocks.renderCharacterSelect).not.toHaveBeenCalled();
  });

  it('loads a character only when Play is pressed on the selection screen', async () => {
    mocks.getAuthMe.mockResolvedValue({ status: 401, data: {} });

    await import('../client/js/main.js');
    await flush();

    const authOptions = mocks.renderAuth.mock.calls[0][1];
    authOptions.onAuthenticated({
      account: { id: 1, login: 'player1' },
      characters: [{ id: 1, name: 'First' }],
    });
    await flush();

    const selectOptions = mocks.renderCharacterSelect.mock.calls[0][1];
    await selectOptions.onCharacterSelected();

    expect(mocks.getCharacter).toHaveBeenCalledTimes(1);
    expect(mocks.renderCharacter).toHaveBeenCalledTimes(1);
  });

  it('opens the lobby from a ?lobby= invite link after loading the character', async () => {
    window.history.replaceState(null, '', 'http://localhost:3000/?lobby=room-123');
    mocks.getAuthMe.mockResolvedValue({
      status: 200,
      data: {
        account: { id: 1, login: 'player1' },
        characters: [{ id: 1, name: 'First' }],
        activeCharacterId: 1,
      },
    });
    mocks.getCharacter.mockResolvedValue({
      status: 200,
      data: { character: { id: 1, name: 'First', location_id: 'zarya' } },
    });

    await import('../client/js/main.js');
    await flush();

    expect(mocks.renderLobby).toHaveBeenCalledTimes(1);
    expect(mocks.renderLobby.mock.calls[0][1].inviteId).toBe('room-123');
    expect(mocks.renderCharacter).not.toHaveBeenCalled();
  });
});
